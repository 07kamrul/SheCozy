"""The voice of a video: real when possible, and never silently missing. No test uses the real service."""

from __future__ import annotations

import asyncio
import subprocess
import sys
import types
from pathlib import Path

import pytest

from app.services import tts_service
from app.services.tts_service import MediaTools, Narrator, voice_problem


@pytest.fixture(scope="module")
def spoken_mp3(tmp_path_factory: pytest.TempPathFactory) -> bytes:
    """Two seconds of sound, as the voice service would send."""
    path = tmp_path_factory.mktemp("voice") / "spoken.mp3"
    command = ["ffmpeg", "-y", "-f", "lavfi", "-i", "sine=frequency=300:duration=2", str(path)]
    subprocess.run(command, check=True, capture_output=True)
    return path.read_bytes()


class FakeVoiceService:
    """Stands in for the edge_tts package."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch, sound: bytes, fails_from: int = 99) -> None:
        self.texts: list[str] = []
        service = self

        class Communicate:
            def __init__(self, text: str, voice: str) -> None:
                self._text = text

            async def save(self, path: str) -> None:
                service.texts.append(self._text)
                if len(service.texts) >= fails_from:
                    raise ConnectionError("service is down")
                Path(path).write_bytes(sound)

        module = types.ModuleType("edge_tts")
        module.Communicate = Communicate  # type: ignore[attr-defined]
        monkeypatch.setitem(sys.modules, "edge_tts", module)


def narrator(voice_name: str | None = "bn-BD-NabanitaNeural", *, allowed: bool = True) -> Narrator:
    return Narrator(voice_name, allowed=allowed, tools=MediaTools())


async def test_a_spoken_scene_lasts_as_long_as_its_sentence(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, spoken_mp3: bytes
) -> None:
    FakeVoiceService(monkeypatch, spoken_mp3)
    voice = narrator()

    audio = await voice.speak("হ্যালো", tmp_path / "scene.mp3", min_seconds=1.0)

    assert audio.path == tmp_path / "scene.mp3"
    assert 2.2 <= audio.seconds <= 2.8
    assert voice.problem is None
    assert voice.silent_scenes == 0


async def test_a_short_sentence_does_not_shorten_the_scene(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, spoken_mp3: bytes
) -> None:
    FakeVoiceService(monkeypatch, spoken_mp3)

    assert (await narrator().speak("হ্যালো", tmp_path / "scene.mp3", min_seconds=4.2)).seconds == 4.2


async def test_after_one_failure_the_service_is_not_asked_again(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, spoken_mp3: bytes
) -> None:
    service = FakeVoiceService(monkeypatch, spoken_mp3, fails_from=2)
    voice = narrator()

    scenes = [await voice.speak(f"scene {i}", tmp_path / f"{i}.mp3", min_seconds=2.5) for i in range(4)]

    assert [scene.path is None for scene in scenes] == [False, True, True, True]
    assert scenes[1].seconds == 2.5
    assert service.texts == ["scene 0", "scene 1"]
    assert voice.silent_scenes == 3
    assert "did not answer" in (voice.problem or "")


async def test_a_service_that_hangs_is_given_up(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    async def hang(_self: object, _path: str) -> None:
        await asyncio.sleep(3600)

    FakeVoiceService(monkeypatch, b"")
    monkeypatch.setattr(sys.modules["edge_tts"].Communicate, "save", hang)
    monkeypatch.setattr(tts_service, "VOICE_SECONDS", 0.1)
    voice = narrator()

    assert (await voice.speak("text", tmp_path / "scene.mp3", min_seconds=2.0)).path is None
    assert voice.problem


async def test_sound_that_cannot_be_played_counts_as_a_failure(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    FakeVoiceService(monkeypatch, b"not a sound")
    voice = narrator()

    assert (await voice.speak("text", tmp_path / "scene.mp3", min_seconds=2.0)).path is None
    assert voice.problem


@pytest.mark.parametrize(
    ("voice_name", "allowed", "words"),
    [(None, True, "without a voice"), ("bn-BD-NabanitaNeural", False, "turned off")],
)
async def test_a_silent_video_says_why(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, voice_name: str | None, allowed: bool, words: str
) -> None:
    service = FakeVoiceService(monkeypatch, b"")
    voice = narrator(voice_name, allowed=allowed)

    audio = await voice.speak("text", tmp_path / "scene.mp3", min_seconds=2.0)

    assert audio.path is None
    assert words in (voice.problem or "")
    assert service.texts == []


def test_a_missing_voice_package_is_reported(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(sys.modules, "edge_tts", None)

    assert "not installed" in (voice_problem(allowed=True) or "")
