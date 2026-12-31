"""Reads a picture from outside (an upload or a provider) without trusting it."""

from __future__ import annotations

import io
import logging

from PIL import Image, ImageOps, ImageStat

logger = logging.getLogger("videomaker.pictures")

FORMATS = ("JPEG", "PNG", "WEBP")
MAX_PIXELS = 25_000_000
MAX_SIDE = 2048

# Behind a cut-out garment: the backdrop that differs most from it, so its outline can still be found.
LIGHT_BACKDROP = (238, 240, 244)
DARK_BACKDROP = (58, 60, 68)
BRIGHT_GARMENT = 150

TOO_BIG = f"The picture is too big. It may have at most {MAX_PIXELS // 1_000_000} megapixels."
DAMAGED = "The picture is damaged. Please use another file."


class PictureError(ValueError):
    """The picture cannot be used. The message may be shown to the user."""


def read_picture(raw: bytes, *, min_side: int = 1, max_stretch: float = float("inf")) -> Image.Image:
    """Return an upright RGB picture with at most MAX_SIDE pixels per side.

    Format, size and shape are checked from the first bytes, before any memory is used for the picture.
    """
    width, height = _measure(raw)
    short, long = sorted((width, height))
    if width * height > MAX_PIXELS:
        raise PictureError(TOO_BIG)
    if short < min_side:
        raise PictureError(f"The picture is too small. Each side needs at least {min_side} pixels.")
    if long > short * max_stretch:
        raise PictureError(
            f"The picture is too narrow. The long side may be at most {max_stretch:g} times the short side."
        )
    try:
        return _decode(raw)
    except Exception as exc:  # whatever goes wrong with bytes from outside, the picture cannot be used
        logger.info("A picture could not be decoded: %s", type(exc).__name__)
        raise PictureError(DAMAGED) from exc


def _measure(raw: bytes) -> tuple[int, int]:
    if not raw:
        raise PictureError("The picture file is empty.")
    if raw.startswith(b"RIFF") and raw[8:12] == b"WEBP":
        return _measure_webp(raw)
    if not raw.startswith((b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n")):
        raise PictureError("Please use a JPEG, PNG or WebP picture.")
    try:
        with Image.open(io.BytesIO(raw), formats=FORMATS) as image:
            return image.size
    except Image.DecompressionBombError as exc:
        raise PictureError(TOO_BIG) from exc
    except Exception as exc:  # see read_picture
        raise PictureError(DAMAGED) from exc


def _measure_webp(raw: bytes) -> tuple[int, int]:
    """Pillow reserves memory for the whole picture when it opens a WebP, so its size is read here first."""
    kind, header = raw[12:16], raw[20:30]
    if len(header) == 10 and kind == b"VP8X":
        return 1 + int.from_bytes(header[4:7], "little"), 1 + int.from_bytes(header[7:10], "little")
    if len(header) == 10 and kind == b"VP8L":
        sides = int.from_bytes(header[1:5], "little")
        return 1 + (sides & 0x3FFF), 1 + (sides >> 14 & 0x3FFF)
    if len(header) == 10 and kind == b"VP8 ":
        width, height = int.from_bytes(header[6:8], "little"), int.from_bytes(header[8:10], "little")
        return width & 0x3FFF, height & 0x3FFF
    raise PictureError(DAMAGED)


def _decode(raw: bytes) -> Image.Image:
    with Image.open(io.BytesIO(raw), formats=FORMATS) as image:
        image.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
        upright = ImageOps.exif_transpose(image)
    return _on_backdrop(upright) if upright.has_transparency_data else upright.convert("RGB")


def _on_backdrop(image: Image.Image) -> Image.Image:
    cut_out = image.convert("RGBA")
    garment = cut_out.getchannel("A")
    brightness = ImageStat.Stat(cut_out.convert("L"), garment).mean[0]
    canvas = Image.new("RGB", cut_out.size, DARK_BACKDROP if brightness > BRIGHT_GARMENT else LIGHT_BACKDROP)
    canvas.paste(cut_out.convert("RGB"), mask=garment)
    return canvas
