"""Real videos: from the upload to the finished MP4, checked with FFmpeg and ffprobe."""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageStat

from app.services import tts_service
from app.services.reel_composer import Clip, _clip_command
from app.services.tts_service import SceneAudio
from model.instruction_parser import list_garment_cases
from scripts.sample_garments import SAMPLE_GARMENTS
from tests.helpers import client_for, settings_for

GENERATE = "/api/v1/reels/generate"


def make_video(client: TestClient, picture: Path, video: Path, **choices: str) -> dict[str, Any]:
    """Ask for a video, save it as `video` and return the answer of the service."""
    options = {"quality": "720p", "speed": "fast", **choices}
    files = {"garment_image": (picture.name, picture.read_bytes(), "image/png")}
    response = client.post(GENERATE, files=files, data=options)
    assert response.status_code == 200, response.text
    answer = response.json()
    download = client.get(answer["video_url"])
    assert download.headers["content-type"] == "video/mp4"
    video.write_bytes(download.content)
    return answer


def media_details(video: Path) -> dict[str, Any]:
    command = ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(video)]
    return json.loads(subprocess.run(command, check=True, capture_output=True, text=True).stdout)


def loudest_sound(video: Path) -> float:
    """In decibels: -91 is silence."""
    command = ["ffmpeg", "-hide_banner", "-i", str(video), "-af", "volumedetect", "-vn", "-f", "null", "-"]
    report = subprocess.run(command, check=True, capture_output=True, text=True).stderr
    found = re.search(r"max_volume: (-?[\d.]+) dB", report)
    assert found, report
    return float(found.group(1))


def picture_at(video: Path, second: float) -> Image.Image:
    frame = video.with_suffix(".png")
    command = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-ss",
        str(second),
        "-i",
        str(video),
        "-frames:v",
        "1",
        str(frame),
    ]
    subprocess.run(command, check=True, capture_output=True)
    with Image.open(frame) as picture:
        return picture.convert("RGB")


@pytest.fixture
def client(tmp_path: Path) -> TestClient:
    return client_for(settings_for(tmp_path, vm_vton_backend="local_studio_fit"))


def test_there_is_a_sample_for_every_garment_type() -> None:
    assert list(SAMPLE_GARMENTS) == [case.id for case in list_garment_cases()]


@pytest.mark.parametrize("case_id", list(SAMPLE_GARMENTS))
def test_every_garment_type_gives_a_playable_video(
    client: TestClient, all_dress_fixtures: dict[str, Path], tmp_path: Path, case_id: str
) -> None:
    video = tmp_path / "reel.mp4"
    text = f"make a video of this {SAMPLE_GARMENTS[case_id].description}, every part should be brief"

    answer = make_video(client, all_dress_fixtures[case_id], video, instruction=text)

    assert answer["garment_case"] == case_id
    assert answer["backend_used"] == "local_studio_fit"
    is_underwear = case_id.startswith("inner_")
    assert answer["presentation_mode"] == ("boutique_mannequin" if is_underwear else "studio_model")
    assert len(answer["dressed_previews"]) >= 2
    assert [
        reason for preview in answer["dressed_previews"] for reason in preview["quality"]["reasons"]
    ] == []
    assert len(answer["storyboard"]) == 4

    details = media_details(video)
    kinds = {stream["codec_type"]: stream for stream in details["streams"]}
    assert len(details["streams"]) == 2
    assert kinds["audio"]["codec_name"] == "aac"
    assert (kinds["video"]["codec_name"], kinds["video"]["pix_fmt"]) == ("h264", "yuv420p")
    assert (kinds["video"]["width"], kinds["video"]["height"]) == (720, 1280)
    assert float(details["format"]["duration"]) == pytest.approx(answer["total_duration_sec"], abs=0.3)


@pytest.mark.parametrize(
    ("aspect_ratio", "quality", "size"),
    [("1:1", "720p", (720, 720)), ("16:9", "720p", (1280, 720)), ("9:16", "1080p", (1080, 1920))],
)
def test_the_video_has_the_chosen_shape(
    client: TestClient,
    all_dress_fixtures: dict[str, Path],
    tmp_path: Path,
    aspect_ratio: str,
    quality: str,
    size: tuple[int, int],
) -> None:
    video = tmp_path / "reel.mp4"

    make_video(
        client,
        all_dress_fixtures["full_dress"],
        video,
        garment_case="full_dress",
        aspect_ratio=aspect_ratio,
        quality=quality,
    )

    stream = next(s for s in media_details(video)["streams"] if s["codec_type"] == "video")
    assert (stream["width"], stream["height"]) == size


def test_a_still_picture_is_read_once_and_not_again_for_every_frame() -> None:
    """Reading it for every frame takes 800 MB for a 1080p clip: too much for two videos in one container."""
    clip = Clip(Path("a.png"), Path("text.png"), SceneAudio(seconds=2.5), "null", Path("a.mp4"))

    assert "-loop" not in _clip_command(clip, "ffmpeg")


def test_the_voice_is_heard_and_a_scene_waits_until_it_has_finished(
    tmp_path: Path, all_dress_fixtures: dict[str, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    class FiveSecondVoice:
        """Stands in for the online voice service: a tone of five seconds for every text."""

        def __init__(self, text: str, voice: str) -> None:
            self.text = text

        async def save(self, path: str) -> None:
            tone = ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=300:duration=5", path]
            subprocess.run(tone, check=True, capture_output=True)

    monkeypatch.setattr(tts_service, "_voice_package", lambda: SimpleNamespace(Communicate=FiveSecondVoice))
    client = client_for(settings_for(tmp_path, vm_vton_backend="local_studio_fit", vm_allow_network_tts=True))
    video = tmp_path / "reel.mp4"

    answer = make_video(client, all_dress_fixtures["upper_top"], video, garment_case="upper_top")

    assert answer["voice_note"] is None
    assert answer["scenes_without_voice"] == 0
    assert all(scene["duration_sec"] >= 5.3 for scene in answer["storyboard"])
    assert loudest_sound(video) > -30


def test_without_a_model_and_without_texts_only_the_photo_is_shown(
    client: TestClient, all_dress_fixtures: dict[str, Path], tmp_path: Path
) -> None:
    with_texts, plain = tmp_path / "texts.mp4", tmp_path / "plain.mp4"
    photo = all_dress_fixtures["full_dress"]

    make_video(client, photo, with_texts, instruction="maxi dress, no model")
    answer = make_video(client, photo, plain, instruction="maxi dress, no model, no text")

    assert answer["backend_used"] == "garment_only"
    assert answer["dressed_previews"] == []
    assert loudest_sound(plain) < -80
    caption_area = (60, 1080, 660, 1200)  # inside the caption card of a 720 x 1280 video
    brightness = [
        sum(ImageStat.Stat(picture_at(video, 1.0).crop(caption_area)).mean) for video in (with_texts, plain)
    ]
    assert brightness[0] < brightness[1] * 0.8
