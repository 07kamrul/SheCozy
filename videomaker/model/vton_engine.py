"""Chooses the try-on engine: the built-in studio, a graphics card on this server, or an outside provider.

Underwear has no choice: it always goes to the built-in display card. The outside engines and the
graphics-card engine also refuse it themselves (model/tryon_types.py).
"""

from __future__ import annotations

import asyncio
from pathlib import Path

import httpx

from model.cloud_backends import (
    FashnVTONBackend,
    HuggingFaceVTONBackend,
    ReplicateVTONBackend,
    check_provider_url,
)
from model.instruction_parser import ReelPlan
from model.local_backends import (
    DeterministicTestVTONBackend,
    LocalCatVTONBackend,
    LocalStudioFitBackend,
    cuda_available,
)
from model.tryon_types import (
    MODEL_DIR,
    BackendName,
    BackendStatus,
    CallBudget,
    TryOnRequest,
    TryOnResult,
    VTONBackend,
    VTONConfigurationError,
    VTONProviderError,
    is_underwear,
    load_model_manifest,
)

__all__ = [
    "MODEL_DIR",
    "BackendStatus",
    "DeterministicTestVTONBackend",
    "FashnVTONBackend",
    "HuggingFaceVTONBackend",
    "HybridVTONRouter",
    "LocalCatVTONBackend",
    "LocalStudioFitBackend",
    "ReplicateVTONBackend",
    "TryOnRequest",
    "TryOnResult",
    "VTONBackend",
    "VTONConfigurationError",
    "VTONProviderError",
    "check_provider_url",
    "load_model_manifest",
]

CLOUD_ENGINES: tuple[BackendName, ...] = ("fashn", "replicate", "hf_space")
AUTO_ORDER: tuple[BackendName, ...] = ("local_gpu", *CLOUD_ENGINES, "local_studio_fit")
ENGINE_NAMES: dict[str, str] = {
    "local_studio_fit": "Built-in studio",
    "local_gpu": "Try-on model on this server",
    "fashn": "FASHN AI",
    "replicate": "Replicate",
    "hf_space": "Hugging Face",
    "mock": "Test mode",
    "unconfigured": "Not set up",
}
GUIDANCE: dict[str, str] = {
    "local_studio_fit": "The built-in studio on this server makes the pictures.",
    "local_gpu": "The try-on model on this server's graphics card makes the pictures.",
    "fashn": "FASHN AI makes the pictures of outer garments.",
    "replicate": "Replicate makes the pictures of outer garments.",
    "hf_space": "Hugging Face makes the pictures of outer garments.",
    "mock": "Test mode: pictures of outer garments are rough placeholders.",
}
MISSING: dict[str, str] = {
    "local_gpu": "VM_VTON_BACKEND=local needs an NVIDIA graphics card, and this computer has none.",
    "fashn": "VM_VTON_BACKEND=fashn needs VM_FASHN_API_KEY.",
    "replicate": "VM_VTON_BACKEND=replicate needs VM_REPLICATE_API_TOKEN.",
    "hf_space": "VM_VTON_BACKEND=hf_space needs VM_HF_TOKEN and VM_HF_VTON_URL.",
}


class HybridVTONRouter:
    """Selects one engine from the settings and dresses every pose of a plan with it."""

    def __init__(
        self,
        *,
        preferred_backend: str = "auto",
        fashn_api_key: str = "",
        replicate_api_token: str = "",
        hf_token: str = "",
        hf_vton_url: str = "",
        model_cache_dir: Path | None = None,
        cuda_override: bool | None = None,
        http_client: httpx.AsyncClient | None = None,
        paid_calls: CallBudget | None = None,
    ) -> None:
        self._preferred = "local_gpu" if preferred_backend == "local" else preferred_backend
        self._fashn_key = fashn_api_key.strip()
        self._replicate_token = replicate_api_token.strip()
        self._hf_token = hf_token.strip()
        self._hf_url = hf_vton_url.strip()
        self._cache_dir = model_cache_dir or (MODEL_DIR.parent / ".model_cache")
        self._cuda = cuda_available() if cuda_override is None else cuda_override
        self._http_client = http_client
        self._paid_calls = paid_calls

    def _usable(self) -> dict[str, bool]:
        return {
            "local_studio_fit": True,
            "mock": True,
            "local_gpu": self._cuda,
            "fashn": bool(self._fashn_key),
            "replicate": bool(self._replicate_token),
            "hf_space": bool(self._hf_token and self._hf_url),
        }

    def active_backend(self) -> BackendName:
        """The engine for outer garments. A chosen engine that cannot be used is never replaced silently."""
        usable = self._usable()
        order = AUTO_ORDER if self._preferred == "auto" else (self._preferred,)
        return next((name for name in order if usable.get(name)), "unconfigured")  # type: ignore[return-value]

    def status(self) -> BackendStatus:
        manifest = load_model_manifest()
        active = self.active_backend()
        usable = self._usable()
        return BackendStatus(
            active_backend=active,
            cuda_available=self._cuda,
            configured_cloud_providers=[name for name in CLOUD_ENGINES if usable[name]],
            model_id=manifest["model_id"],
            model_version=manifest["version"],
            ready_for_photoreal_tryon=active in ("local_gpu", *CLOUD_ENGINES),
            ready_for_local_generation=active != "unconfigured",
            guidance=GUIDANCE.get(active) or MISSING.get(self._preferred, "Unknown VM_VTON_BACKEND."),
        )

    def resolve_backend(self) -> VTONBackend:
        """The engine for outer garments."""
        active = self.active_backend()
        if active == "fashn":
            return FashnVTONBackend(self._fashn_key, client=self._http_client)
        if active == "replicate":
            return ReplicateVTONBackend(self._replicate_token, client=self._http_client)
        if active == "hf_space":
            return HuggingFaceVTONBackend(self._hf_token, self._hf_url, client=self._http_client)
        if active == "local_gpu":
            return LocalCatVTONBackend(self._cache_dir)
        if active == "local_studio_fit":
            return LocalStudioFitBackend()
        if active == "mock":
            return DeterministicTestVTONBackend()
        raise VTONConfigurationError(self.status().guidance)

    def backend_for(self, plan: ReelPlan) -> VTONBackend:
        """Underwear always goes to the built-in display card, whatever is configured."""
        if is_underwear(plan.garment_case, plan.presentation_mode):
            return LocalStudioFitBackend()
        return self.resolve_backend()

    async def dress_model_poses(
        self, plan: ReelPlan, garment_path: Path, output_dir: Path
    ) -> dict[str, TryOnResult]:
        """Make one picture for every different pose in the plan."""
        backend = self.backend_for(plan)
        await asyncio.to_thread(output_dir.mkdir, parents=True, exist_ok=True)
        requests = _requests(plan, garment_path)
        budget = self._paid_calls if backend.is_paid else None
        if budget:
            budget.take(len(requests))
        unused = len(requests)
        results: dict[str, TryOnResult] = {}
        try:
            for request in requests:
                unused -= 1
                results[request.avatar_id] = await backend.dress_model(
                    request, output_dir / f"dressed_{request.avatar_id}.png"
                )
        finally:
            if budget:
                budget.give_back(unused)
        return results


def _requests(plan: ReelPlan, garment_path: Path) -> list[TryOnRequest]:
    avatars = {avatar["id"]: avatar for avatar in load_model_manifest()["avatars"]}
    poses = dict.fromkeys(scene.avatar_id for scene in plan.scenes)
    return [
        TryOnRequest(
            garment_path=garment_path,
            garment_case=plan.garment_case,
            presentation_mode=plan.presentation_mode,
            avatar_id=pose,
            avatar_path=MODEL_DIR / avatars[pose]["file"],
            body_box=avatars[pose]["body_boxes"][plan.vton_category_local],
            vton_category_local=plan.vton_category_local,
            vton_category_fashn=plan.vton_category_fashn,
            vton_category_replicate=plan.vton_category_replicate,
            garment_prompt=plan.garment_prompt,
        )
        for pose in poses
    ]
