"""Runs slow steps in a thread and never leaves one behind."""

from __future__ import annotations

import asyncio
from collections.abc import Callable


async def in_thread[**P, T](function: Callable[P, T], *args: P.args, **kwargs: P.kwargs) -> T:
    """Like asyncio.to_thread, but when the job is cancelled, this first waits until the step has ended.

    A thread cannot be stopped. Left alone, it would write files again that have just been deleted.
    """
    step = asyncio.create_task(asyncio.to_thread(function, *args, **kwargs))
    is_cancelled = False
    while not step.done():
        try:
            await asyncio.wait([step])
        except asyncio.CancelledError:
            is_cancelled = True
    if is_cancelled:
        step.exception()  # read, or asyncio reports it as forgotten
        raise asyncio.CancelledError
    return step.result()
