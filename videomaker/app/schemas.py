"""Pydantic v2 API schemas for SheCozy VideoMaker."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

from model.instruction_parser import GarmentCase
from model.quality_gate import QualityReport
from model.vton_engine import BackendStatus


class HealthResponse(BaseModel):
    status: Literal["ok"]


class StatusResponse(BaseModel):
    """For staff only: whether videos can be made, with what, and what happens to the photo."""

    ready: bool
    engine: str
    pictures_leave_server: bool
    notes: list[str]
    max_upload_mb: int
    ffmpeg_available: bool
    backend: BackendStatus


class AvatarInfo(BaseModel):
    id: str
    pose: str
    label: str


class ModelCasesResponse(BaseModel):
    model_id: str
    model_version: str
    cases: list[GarmentCase]
    avatars: list[AvatarInfo]


class DressedPreviewItem(BaseModel):
    avatar_id: str
    label: str
    data_uri: str
    quality: QualityReport


class StoryboardItem(BaseModel):
    index: int
    focus_label: str
    title: str
    script: str
    duration_sec: float


class GenerateReelResponse(BaseModel):
    job_id: str
    video_url: str
    engine: str  # what made the pictures, in words for the user
    backend_used: str
    is_mock: bool
    garment_case: str
    garment_case_label: str
    presentation_mode: str
    aspect_ratio: str
    quality: str
    total_duration_sec: float
    voice: str
    voice_note: str | None  # why some or all scenes have no voice
    scenes_without_voice: int
    end_card_text: str
    dressed_previews: list[DressedPreviewItem]
    storyboard: list[StoryboardItem]
