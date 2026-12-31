"""Turns the plan and its pictures into one MP4: moving pictures, captions, voice and a closing card."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageOps

from app.services.caption_renderer import render_end_card_overlay, render_scene_overlay
from app.services.process import run_process
from app.services.tts_service import MediaTools, Narrator, SceneAudio
from model.instruction_parser import AspectRatio, QualityPreset, ReelPlan, ScenePlan

RESOLUTION_MAP: dict[tuple[AspectRatio, QualityPreset], tuple[int, int]] = {
    ("9:16", "720p"): (720, 1280),
    ("9:16", "1080p"): (1080, 1920),
    ("1:1", "720p"): (720, 720),
    ("1:1", "1080p"): (1080, 1080),
    ("16:9", "720p"): (1280, 720),
    ("16:9", "1080p"): (1920, 1080),
}
FRAMES_PER_SECOND = 24
END_CARD_SECONDS = 1.8
RENDER_SECONDS = 300.0  # far more than a clip needs; a program that is still running then hangs
SILENCE = ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"]
ENCODING = [
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
]  # fmt: skip


@dataclass(frozen=True)
class FinishedReel:
    path: Path
    scene_seconds: list[float]
    voice_problem: str | None
    silent_scenes: int

    @property
    def total_seconds(self) -> float:
        return round(sum(self.scene_seconds) + END_CARD_SECONDS, 1)


@dataclass(frozen=True)
class Clip:
    """Everything one clip is made of."""

    picture: Path
    overlay: Path | None
    audio: SceneAudio
    picture_filter: str
    output: Path


def _prepare_canvas(
    source: Path, crop_box: tuple[float, float, float, float], size: tuple[int, int], output: Path
) -> None:
    """Cut out the part the scene shows, a little bigger than the video so that it can move smoothly."""
    with Image.open(source) as raw:
        picture = raw.convert("RGB")
    width, height = picture.size
    left = max(0, min(width - 16, int(width * crop_box[0])))
    top = max(0, min(height - 16, int(height * crop_box[1])))
    right = max(left + 16, min(width, int(width * crop_box[2])))
    bottom = max(top + 16, min(height, int(height * crop_box[3])))
    bigger = (int(size[0] * 1.12), int(size[1] * 1.12))
    fitted = ImageOps.fit(
        picture.crop((left, top, right, bottom)), bigger, Image.Resampling.LANCZOS, centering=(0.5, 0.35)
    )
    fitted.save(output, format="PNG", compress_level=1)


def _motion_filter(motion: str, size: tuple[int, int], seconds: float) -> str:
    frames = max(FRAMES_PER_SECOND, round(seconds * FRAMES_PER_SECOND))
    middle = "ih/2-(ih/zoom/2)"
    zoom, y = {
        "zoom_in": (f"1+0.08*on/{frames}", middle),
        "slow_push": (f"1+0.06*on/{frames}", "ih*0.42-(ih/zoom/2)"),
        "pan_down": ("1.07", f"(ih-ih/zoom)*on/{frames}"),
        "pan_up": ("1.07", f"(ih-ih/zoom)*(1-on/{frames})"),
        "still": ("1", "0"),
    }[motion]
    return (
        f"zoompan=z='{zoom}':x='iw/2-(iw/zoom/2)':y='{y}'"
        f":d={frames}:s={size[0]}x{size[1]}:fps={FRAMES_PER_SECOND}"
    )


def _clip_command(clip: Clip, ffmpeg: str) -> list[str | Path]:
    # Both pictures are read once. The filters repeat them, which needs a third less memory than "-loop 1".
    inputs: list[str | Path] = ["-i", clip.picture]
    video_filter = f"[0:v]{clip.picture_filter}[picture]"
    if clip.overlay:
        inputs += ["-i", clip.overlay]
        video_filter += ";[picture][1:v]overlay=0:0:format=auto,format=yuv420p[video]"
    else:
        video_filter += ";[picture]format=yuv420p[video]"
    audio_input = 2 if clip.overlay else 1
    inputs += SILENCE if clip.audio.path is None else ["-i", clip.audio.path]
    return [
        ffmpeg, "-y", *inputs,
        "-filter_complex", f"{video_filter};[{audio_input}:a]apad[sound]",
        "-map", "[video]", "-map", "[sound]", "-t", f"{clip.audio.seconds:.2f}",
        "-r", str(FRAMES_PER_SECOND), *ENCODING, clip.output,
    ]  # fmt: skip


class _Studio:
    """Renders the clips of one video in one work folder."""

    def __init__(self, plan: ReelPlan, work_dir: Path, tools: MediaTools, narrator: Narrator) -> None:
        self._plan = plan
        self._size = RESOLUTION_MAP[(plan.aspect_ratio, plan.quality)]
        self._work_dir = work_dir
        self._tools = tools
        self._narrator = narrator

    async def _render(self, clip: Clip) -> Path:
        await run_process(_clip_command(clip, self._tools.ffmpeg), timeout_seconds=RENDER_SECONDS)
        return clip.output

    async def scene(self, scene: ScenePlan, picture: Path) -> tuple[Path, float]:
        name = self._work_dir / f"scene_{scene.index}"
        audio = await self._narrator.speak(
            scene.script, name.with_suffix(".mp3"), min_seconds=scene.duration_sec
        )
        canvas = name.with_suffix(".png")
        await asyncio.to_thread(_prepare_canvas, picture, scene.crop_box, self._size, canvas)
        overlay = None
        if self._plan.show_captions:
            overlay = await asyncio.to_thread(
                render_scene_overlay,
                *self._size,
                focus_label=scene.focus_label,
                badge=scene.badge,
                title=scene.title,
                subtitle=scene.script,
                output_path=self._work_dir / f"scene_{scene.index}_text.png",
            )
        motion = _motion_filter(scene.motion, self._size, audio.seconds)
        return await self._render(
            Clip(canvas, overlay, audio, motion, name.with_suffix(".mp4"))
        ), audio.seconds

    async def end_card(self, picture: Path) -> Path:
        canvas = self._work_dir / "end.png"
        await asyncio.to_thread(_prepare_canvas, picture, (0.0, 0.0, 1.0, 1.0), self._size, canvas)
        overlay = await asyncio.to_thread(
            render_end_card_overlay,
            *self._size,
            cta_text=self._plan.end_card_text,
            output_path=self._work_dir / "end_text.png",
        )
        still = _motion_filter("still", self._size, END_CARD_SECONDS)
        audio = SceneAudio(seconds=END_CARD_SECONDS)
        return await self._render(Clip(canvas, overlay, audio, still, self._work_dir / "end.mp4"))

    async def join(self, clips: list[Path], output: Path) -> None:
        clip_list = self._work_dir / "clips.txt"
        # Only the names, which are ours: FFmpeg looks for them next to the list.
        clip_list.write_text("".join(f"file '{clip.name}'\n" for clip in clips), encoding="utf-8")
        command: list[str | Path] = [self._tools.ffmpeg, "-y", "-f", "concat", "-i", clip_list, *ENCODING]
        await run_process([*command, "-movflags", "+faststart", output], timeout_seconds=RENDER_SECONDS)


async def compose_reel(
    plan: ReelPlan,
    pictures: dict[str, Path],
    output: Path,
    *,
    work_dir: Path,
    tools: MediaTools,
    allow_voice: bool,
) -> FinishedReel:
    """Render every scene and the closing card, and join them into one H.264/AAC file."""
    await asyncio.to_thread(work_dir.mkdir, parents=True, exist_ok=True)
    narrator = Narrator(plan.voice_name, allowed=allow_voice, tools=tools)
    studio = _Studio(plan, work_dir, tools, narrator)
    clips: list[Path] = []
    seconds: list[float] = []
    for scene in plan.scenes:
        clip, length = await studio.scene(scene, pictures[scene.avatar_id])
        clips.append(clip)
        seconds.append(round(length, 2))
    clips.append(await studio.end_card(next(iter(pictures.values()))))
    await studio.join(clips, output)
    return FinishedReel(output, seconds, narrator.problem, narrator.silent_scenes)
