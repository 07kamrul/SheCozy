"""Checks and stores the uploaded garment picture."""

from __future__ import annotations

from pathlib import Path

from fastapi import HTTPException, UploadFile

from model.pictures import PictureError, read_picture
from model.threads import in_thread

MIN_SIDE = 200
MAX_STRETCH = 4


def _check_and_store(raw: bytes, destination: Path) -> None:
    picture = read_picture(raw, min_side=MIN_SIDE, max_stretch=MAX_STRETCH)
    picture.save(destination, format="PNG", compress_level=1)


async def store_upload(upload: UploadFile, destination: Path, *, max_mb: int) -> None:
    """Store the picture as an upright PNG, or answer 400/413 with a message the user can act on."""
    max_bytes = max_mb * 1024 * 1024
    raw = await upload.read(max_bytes + 1)
    await upload.close()  # deletes the server's temporary copy now, not after the video is made
    if len(raw) > max_bytes:
        raise HTTPException(413, f"The picture is too big. It may have at most {max_mb} MB.")
    try:
        await in_thread(_check_and_store, raw, destination)
    except PictureError as exc:
        raise HTTPException(400, str(exc)) from exc
