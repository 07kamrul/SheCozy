"""Stops the work for a request as soon as nobody waits for the answer any more."""

from __future__ import annotations

import asyncio
from collections.abc import Coroutine
from typing import Any

from starlette.requests import Request


class ClientLeftError(Exception):
    """The browser closed the connection before the answer was ready."""


async def _until_left(request: Request) -> None:
    while (await request.receive())["type"] != "http.disconnect":
        pass


async def while_connected[T](request: Request, work: Coroutine[Any, Any, T]) -> T:
    """Do the work and return its result, but cancel it and raise ClientLeftError when the client leaves.

    The body must have been read before. After that, the server only reports that the client has left.
    """
    job, left = asyncio.create_task(work), asyncio.create_task(_until_left(request))
    try:
        await asyncio.wait([job, left], return_when=asyncio.FIRST_COMPLETED)
        if not job.done():
            raise ClientLeftError
        return job.result()
    finally:
        job.cancel()
        left.cancel()
        await asyncio.gather(job, left, return_exceptions=True)  # until the job has cleaned up
