"""What the page tells staff must be true: the engine, where photos go, the voice and the keep time."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from app.services import service_info, tts_service
from tests.helpers import client_for, settings_for


@pytest.fixture(autouse=True)
def computer_without_a_graphics_card(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("model.vton_engine.cuda_available", lambda: False)


def status_of(tmp_path: Path, **settings: Any) -> dict[str, Any]:
    answer = client_for(settings_for(tmp_path, **settings)).get("/api/v1/status").json()
    return {**answer, "text": " ".join(answer["notes"])}


def test_the_built_in_studio_keeps_the_photo_here(tmp_path: Path) -> None:
    status = status_of(tmp_path)

    assert status["engine"] == "Built-in studio"
    assert status["pictures_leave_server"] is False
    assert "Your photo stays on this server." in status["text"]


@pytest.mark.parametrize(
    ("settings", "name"),
    [
        ({"vm_fashn_api_key": "ci-only"}, "FASHN AI"),
        ({"vm_replicate_api_token": "ci-only"}, "Replicate"),
        ({"vm_hf_token": "ci-only", "vm_hf_vton_url": "https://ci-only.hf.space/run"}, "Hugging Face"),
    ],
)
def test_an_outside_provider_is_named_and_the_page_says_that_photos_go_there(
    tmp_path: Path, settings: dict[str, str], name: str
) -> None:
    status = status_of(tmp_path, **settings)

    assert status["engine"] == name
    assert status["pictures_leave_server"] is True
    assert f"makes the pictures of outer garments. Photos of them are sent to {name}" in status["text"]
    assert "stays on this server" not in status["text"]


@pytest.mark.parametrize("settings", [{}, {"vm_fashn_api_key": "ci-only"}, {"vm_vton_backend": "mock"}])
def test_the_rule_for_underwear_is_always_explained(tmp_path: Path, settings: dict[str, str]) -> None:
    text = status_of(tmp_path, **settings)["text"]

    assert "display card" in text
    assert "never put on a person and never sent away" in text


def test_the_page_says_that_the_spoken_text_goes_to_microsoft(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(tts_service, "_voice_package", lambda: object())

    text = status_of(tmp_path, vm_allow_network_tts=True)["text"]

    assert "Microsoft" in text
    assert "no voice" not in text


def test_the_page_says_why_there_is_no_voice(tmp_path: Path) -> None:
    text = status_of(tmp_path, vm_allow_network_tts=False)["text"]

    assert "Videos have no voice" in text
    assert "VM_ALLOW_NETWORK_TTS" in text
    assert "Microsoft" not in text


@pytest.mark.parametrize(
    ("seconds", "words"), [(900, "after 15 minutes"), (60, "after 1 minute."), (150, "2 minutes")]
)
def test_the_page_says_how_long_a_video_is_kept(tmp_path: Path, seconds: int, words: str) -> None:
    assert words in status_of(tmp_path, vm_job_ttl_seconds=seconds)["text"]


def test_an_engine_without_its_key_is_reported_as_not_ready(tmp_path: Path) -> None:
    status = status_of(tmp_path, vm_vton_backend="fashn")

    assert status["ready"] is False
    assert status["engine"] == "Not set up"
    assert "VM_FASHN_API_KEY" in status["text"]


def test_a_server_without_ffmpeg_is_reported_as_not_ready(tmp_path: Path) -> None:
    status = status_of(tmp_path, vm_ffmpeg_bin="no-such-ffmpeg")

    assert status["ready"] is False
    assert status["ffmpeg_available"] is False
    assert "FFmpeg was not found" in status["text"]


def test_a_problem_with_bangla_captions_is_shown(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(service_info, "caption_problem", lambda: "No Bangla font.")

    assert "No Bangla font." in status_of(tmp_path)["text"]


def test_the_page_learns_the_upload_limit(tmp_path: Path) -> None:
    assert status_of(tmp_path, vm_max_upload_mb=7)["max_upload_mb"] == 7


def test_the_status_never_contains_a_key(tmp_path: Path) -> None:
    status = status_of(tmp_path, vm_fashn_api_key="fa-ci-only-secret", vm_hf_token="hf-ci-only-secret")

    assert "ci-only-secret" not in str(status)
