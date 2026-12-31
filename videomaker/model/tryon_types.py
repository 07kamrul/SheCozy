"""Types shared by everything that dresses the studio model or fills a display card."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal, Protocol

from pydantic import BaseModel

MODEL_DIR = Path(__file__).resolve().parent
MANIFEST_PATH = MODEL_DIR / "model_manifest.json"

# Left, top, right, bottom as fractions of the picture. The bottom may be below 1.0's edge (cut off).
Box = tuple[float, float, float, float]
PresentationMode = Literal["boutique_mannequin", "studio_model"]
BackendName = Literal[
    "local_studio_fit", "local_gpu", "fashn", "replicate", "hf_space", "mock", "unconfigured"
]
CLOUD_ENGINES: tuple[BackendName, ...] = ("fashn", "replicate", "hf_space")
ENGINE_NAMES: dict[str, str] = {
    "local_studio_fit": "Built-in studio",
    "local_gpu": "Try-on model on this server",
    "fashn": "FASHN AI",
    "replicate": "Replicate",
    "hf_space": "Hugging Face",
    "mock": "Test mode",
    "unconfigured": "Not set up",
}


class VTONConfigurationError(RuntimeError):
    """The chosen engine cannot be used with these settings. The message may be shown to staff."""


class UnconfirmedPhotoError(RuntimeError):
    """The photo would leave this server, but staff have not confirmed what it shows. For staff to read."""


class VTONProviderError(RuntimeError):
    """An outside provider could not be reached or did not deliver a usable picture."""


class TryOnRequest(BaseModel):
    """One garment for one pose of the studio model, or for one display card."""

    garment_path: Path
    garment_case: str
    presentation_mode: PresentationMode = "studio_model"
    avatar_id: str
    avatar_path: Path
    body_box: Box
    vton_category_local: str
    vton_category_fashn: str
    vton_category_replicate: str
    garment_prompt: str
    photo_shows_only_clothes: bool = False  # confirmed by staff: no underwear and no person


class TryOnResult(BaseModel):
    avatar_id: str
    output_path: Path
    backend_used: str
    placed_box: Box  # where the garment is in the finished picture
    is_mock: bool = False


class BackendStatus(BaseModel):
    """Which engine is used. For staff only."""

    active_backend: BackendName
    cuda_available: bool
    configured_cloud_providers: list[str]
    model_id: str
    model_version: str
    ready_for_photoreal_tryon: bool
    ready_for_local_generation: bool = True
    guidance: str


class VTONBackend(Protocol):
    """Protocol implemented by every local, cloud and test engine."""

    name: str
    is_paid: bool

    async def dress_model(self, req: TryOnRequest, output_path: Path) -> TryOnResult: ...


class CallBudget(Protocol):
    """Counts calls that cost money. `take` raises when none are left."""

    def take(self, count: int = 1) -> None: ...

    def give_back(self, count: int) -> None: ...


@lru_cache(maxsize=1)
def load_model_manifest() -> dict[str, Any]:
    with MANIFEST_PATH.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def is_underwear(garment_case: str, presentation_mode: str) -> bool:
    return garment_case.startswith("inner_") or presentation_mode == "boutique_mannequin"


def refuse_underwear(req: TryOnRequest, engine: str) -> None:
    """Second barrier behind the router: underwear is never put on a person or sent away."""
    if is_underwear(req.garment_case, req.presentation_mode):
        raise VTONConfigurationError(f"{engine} must not be used for underwear.")


def refuse_unconfirmed_photo(engine: str, *, photo_shows_only_clothes: bool) -> None:
    """Only staff can see what a photo shows, so without their word it is not sent to an outside provider."""
    if not photo_shows_only_clothes:
        raise UnconfirmedPhotoError(
            f"The photo would be sent to {ENGINE_NAMES[engine]}. "
            "Please confirm first that it shows only clothes: no underwear and no person."
        )
