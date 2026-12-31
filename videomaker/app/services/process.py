"""Runs FFmpeg and ffprobe, and never leaves one running behind."""

from __future__ import annotations

import asyncio
from collections.abc import Sequence
from contextlib import suppress
from pathlib import Path

ERROR_TAIL = 400


class ProcessError(RuntimeError):
    """The program is missing, was too slow or reported an error. For the server log, not for users."""


async def run_process(command: Sequence[str | Path], *, timeout_seconds: float) -> bytes:
    """Run a program to its end and return what it printed.

    When it takes too long, or when the caller is cancelled, the program is stopped before this returns.
    """
    name = Path(command[0]).name
    try:
        process = await asyncio.create_subprocess_exec(
            *map(str, command),
            stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
    except OSError as exc:
        raise ProcessError(f"{name} could not be started: {exc}") from exc
    try:
        async with asyncio.timeout(timeout_seconds):
            output, errors = await process.communicate()
    except TimeoutError as exc:
        raise ProcessError(f"{name} took longer than {timeout_seconds:g} seconds") from exc
    finally:
        if process.returncode is None:
            with suppress(ProcessLookupError):  # it has just ended by itself
                process.kill()
            await process.wait()
    if process.returncode != 0:
        detail = errors.decode("utf-8", errors="replace")[-ERROR_TAIL:]
        raise ProcessError(f"{name} failed with code {process.returncode}: {detail}")
    return output
