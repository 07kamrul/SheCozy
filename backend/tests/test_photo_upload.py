"""Uploaded photos and logos must look the way they did on the admin's phone or computer."""

import io
from pathlib import Path

import pytest
from PIL import Image

from app.core.config import get_settings
from app.core.storage import local_path_for, save_image_with_meta

EXIF_ORIENTATION = 0x0112
ROTATED_90 = 6  # how phones mark a photo that was taken upright
RED, BLUE = (220, 20, 20), (20, 20, 220)


@pytest.fixture(autouse=True)
def _media_root(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "media_root", str(tmp_path))


def _stored(url: str) -> Image.Image:
    path = local_path_for(url)
    assert path is not None
    return Image.open(path)


async def test_an_upright_phone_photo_stays_upright() -> None:
    # Arrange: stored sideways with a rotation flag, red half on the left
    photo = Image.new("RGB", (80, 40), BLUE)
    photo.paste(RED, (0, 0, 40, 40))
    exif = Image.Exif()
    exif[EXIF_ORIENTATION] = ROTATED_90
    raw = io.BytesIO()
    photo.save(raw, "JPEG", exif=exif, quality=95)

    # Act
    saved = await save_image_with_meta(raw.getvalue(), "products")

    # Assert: turned clockwise, so the red half is on top
    image = _stored(saved.url).convert("RGB")
    assert (saved.width, saved.height) == image.size == (40, 80)
    top, bottom = image.getpixel((20, 10)), image.getpixel((20, 70))
    assert top[0] > 150 > top[2]
    assert bottom[2] > 150 > bottom[0]
    assert EXIF_ORIENTATION not in _stored(saved.url).getexif()


@pytest.mark.parametrize("mode", ["RGBA", "LA", "P"])
async def test_a_transparent_logo_keeps_its_transparency(mode: str) -> None:
    logo = Image.new("RGBA", (60, 30), (0, 0, 0, 0))
    logo.paste((168, 64, 90, 255), (20, 10, 40, 20))
    raw = io.BytesIO()
    logo.convert(mode).save(raw, "PNG", **({"transparency": 0} if mode == "P" else {}))

    saved = await save_image_with_meta(raw.getvalue(), "brand")

    image = _stored(saved.url)
    assert image.mode == "RGBA"
    assert image.getpixel((1, 1))[3] == 0


async def test_a_cut_out_product_photo_gets_a_white_background() -> None:
    photo = Image.new("RGBA", (30, 30), (0, 0, 0, 0))
    raw = io.BytesIO()
    photo.save(raw, "PNG")

    saved = await save_image_with_meta(raw.getvalue(), "products")

    image = _stored(saved.url)
    assert image.mode == "RGB"
    assert min(image.getpixel((15, 15))) > 250


async def test_a_photo_without_transparency_is_stored_without_it() -> None:
    raw = io.BytesIO()
    Image.new("RGB", (30, 30), RED).save(raw, "PNG")

    saved = await save_image_with_meta(raw.getvalue(), "brand")

    assert _stored(saved.url).mode == "RGB"
