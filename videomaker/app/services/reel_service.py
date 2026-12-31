"""Makes one video: check the picture, dress the studio model or display, render, and clean up."""

from __future__ import annotations

import asyncio
import base64
import io
import logging
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from fastapi import UploadFile
from PIL import Image

from app.config import Settings
from app.jobs import WorkFolders
from app.limits import UsageLimits
from app.schemas import DressedPreviewItem, GenerateReelResponse, StoryboardItem
from app.services.reel_composer import FinishedReel, compose_reel
from app.services.tts_service import MediaTools
from app.services.uploads import store_upload
from model.instruction_parser import (
    AspectRatio,
    GarmentCaseId,
    QualityPreset,
    ReelPlan,
    Speed,
    VoiceOption,
    parse_instruction,
)
from model.quality_gate import evaluate_tryon_output
from model.threads import in_thread
from model.tryon_types import CallBudget, is_underwear
from model.vton_engine import ENGINE_NAMES, HybridVTONRouter, TryOnResult, load_model_manifest

logger = logging.getLogger("videomaker.reels")

PREVIEW_MAX_SIDE = 420
WITHOUT_MODEL = "Only your photo"


class VideoTooSlowError(Exception):
    """The time limit for one video has passed. The message may be shown to the user."""

    def __init__(self, seconds: float) -> None:
        minutes = round(seconds / 60)
        super().__init__(
            f"The video was not ready after {minutes} minute{'' if minutes == 1 else 's'}, "
            "so it was stopped. Please try again later."
        )


@dataclass(frozen=True)
class ReelOptions:
    """What the user chose on the page."""

    instruction: str
    photo_shows_only_clothes: bool = False  # confirmed: no underwear and no person
    garment_case: GarmentCaseId | Literal["auto"] = "auto"
    voice: VoiceOption | Literal["auto"] = "auto"
    aspect_ratio: AspectRatio = "9:16"
    quality: QualityPreset = "1080p"
    speed: Speed | Literal["auto"] = "auto"


def build_router(settings: Settings, paid_calls: CallBudget | None = None) -> HybridVTONRouter:
    return HybridVTONRouter(
        preferred_backend=settings.vm_vton_backend,
        fashn_api_key=settings.vm_fashn_api_key.get_secret_value(),
        replicate_api_token=settings.vm_replicate_api_token.get_secret_value(),
        hf_token=settings.vm_hf_token.get_secret_value(),
        hf_vton_url=settings.vm_hf_vton_url,
        model_cache_dir=settings.model_cache_path,
        paid_calls=paid_calls,
    )


def _preview_data_uri(path: Path) -> str:
    with Image.open(path) as raw:
        image = raw.convert("RGB")
    image.thumbnail((PREVIEW_MAX_SIDE, PREVIEW_MAX_SIDE), Image.Resampling.LANCZOS)
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=85)
    return f"data:image/jpeg;base64,{base64.b64encode(buffer.getvalue()).decode('ascii')}"


def _build_previews(
    garment: Path, dressed: dict[str, TryOnResult], *, on_display: bool
) -> list[DressedPreviewItem]:
    poses = {avatar["id"]: avatar["label"] for avatar in load_model_manifest()["avatars"]}
    return [
        DressedPreviewItem(
            avatar_id=avatar_id,
            label=f"Display card {number}" if on_display else poses[avatar_id],
            data_uri=_preview_data_uri(result.output_path),
            quality=evaluate_tryon_output(garment, result.output_path, torso_box=result.placed_box),
        )
        for number, (avatar_id, result) in enumerate(dressed.items(), start=1)
    ]


class ReelService:
    """Makes videos within the limits and never leaves the user's pictures behind."""

    def __init__(self, settings: Settings, folders: WorkFolders, limits: UsageLimits) -> None:
        self._settings = settings
        self._folders = folders
        self._limits = limits

    async def make_reel(self, picture: UploadFile, options: ReelOptions) -> GenerateReelResponse:
        with self._limits.one_video():
            folder = self._folders.create()
            try:
                return await self._make_in_time(folder, picture, options)
            except BaseException:  # also when the request is cancelled
                self._folders.discard(folder)
                raise

    async def _make_in_time(
        self, folder: Path, picture: UploadFile, options: ReelOptions
    ) -> GenerateReelResponse:
        seconds = self._settings.vm_job_timeout_seconds
        try:
            async with asyncio.timeout(seconds) as limit:
                return await self._make(folder, picture, options)
        except TimeoutError as exc:
            if not limit.expired():  # something else was too slow
                raise
            logger.warning("A video was stopped after %s seconds (VM_JOB_TIMEOUT_SECONDS)", seconds)
            raise VideoTooSlowError(seconds) from exc

    async def _make(self, folder: Path, picture: UploadFile, options: ReelOptions) -> GenerateReelResponse:
        plan = parse_instruction(
            options.instruction,
            garment_case_override=options.garment_case,
            voice_override=options.voice,
            aspect_ratio=options.aspect_ratio,
            quality=options.quality,
            speed=options.speed,
        )
        confirmed = options.photo_shows_only_clothes
        router = self._router_for(plan)
        if router:  # so that an unconfirmed photo is refused before anything is stored, counted or paid
            router.backend_for(plan, photo_shows_only_clothes=confirmed)
        work = folder / "work"
        work.mkdir()
        garment = work / "garment.png"
        await store_upload(picture, garment, max_mb=self._settings.vm_max_upload_mb)
        self._limits.reels.take()
        dressed: dict[str, TryOnResult] = {}
        if router:
            dressed = await router.dress_model_poses(
                plan, garment, work / "dressed", photo_shows_only_clothes=confirmed
            )
        pictures = {avatar_id: result.output_path for avatar_id, result in dressed.items()}
        reel = await compose_reel(
            plan,
            pictures or {scene.avatar_id: garment for scene in plan.scenes},
            folder / "reel.mp4",
            work_dir=work / "render",
            tools=MediaTools(self._settings.vm_ffmpeg_bin, self._settings.vm_ffprobe_bin),
            allow_voice=self._settings.vm_allow_network_tts,
        )
        on_display = is_underwear(plan.garment_case, plan.presentation_mode)
        previews = await in_thread(_build_previews, garment, dressed, on_display=on_display)
        await in_thread(shutil.rmtree, work)
        return _describe(plan, dressed, previews, reel, self._folders.publish(folder, reel.path))

    def _router_for(self, plan: ReelPlan) -> HybridVTONRouter | None:
        """None when the video shows only the photo itself. Underwear always goes on the display card."""
        shows_garment_photo = not plan.require_model_wear
        if shows_garment_photo and not is_underwear(plan.garment_case, plan.presentation_mode):
            return None
        return build_router(self._settings, self._limits.paid_calls)


def _describe(
    plan: ReelPlan,
    dressed: dict[str, TryOnResult],
    previews: list[DressedPreviewItem],
    reel: FinishedReel,
    job_id: str,
) -> GenerateReelResponse:
    first = next(iter(dressed.values()), None)
    return GenerateReelResponse(
        job_id=job_id,
        video_url=f"/api/v1/reels/{job_id}/video",
        engine=ENGINE_NAMES[first.backend_used] if first else WITHOUT_MODEL,
        backend_used=first.backend_used if first else "garment_only",
        is_mock=first.is_mock if first else False,
        garment_case=plan.garment_case,
        garment_case_label=plan.garment_case_label,
        presentation_mode=plan.presentation_mode,
        aspect_ratio=plan.aspect_ratio,
        quality=plan.quality,
        total_duration_sec=reel.total_seconds,
        voice=plan.voice,
        voice_note=reel.voice_problem,
        scenes_without_voice=reel.silent_scenes,
        end_card_text=plan.end_card_text,
        dressed_previews=previews,
        storyboard=[
            StoryboardItem(
                index=scene.index,
                focus_label=scene.focus_label,
                title=scene.title,
                script=scene.script,
                duration_sec=duration,
            )
            for scene, duration in zip(plan.scenes, reel.scene_seconds, strict=True)
        ],
    )
