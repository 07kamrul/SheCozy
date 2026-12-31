"""An upload that is too big is refused while it arrives, before it is stored."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

from app.main import create_app
from tests.helpers import client_for, settings_for

GENERATE = "/api/v1/reels/generate"
CHUNK = b"x" * 65536
FORM_START = (
    b'--limit\r\nContent-Disposition: form-data; name="garment_image"; filename="a.png"\r\n'
    b"Content-Type: image/png\r\n\r\n"
)


def upload_in_chunks(app: Any, chunks: int, headers: list[tuple[bytes, bytes]]) -> tuple[int, int]:
    """Send a form with `chunks` pieces of 64 KB; return the answer's status and the pieces that were read."""
    pieces = [FORM_START, *([CHUNK] * chunks), b"\r\n--limit--\r\n"]
    statuses: list[int] = []
    taken = 0

    async def receive() -> dict[str, Any]:
        nonlocal taken
        body = pieces[taken]
        taken += 1
        return {"type": "http.request", "body": body, "more_body": taken < len(pieces)}

    async def send(message: dict[str, Any]) -> None:
        if message["type"] == "http.response.start":
            statuses.append(message["status"])

    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "POST", "scheme": "http",
        "path": GENERATE, "raw_path": GENERATE.encode(), "query_string": b"", "root_path": "",
        "headers": [
            (b"host", b"localhost"), (b"content-type", b"multipart/form-data; boundary=limit"), *headers,
        ],
        "client": ("127.0.0.1", 50000), "server": ("localhost", 80),
    }  # fmt: skip
    asyncio.run(app(scope, receive, send))
    return statuses[0], taken


def test_an_upload_that_says_it_is_too_big_is_refused_unread(tmp_path: Path) -> None:
    app = create_app(settings_override=settings_for(tmp_path, vm_max_upload_mb=1))

    status, taken = upload_in_chunks(app, 100, [(b"content-length", b"6553600")])

    assert status == 413
    assert taken == 0


def test_an_upload_without_a_stated_size_is_stopped_at_the_limit(tmp_path: Path) -> None:
    app = create_app(settings_override=settings_for(tmp_path, vm_max_upload_mb=1))

    status, taken = upload_in_chunks(app, 100, [(b"transfer-encoding", b"chunked")])

    assert status == 413
    assert taken <= 19  # 1 MB is 16 pieces; the rest is room for the other form fields


def test_an_upload_that_lies_about_its_size_is_stopped_at_the_limit(tmp_path: Path) -> None:
    app = create_app(settings_override=settings_for(tmp_path, vm_max_upload_mb=1))

    status, taken = upload_in_chunks(app, 100, [(b"content-length", b"1000")])

    assert status == 413
    assert taken <= 19


def test_a_nonsense_size_is_refused(tmp_path: Path) -> None:
    app = create_app(settings_override=settings_for(tmp_path))

    status, taken = upload_in_chunks(app, 1, [(b"content-length", b"-5")])

    assert status == 400
    assert taken == 0


def test_the_refusal_says_how_big_a_picture_may_be(tmp_path: Path) -> None:
    client = client_for(settings_for(tmp_path, vm_max_upload_mb=1))

    response = client.post(GENERATE, files={"garment_image": ("a.png", b"x" * 2_000_000, "image/png")})

    assert response.status_code == 413
    assert "1 MB" in response.json()["detail"]
