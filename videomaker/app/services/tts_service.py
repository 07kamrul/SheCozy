"""Speaks the scene texts with Microsoft's online voices (package edge-tts).

A video is still made when the voice is missing, but the reason is always kept and shown to the user.
"""

from __future__ import annotations

import asyncio
import json
import logging
from dataclasses import dataclass
from pathlib import Path
from types import ModuleType

from app.services.process import run_process

logger = logging.getLogger("videomaker.tts")

VOICE_SECONDS = 20.0
PROBE_SECONDS = 15.0
SHORTEST_SPEECH = 0.4
PAUSE_AFTER_SPEECH = 0.35

NOT_CHOSEN = "You chose a video without a voice."
TURNED_OFF = "The voice is turned off on this server (VM_ALLOW_NETWORK_TTS)."
NOT_INSTALLED = "The voice package is not installed on this server."
NO_ANSWER = "The online voice service did not answer."


@dataclass(frozen=True)
class MediaTools:
    """Where FFmpeg and ffprobe are."""

    ffmpeg: str = "ffmpeg"
    ffprobe: str = "ffprobe"


@dataclass(frozen=True)
class SceneAudio:
    seconds: float
    path: Path | None = None  # None: the scene is silent


def _voice_package() -> ModuleType | None:
    try:
        import edge_tts  # type: ignore[import-not-found]
    except ImportError:
        return None
    return edge_tts


def voice_problem(allowed: bool) -> str | None:
    """Why this server cannot speak; None when it can."""
    if not allowed:
        return TURNED_OFF
    return NOT_INSTALLED if _voice_package() is None else None


async def probe_duration(media: Path, tools: MediaTools) -> float:
    """Length of a sound or video file in seconds."""
    options = ("-v", "error", "-show_entries", "format=duration", "-of", "json")
    command: list[str | Path] = [tools.ffprobe, *options, media]
    answer = json.loads(await run_process(command, timeout_seconds=PROBE_SECONDS))
    return float(answer["format"]["duration"])


class Narrator:
    """The voice of one video. After the first failure it stays silent: a dead service costs one wait."""

    def __init__(self, voice_name: str | None, *, allowed: bool, tools: MediaTools) -> None:
        self._voice_name = voice_name
        self._tools = tools
        self.problem: str | None = voice_problem(allowed) if voice_name else NOT_CHOSEN
        self.silent_scenes = 0

    async def speak(self, text: str, path: Path, *, min_seconds: float) -> SceneAudio:
        """Speak one scene into `path`. The scene lasts at least `min_seconds`."""
        if self.problem is None:
            try:
                return await self._speak(text, path, min_seconds)
            except Exception as exc:  # whatever happens at the service, the video is still made
                logger.warning("The voice service failed, the rest of the video is silent: %r", exc)
                self.problem = NO_ANSWER
        self.silent_scenes += 1
        return SceneAudio(seconds=min_seconds)

    async def _speak(self, text: str, path: Path, min_seconds: float) -> SceneAudio:
        package = _voice_package()
        if package is None:
            raise RuntimeError(NOT_INSTALLED)
        async with asyncio.timeout(VOICE_SECONDS):
            await package.Communicate(text, voice=self._voice_name).save(str(path))
        spoken = await probe_duration(path, self._tools)
        if spoken < SHORTEST_SPEECH:
            raise RuntimeError("the service sent no speech")
        return SceneAudio(seconds=max(min_seconds, spoken + PAUSE_AFTER_SPEECH), path=path)
