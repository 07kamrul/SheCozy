"""Image storage: validates, normalizes to WebP and stores under MEDIA_ROOT (S3 mount/CDN in prod)."""

import io
import uuid
from pathlib import Path

from anyio import to_thread
from PIL import Image, UnidentifiedImageError

from app.core.config import get_settings
from app.core.errors import AppError

MAX_UPLOAD_BYTES = 8 * 1024 * 1024
MAX_DIMENSION = 1600
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}


def _to_webp(raw: bytes) -> bytes:
    try:
        img = Image.open(io.BytesIO(raw))
        if img.format not in ALLOWED_FORMATS:
            raise AppError("Only JPEG, PNG or WebP images are allowed", code="INVALID_IMAGE")
        img = img.convert("RGB")  # also strips EXIF metadata
    except UnidentifiedImageError as exc:
        raise AppError("The file is not a valid image", code="INVALID_IMAGE") from exc
    img.thumbnail((MAX_DIMENSION, MAX_DIMENSION))
    out = io.BytesIO()
    img.save(out, "WEBP", quality=82, method=4)
    return out.getvalue()


async def save_image(raw: bytes, folder: str) -> str:
    """Store an uploaded image and return its public URL."""
    if len(raw) > MAX_UPLOAD_BYTES:
        raise AppError("Image is too large (max 8 MB)", code="IMAGE_TOO_LARGE")
    settings = get_settings()
    data = await to_thread.run_sync(_to_webp, raw)
    safe_folder = "".join(c for c in folder if c.isalnum() or c in "-_") or "misc"
    name = f"{uuid.uuid4().hex}.webp"
    target = Path(settings.media_root) / safe_folder
    target.mkdir(parents=True, exist_ok=True)
    await to_thread.run_sync((target / name).write_bytes, data)
    return f"{settings.media_url.rstrip('/')}/{safe_folder}/{name}"


def local_path_for(url: str) -> Path | None:
    """Map a media URL back to its local file (None for remote URLs)."""
    settings = get_settings()
    prefix = settings.media_url.rstrip("/") + "/"
    if not url.startswith(prefix):
        return None
    relative = url[len(prefix):]
    path = (Path(settings.media_root) / relative).resolve()
    root = Path(settings.media_root).resolve()
    return path if root in path.parents else None
