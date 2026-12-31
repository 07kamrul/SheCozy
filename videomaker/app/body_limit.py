"""Stop reading a request as soon as it is bigger than allowed, before anything is stored."""

from __future__ import annotations

from fastapi import HTTPException
from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

# Room for the other form fields and the multipart lines around the picture.
FORM_OVERHEAD_BYTES = 64 * 1024


class BodyLimitMiddleware:
    """Checks the stated size first, then counts the bytes that really arrive."""

    def __init__(self, app: ASGIApp, max_upload_mb: int) -> None:
        self._app = app
        self._max_bytes = max_upload_mb * 1024 * 1024 + FORM_OVERHEAD_BYTES
        self._message = f"The picture is too big. It may have at most {max_upload_mb} MB."

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return
        stated = Headers(scope=scope).get("content-length")
        if stated is not None and not stated.isdecimal():
            await _answer(400, "The request states a wrong size.")(scope, receive, send)
        elif stated is not None and int(stated) > self._max_bytes:
            await _answer(413, self._message)(scope, receive, send)
        else:
            await self._app(scope, self._counted(receive), send)

    def _counted(self, receive: Receive) -> Receive:
        arrived = 0

        async def counted_receive() -> Message:
            nonlocal arrived
            message = await receive()
            arrived += len(message.get("body", b""))
            if arrived > self._max_bytes:
                raise HTTPException(status_code=413, detail=self._message)
            return message

        return counted_receive


def _answer(status: int, message: str) -> JSONResponse:
    return JSONResponse({"detail": message}, status_code=status)
