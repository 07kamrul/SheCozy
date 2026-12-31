"""Engines on this server: the built-in studio, the graphics-card model and a stand-in for tests."""

from __future__ import annotations

import asyncio
import importlib.util
from pathlib import Path

from PIL import Image, ImageDraw

from model.local_studio_fit import render_local_studio_frame
from model.tryon_types import (
    Box,
    TryOnRequest,
    TryOnResult,
    VTONConfigurationError,
    is_underwear,
    load_model_manifest,
    refuse_underwear,
)

GPU_PICTURE_SIZE = (768, 1024)


def cuda_available() -> bool:
    if importlib.util.find_spec("torch") is None:
        return False
    try:
        import torch  # type: ignore[import-not-found]

        return bool(torch.cuda.is_available())
    except (ImportError, OSError, RuntimeError):  # a broken driver counts as no graphics card
        return False


def _pixels(box: Box, size: tuple[int, int]) -> tuple[int, int, int, int]:
    """The box in pixels, cut off at the edges of the picture."""
    width, height = size
    left, top, right, bottom = (min(1.0, max(0.0, side)) for side in box)
    return int(width * left), int(height * top), int(width * right), int(height * bottom)


class LocalStudioFitBackend:
    """Cuts the garment out and lays it on the studio model, or on a display card for underwear."""

    name = "local_studio_fit"
    is_paid = False

    async def dress_model(self, req: TryOnRequest, output_path: Path) -> TryOnResult:
        placed_box = await asyncio.to_thread(
            render_local_studio_frame,
            req.garment_path,
            req.avatar_path,
            output_path,
            pose_id=req.avatar_id,
            body_box=req.body_box,
            category=req.vton_category_local,
            on_display=is_underwear(req.garment_case, req.presentation_mode),
        )
        return TryOnResult(
            avatar_id=req.avatar_id,
            output_path=output_path,
            backend_used=self.name,
            placed_box=placed_box,
        )


class LocalCatVTONBackend:
    """CatVTON weights on this server's NVIDIA graphics card.

    Not ready, so the router never chooses it: the pipeline gets the garment photo, but no adapter that reads
    it is loaded. The picture would show an invented garment instead of the one that is for sale.
    """

    name = "local_gpu"
    is_paid = False

    def __init__(self, cache_dir: Path) -> None:
        self._cache_dir = cache_dir
        self._weights = load_model_manifest()["base_vton_weights"]["primary_local"]

    async def dress_model(self, req: TryOnRequest, output_path: Path) -> TryOnResult:
        refuse_underwear(req, self.name)
        await asyncio.to_thread(self._run, req, output_path)
        return TryOnResult(
            avatar_id=req.avatar_id,
            output_path=output_path,
            backend_used=self.name,
            placed_box=req.body_box,
        )

    def _run(self, req: TryOnRequest, output_path: Path) -> None:
        if not cuda_available():
            raise VTONConfigurationError("This engine needs an NVIDIA graphics card.")
        try:
            import torch  # type: ignore[import-not-found]
            from diffusers import AutoPipelineForInpainting  # type: ignore[import-not-found]
        except ImportError as exc:
            raise VTONConfigurationError(
                "The graphics-card extras are not installed. Run: uv sync --extra gpu"
            ) from exc

        self._cache_dir.mkdir(parents=True, exist_ok=True)
        pipe = AutoPipelineForInpainting.from_pretrained(
            self._weights["hf_repo"],
            revision=self._weights["revision"],
            cache_dir=str(self._cache_dir),
            torch_dtype=torch.float16,
        ).to("cuda")
        with Image.open(req.avatar_path) as avatar_file, Image.open(req.garment_path) as garment_file:
            avatar = avatar_file.convert("RGB").resize(GPU_PICTURE_SIZE)
            garment = garment_file.convert("RGB").resize(GPU_PICTURE_SIZE)
        mask = Image.new("L", GPU_PICTURE_SIZE, 0)
        ImageDraw.Draw(mask).rectangle(_pixels(req.body_box, GPU_PICTURE_SIZE), fill=255)
        result = pipe(
            prompt=req.garment_prompt,
            image=avatar,
            mask_image=mask,
            ip_adapter_image=garment,
            num_inference_steps=30,
        ).images[0]
        result.save(output_path, format="PNG")


class DeterministicTestVTONBackend:
    """Test mode: pastes the middle of the garment picture on the studio model, always the same way."""

    name = "mock"
    is_paid = False

    async def dress_model(self, req: TryOnRequest, output_path: Path) -> TryOnResult:
        refuse_underwear(req, self.name)
        await asyncio.to_thread(self._paste, req, output_path)
        return TryOnResult(
            avatar_id=req.avatar_id,
            output_path=output_path,
            backend_used=self.name,
            placed_box=req.body_box,
            is_mock=True,
        )

    @staticmethod
    def _paste(req: TryOnRequest, output_path: Path) -> None:
        with Image.open(req.avatar_path) as avatar_file, Image.open(req.garment_path) as garment_file:
            picture = avatar_file.convert("RGB")
            garment = garment_file.convert("RGB")
        middle = garment.crop(_pixels((0.2, 0.2, 0.8, 0.8), garment.size))
        left, top, right, bottom = _pixels(req.body_box, picture.size)
        picture.paste(middle.resize((max(1, right - left), max(1, bottom - top))), (left, top))
        picture.save(output_path, format="PNG", compress_level=1)
