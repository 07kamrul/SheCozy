"""Programs we start (FFmpeg, ffprobe) never keep running after a time-out or a cancelled request."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

import pytest

from app.services.process import ProcessError, run_process

# Writes to a file every 20 ms, so the test can see whether it is still alive.
HEARTBEAT = "import sys, time\nwhile True:\n    open(sys.argv[1], 'a').write('x')\n    time.sleep(0.02)\n"


async def wait_for_first_beat(beats: Path) -> None:
    async with asyncio.timeout(20):
        while not beats.exists():
            await asyncio.sleep(0.02)


async def is_silent(beats: Path) -> bool:
    before = beats.stat().st_size
    await asyncio.sleep(0.4)
    return beats.stat().st_size == before


async def test_the_output_is_returned() -> None:
    assert (await run_process([sys.executable, "-c", "print('done')"], timeout_seconds=20)).strip() == b"done"


async def test_a_program_that_is_too_slow_is_stopped(tmp_path: Path) -> None:
    beats = tmp_path / "beats"

    with pytest.raises(ProcessError, match="longer than 3 seconds"):
        await run_process([sys.executable, "-c", HEARTBEAT, str(beats)], timeout_seconds=3)

    assert beats.exists()
    assert await is_silent(beats)


async def test_a_program_is_stopped_when_the_request_is_cancelled(tmp_path: Path) -> None:
    beats = tmp_path / "beats"
    task = asyncio.create_task(run_process([sys.executable, "-c", HEARTBEAT, str(beats)], timeout_seconds=60))
    await wait_for_first_beat(beats)

    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert await is_silent(beats)


async def test_a_failure_says_what_went_wrong() -> None:
    script = "import sys; sys.stderr.write('no such codec'); sys.exit(3)"

    with pytest.raises(ProcessError, match="code 3.*no such codec"):
        await run_process([sys.executable, "-c", script], timeout_seconds=20)


async def test_a_program_that_is_not_installed_is_a_clear_error() -> None:
    with pytest.raises(ProcessError, match="no-such-program could not be started"):
        await run_process(["no-such-program"], timeout_seconds=5)


async def test_a_program_cannot_wait_for_keyboard_input() -> None:
    script = "import sys; print(len(sys.stdin.read()))"

    assert (await run_process([sys.executable, "-c", script], timeout_seconds=20)).strip() == b"0"
