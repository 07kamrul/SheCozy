"""Makes one test video for every garment type, the same way as the page does, and reports every problem.

From the videomaker folder:
    python -m scripts.verify_all_cases
    python -m scripts.verify_all_cases --output test_outputs
    python -m scripts.verify_all_cases --output test_outputs --extra-image photo.jpg --extra-case upper_top

Nothing is kept without --output. The built-in studio is used unless --backend names another engine, so the
check sends no picture away and costs nothing. An outside provider only gets photos of clothes, and only with
--photo-shows-only-clothes.
"""

from __future__ import annotations

import argparse
import asyncio
import io
import json
import shutil
import tempfile
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import get_args

from fastapi import UploadFile

from app.config import BackendChoice, get_settings
from app.jobs import WorkFolders
from app.limits import UsageLimits
from app.services.reel_service import ReelOptions, ReelService
from model.instruction_parser import GarmentCaseId, QualityPreset
from scripts.sample_garments import SAMPLE_GARMENTS, draw_garment

ONE_DAY = 86400
INSTRUCTION = "Show every part of this garment."


@dataclass(frozen=True)
class Check:
    name: str
    garment_case: GarmentCaseId
    picture: bytes


@dataclass(frozen=True)
class Result:
    name: str
    problem: str | None = None
    seconds: float = 0.0
    engine: str = ""
    voice_note: str | None = None

    def __str__(self) -> str:
        if self.problem:
            return f"[FAILED] {self.name}: {self.problem}"
        return f"[OK] {self.name}: {self.seconds} s, {self.engine}"


async def _run(
    check: Check, service: ReelService, folders: WorkFolders, arguments: argparse.Namespace
) -> Result:
    """Make one video. A problem is returned and not raised, so that the other types are still checked."""
    options = ReelOptions(
        INSTRUCTION,
        photo_shows_only_clothes=arguments.photo_shows_only_clothes,
        garment_case=check.garment_case,
        quality=arguments.quality,
        speed="fast",
    )
    try:
        reel = await service.make_reel(UploadFile(io.BytesIO(check.picture), filename=check.name), options)
        video = folders.video(reel.job_id)
        if arguments.output and video:
            await asyncio.to_thread(shutil.copyfile, video, arguments.output / f"{check.name}.mp4")
    except Exception as error:
        return Result(check.name, problem=f"{type(error).__name__}: {error}")
    reasons = [reason for preview in reel.dressed_previews for reason in preview.quality.reasons]
    return Result(
        check.name, "; ".join(reasons) or None, reel.total_duration_sec, reel.engine, reel.voice_note
    )


async def _run_all(checks: list[Check], arguments: argparse.Namespace) -> list[Result]:
    settings = get_settings().model_copy(
        update={"vm_vton_backend": arguments.backend, "vm_allow_network_tts": arguments.voice}
    )
    limits = UsageLimits(
        parallel_jobs=1, reels_per_hour=len(checks), paid_calls_per_day=settings.vm_max_paid_calls_per_day
    )
    results: list[Result] = []
    with tempfile.TemporaryDirectory(prefix="videomaker-check-") as work:
        folders = WorkFolders(Path(work), keep_seconds=ONE_DAY)
        service = ReelService(settings, folders, limits)
        for check in checks:
            results.append(await _run(check, service, folders, arguments))
            print(results[-1], flush=True)
    return results


def _read_arguments(arguments: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Make one test video for every garment type.")
    parser.add_argument("--backend", default="local_studio_fit", choices=get_args(BackendChoice))
    parser.add_argument(
        "--photo-shows-only-clothes",
        action="store_true",
        help="confirm for all photos of clothes: no underwear and no person. "
        "Without this, an outside provider gets no photo",
    )
    parser.add_argument("--quality", default="720p", choices=get_args(QualityPreset))
    parser.add_argument("--voice", action="store_true", help="also try the online voice service")
    parser.add_argument("--output", type=Path, help="keep the videos and a report in this folder")
    parser.add_argument("--extra-image", type=Path, help="also check a garment photo of your own")
    parser.add_argument("--extra-case", default="two_piece_coord", choices=get_args(GarmentCaseId))
    return parser.parse_args(arguments)


def main(arguments: list[str] | None = None) -> int:
    options = _read_arguments(arguments)
    checks = [Check(case_id, case_id, draw_garment(sample)) for case_id, sample in SAMPLE_GARMENTS.items()]
    if options.extra_image:
        checks.append(Check("own_photo", options.extra_case, options.extra_image.read_bytes()))
    if options.output:
        options.output.mkdir(parents=True, exist_ok=True)

    results = asyncio.run(_run_all(checks, options))

    if options.output:
        report = json.dumps([asdict(result) for result in results], indent=2, ensure_ascii=False)
        (options.output / "report.json").write_text(report, encoding="utf-8")
    failed = sum(result.problem is not None for result in results)
    print(f"{len(results) - failed} of {len(results)} test videos are fine.")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
