"""The page and the API."""

from __future__ import annotations

import asyncio
import logging
from typing import Literal

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse

from app.config import BASE_DIR
from app.limits import LimitReached
from app.schemas import AvatarInfo, GenerateReelResponse, HealthResponse, ModelCasesResponse, StatusResponse
from app.security import HEALTH_PATH
from app.services.reel_service import ReelOptions
from app.services.service_info import describe_service
from model.instruction_parser import (
    AspectRatio,
    GarmentCaseId,
    QualityPreset,
    UnclearInstructionError,
    VoiceOption,
    list_garment_cases,
)
from model.vton_engine import VTONConfigurationError, VTONProviderError, load_model_manifest

logger = logging.getLogger("videomaker.api")
router = APIRouter()

STATIC_DIR = BASE_DIR / "static"
MAX_INSTRUCTION_LENGTH = 4000
# Names no garment on purpose: a type must be chosen, or named by the user.
DEFAULT_INSTRUCTION = "Make a short video that shows every part of this garment."


@router.get("/", include_in_schema=False)
async def page() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html", media_type="text/html; charset=utf-8")


@router.get(HEALTH_PATH, response_model=HealthResponse)
async def health() -> HealthResponse:
    """Open to everyone, so it says nothing except that the service answers."""
    return HealthResponse(status="ok")


@router.get("/api/v1/status", response_model=StatusResponse)
async def status(request: Request) -> StatusResponse:
    return await asyncio.to_thread(describe_service, request.app.state.settings)


@router.get("/api/v1/model/cases", response_model=ModelCasesResponse)
async def model_cases() -> ModelCasesResponse:
    manifest = load_model_manifest()
    return ModelCasesResponse(
        model_id=manifest["model_id"],
        model_version=manifest["version"],
        cases=list_garment_cases(),
        avatars=[AvatarInfo(id=a["id"], pose=a["pose"], label=a["label"]) for a in manifest["avatars"]],
    )


@router.post("/api/v1/reels/generate", response_model=GenerateReelResponse)
async def generate_reel(
    request: Request,
    garment_image: UploadFile = File(...),
    instruction: str = Form(default=DEFAULT_INSTRUCTION, max_length=MAX_INSTRUCTION_LENGTH),
    garment_case: GarmentCaseId | Literal["auto"] = Form(default="auto"),
    voice: VoiceOption | Literal["auto"] = Form(default="auto"),
    aspect_ratio: AspectRatio = Form(default="9:16"),
    quality: QualityPreset = Form(default="1080p"),
    speed: Literal["auto", "slow", "normal", "fast"] = Form(default="auto"),
) -> GenerateReelResponse:
    options = ReelOptions(
        instruction=instruction,
        garment_case=garment_case,
        voice=voice,
        aspect_ratio=aspect_ratio,
        quality=quality,
        speed=speed,
    )
    try:
        return await request.app.state.reels.make_reel(garment_image, options)
    except HTTPException:
        raise
    except UnclearInstructionError as exc:
        raise HTTPException(400, str(exc)) from exc
    except LimitReached as exc:
        raise HTTPException(429, str(exc), headers={"Retry-After": str(exc.retry_after)}) from exc
    except VTONConfigurationError as exc:
        raise HTTPException(503, str(exc)) from exc
    except VTONProviderError as exc:
        logger.warning("Try-on provider error: %s", exc)
        raise HTTPException(
            502, "The outside try-on service did not deliver a usable picture. Please try again later."
        ) from exc
    except Exception as exc:
        logger.exception("Making a video failed")
        raise HTTPException(500, "The video could not be made. Please check the server log.") from exc


@router.get("/api/v1/reels/{job_id}/video")
async def download_reel(request: Request, job_id: str) -> FileResponse:
    video = request.app.state.folders.video(job_id)
    if video is None:
        raise HTTPException(status_code=404, detail="This video has expired or never existed.")
    return FileResponse(video, media_type="video/mp4", filename=f"shecozy-reel-{job_id[:8]}.mp4")
