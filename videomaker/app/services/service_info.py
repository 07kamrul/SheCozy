"""What staff should know before they upload a photo. Every sentence follows from the settings in use."""

from __future__ import annotations

import shutil

from app.config import Settings
from app.schemas import StatusResponse
from app.services.fonts import caption_problem
from app.services.reel_service import build_router
from app.services.tts_service import voice_problem
from model.tryon_types import CLOUD_ENGINES, ENGINE_NAMES, BackendStatus

UNDERWEAR = (
    "Underwear that you choose as the type or name in your text is laid on a display card on this server. "
    "It is never put on a person and never sent away."
)
NOT_SEEN = (
    "This server cannot see what a photo shows. Underwear that has another type and is not named in your "
    "text is treated as clothes, so please always choose the right type."
)
GARMENT_ONLY = "Use a photo of the garment only, without a person."
SPOKEN_TEXT = "The text that is spoken is sent to Microsoft's online voice service."
NO_FFMPEG = "FFmpeg was not found on this server, so no video can be made."


def _where_the_photo_goes(backend: BackendStatus) -> str:
    if backend.active_backend in CLOUD_ENGINES:
        name = ENGINE_NAMES[backend.active_backend]
        return (
            f"{backend.guidance} Photos of them are sent to {name}, which keeps them by its own rules, but "
            "only after you have confirmed that they show only clothes: no underwear and no person."
        )
    return f"{backend.guidance} Your photo stays on this server."


def _how_long_it_is_kept(seconds: int) -> str:
    minutes = seconds // 60
    return (
        "This server deletes your photo as soon as the video is ready, and the video "
        f"after {minutes} minute{'' if minutes == 1 else 's'}. Please download it in time."
    )


def _voice(allowed: bool) -> str:
    problem = voice_problem(allowed)
    return f"Videos have no voice. {problem}" if problem else SPOKEN_TEXT


def describe_service(settings: Settings) -> StatusResponse:
    backend = build_router(settings).status()
    has_ffmpeg = shutil.which(settings.vm_ffmpeg_bin) is not None
    notes = [
        None if has_ffmpeg else NO_FFMPEG,
        GARMENT_ONLY,
        _where_the_photo_goes(backend),
        UNDERWEAR,
        NOT_SEEN,
        _voice(settings.vm_allow_network_tts),
        _how_long_it_is_kept(settings.vm_job_ttl_seconds),
        caption_problem(),
    ]
    return StatusResponse(
        ready=has_ffmpeg and backend.active_backend != "unconfigured",
        engine=ENGINE_NAMES[backend.active_backend],
        pictures_leave_server=backend.active_backend in CLOUD_ENGINES,
        notes=[note for note in notes if note],
        max_upload_mb=settings.vm_max_upload_mb,
        ffmpeg_available=has_ffmpeg,
        backend=backend,
    )
