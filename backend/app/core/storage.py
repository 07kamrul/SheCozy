"""Image storage: validates, normalizes to WebP and stores under UPLOAD_DIR (S3 mount/CDN in prod)."""

import hashlib
import io
import uuid
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import unquote

from anyio import to_thread
from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import get_settings
from app.core.errors import AppError

MAX_DIMENSION = 1600
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
RELATIVE_MEDIA_PREFIX = "/media/"
# The shop's logo and icon sit on coloured backgrounds. Everything else gets a white one.
TRANSPARENT_FOLDERS = frozenset({"brand"})


@dataclass(frozen=True)
class SavedMedia:
    url: str
    relative_path: str
    folder: str
    content_type: str
    size_bytes: int
    width: int
    height: int
    sha256: str


def _with_background(img: Image.Image, keep_transparency: bool) -> Image.Image:
    if not img.has_transparency_data:
        return img.convert("RGB")
    rgba = img.convert("RGBA")
    if keep_transparency:
        return rgba
    white = Image.new("RGBA", rgba.size, "white")
    white.alpha_composite(rgba)
    return white.convert("RGB")


def _to_webp(raw: bytes, keep_transparency: bool) -> tuple[bytes, int, int]:
    try:
        upload = Image.open(io.BytesIO(raw))
        if upload.format not in ALLOWED_FORMATS:
            raise AppError("Only JPEG, PNG or WebP images are allowed", code="INVALID_IMAGE")
        # Phones store photos sideways with a rotation flag, which is lost with the other EXIF data below.
        img = _with_background(ImageOps.exif_transpose(upload), keep_transparency)
    except UnidentifiedImageError as exc:
        raise AppError("The file is not a valid image", code="INVALID_IMAGE") from exc
    img.thumbnail((MAX_DIMENSION, MAX_DIMENSION))
    width, height = img.size
    out = io.BytesIO()
    img.save(out, "WEBP", quality=82, method=4)
    return out.getvalue(), width, height


async def save_image_with_meta(raw: bytes, folder: str) -> SavedMedia:
    """Store an uploaded image under UPLOAD_DIR and return its public URL plus file metadata."""
    settings = get_settings()
    if len(raw) > settings.max_upload_bytes:
        raise AppError(f"Image is too large (max {settings.max_upload_mb} MB)", code="IMAGE_TOO_LARGE")
    safe_folder = "".join(c for c in folder if c.isalnum() or c in "-_") or "misc"
    data, width, height = await to_thread.run_sync(_to_webp, raw, safe_folder in TRANSPARENT_FOLDERS)
    name = f"{uuid.uuid4().hex}.webp"
    target = Path(settings.media_root) / safe_folder
    target.mkdir(parents=True, exist_ok=True)
    await to_thread.run_sync((target / name).write_bytes, data)
    relative_path = f"{safe_folder}/{name}"
    url = f"{settings.media_url.rstrip('/')}/{relative_path}"
    return SavedMedia(
        url=url,
        relative_path=relative_path,
        folder=safe_folder,
        content_type="image/webp",
        size_bytes=len(data),
        width=width,
        height=height,
        sha256=hashlib.sha256(data).hexdigest(),
    )


async def save_image(raw: bytes, folder: str) -> str:
    """Store an uploaded image and return its public URL."""
    return (await save_image_with_meta(raw, folder)).url


def local_path_for(url: str) -> Path | None:
    """Map a local media URL (relative '/media/...' or configured SC_MEDIA_URL) to a file under media_root."""
    settings = get_settings()
    configured_prefix = settings.media_url.rstrip("/") + "/"
    relative: str | None = None
    if url.startswith(configured_prefix):
        relative = url[len(configured_prefix) :]
    elif url.startswith(RELATIVE_MEDIA_PREFIX):
        relative = url[len(RELATIVE_MEDIA_PREFIX) :]
    if not relative:
        return None
    root = Path(settings.media_root).resolve()
    candidate = (root / unquote(relative)).resolve()
    return candidate if candidate != root and candidate.is_relative_to(root) else None
