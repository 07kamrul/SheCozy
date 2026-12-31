"""A step in a thread cannot be stopped, so a cancelled job waits for its end and leaves nothing running."""

from __future__ import annotations

import asyncio
import threading

import pytest

from model.threads import in_thread


async def test_the_result_and_the_arguments_are_passed_on() -> None:
    assert await in_thread("{} {name}".format, "a", name="b") == "a b"


async def test_an_error_is_passed_on() -> None:
    with pytest.raises(ValueError, match="invalid literal"):
        await in_thread(int, "x")


@pytest.mark.parametrize("fails", [False, True])
async def test_a_cancelled_step_is_waited_for(fails: bool) -> None:
    started, may_end, ended = threading.Event(), threading.Event(), threading.Event()

    def step() -> None:
        started.set()
        may_end.wait(10)
        ended.set()
        if fails:
            raise RuntimeError("too late to matter")

    job = asyncio.create_task(in_thread(step))
    while not started.is_set():
        await asyncio.sleep(0.01)

    for _ in range(3):  # also when it is cancelled again and again
        job.cancel()
        await asyncio.sleep(0.02)
    assert not job.done()

    may_end.set()
    with pytest.raises(asyncio.CancelledError):
        await job
    assert ended.is_set()
