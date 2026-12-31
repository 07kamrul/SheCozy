"""Uploaded pictures: checked from the header first, turned upright, made smaller, never a server error."""

from __future__ import annotations

import asyncio
import io
import random
import zlib
from pathlib import Path

import pytest
from PIL import Image

from app.services import uploads
from model.pictures import MAX_SIDE, PictureError, read_picture
from tests.helpers import client_for, settings_for

GENERATE = "/api/v1/reels/generate"
EXIF_ORIENTATION = 0x0112


def encoded(image: Image.Image, file_format: str = "PNG", **options: object) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, format=file_format, **options)
    return buffer.getvalue()


def photo(size: tuple[int, int] = (300, 400), mode: str = "RGB") -> Image.Image:
    return Image.linear_gradient("L").resize(size).convert(mode)


def png_header(width: int, height: int) -> bytes:
    """A few bytes that promise a huge picture."""
    small = encoded(photo((1, 1)))
    fields = b"IHDR" + width.to_bytes(4, "big") + height.to_bytes(4, "big") + bytes([8, 2, 0, 0, 0])
    return small[:8] + (13).to_bytes(4, "big") + fields + zlib.crc32(fields).to_bytes(4, "big") + small[33:]


def webp_header(width: int, height: int) -> bytes:
    size = (width - 1).to_bytes(3, "little") + (height - 1).to_bytes(3, "little")
    chunk = b"VP8X" + (10).to_bytes(4, "little") + bytes(4) + size
    return b"RIFF" + (4 + len(chunk)).to_bytes(4, "little") + b"WEBP" + chunk


@pytest.mark.parametrize("file_format", ["JPEG", "PNG", "WEBP"])
def test_ordinary_photos_are_read(file_format: str) -> None:
    image = read_picture(encoded(photo(), file_format))

    assert image.mode == "RGB"
    assert image.size == (300, 400)


@pytest.mark.parametrize("lossless", [True, False])
@pytest.mark.parametrize("mode", ["RGB", "RGBA"])
def test_every_kind_of_webp_is_measured_and_read(lossless: bool, mode: str) -> None:
    assert read_picture(encoded(photo(mode=mode), "WEBP", lossless=lossless)).size == (300, 400)


@pytest.mark.parametrize("mode", ["1", "L", "LA", "P", "RGBA", "I;16"])
def test_unusual_colour_modes_are_read(mode: str) -> None:
    image = photo().convert("I").convert("I;16") if mode == "I;16" else photo(mode=mode)

    assert read_picture(encoded(image)).mode == "RGB"


def test_a_print_photo_is_read() -> None:
    assert read_picture(encoded(photo(mode="CMYK"), "JPEG")).mode == "RGB"


@pytest.mark.parametrize("file_format", ["GIF", "BMP", "TIFF"])
def test_other_formats_are_refused(file_format: str) -> None:
    with pytest.raises(PictureError, match="JPEG, PNG or WebP"):
        read_picture(encoded(photo(), file_format))


@pytest.mark.parametrize(
    "raw", [b"", b"hello", b"<svg xmlns='http://www.w3.org/2000/svg'/>", b"RIFF1234WEBPxxxx"]
)
def test_files_that_are_no_picture_are_refused(raw: bytes) -> None:
    with pytest.raises(PictureError):
        read_picture(raw)


@pytest.mark.parametrize("raw", [png_header(13000, 13000), png_header(60000, 500), webp_header(8000, 8000)])
def test_a_small_file_that_promises_a_huge_picture_is_refused_before_it_is_decoded(
    raw: bytes, monkeypatch: pytest.MonkeyPatch
) -> None:
    def decode(*_args: object, **_kwargs: object) -> None:
        pytest.fail("the picture was decoded")

    monkeypatch.setattr("PIL.ImageFile.ImageFile.load", decode)
    if raw.startswith(b"RIFF"):  # Pillow already reserves memory when it opens a WebP
        monkeypatch.setattr("PIL.WebPImagePlugin.WebPImageFile._open", decode)

    with pytest.raises(PictureError, match="25 megapixels"):
        read_picture(raw)


def test_a_phone_photo_is_turned_upright() -> None:
    sideways = photo((400, 300))
    exif = Image.Exif()
    exif[EXIF_ORIENTATION] = 6

    assert read_picture(encoded(sideways, "JPEG", exif=exif)).size == (300, 400)


@pytest.mark.parametrize("file_format", ["JPEG", "PNG", "WEBP"])
def test_a_big_photo_is_made_smaller_in_proportion(file_format: str) -> None:
    image = read_picture(encoded(photo((3000, 4000)), file_format))

    assert image.size == (MAX_SIDE * 3 // 4, MAX_SIDE)


@pytest.mark.parametrize("colour", [(250, 250, 250, 255), (20, 20, 20, 255)])
def test_a_cut_out_garment_stays_visible_on_its_new_background(colour: tuple[int, int, int, int]) -> None:
    cut_out = Image.new("RGBA", (300, 400), (0, 0, 0, 0))
    cut_out.paste(colour, (80, 80, 220, 320))

    image = read_picture(encoded(cut_out))

    background, garment = image.getpixel((5, 5)), image.getpixel((150, 200))
    assert abs(sum(background) - sum(garment)) > 200


def test_damaged_pictures_only_ever_give_a_picture_error() -> None:
    rng = random.Random(7)
    originals = [encoded(photo((240, 320)), file_format) for file_format in ("JPEG", "PNG", "WEBP")]
    for attempt in range(240):
        raw = bytearray(originals[attempt % 3])
        if attempt % 2:
            raw = raw[: rng.randrange(1, len(raw))]
        for _ in range(rng.randrange(1, 12)):
            raw[rng.randrange(min(len(raw), 400))] = rng.randrange(256)
        try:
            read_picture(bytes(raw))
        except PictureError as exc:
            assert str(exc)


@pytest.mark.parametrize(
    ("name", "raw", "words"),
    [
        ("empty", b"", "empty"),
        ("text", b"not a picture", "JPEG, PNG or WebP"),
        ("cut off", encoded(photo())[:-400], "damaged"),
        ("tiny", encoded(photo((120, 400))), "200 pixels"),
        ("very long", encoded(photo((1200, 240))), "4 times"),
        ("huge", png_header(13000, 13000), "25 megapixels"),
    ],
)
def test_a_bad_upload_gets_a_clear_answer_and_leaves_nothing_behind(
    name: str, raw: bytes, words: str, tmp_path: Path
) -> None:
    settings = settings_for(tmp_path)

    response = client_for(settings).post(
        GENERATE,
        files={"garment_image": (f"{name}.png", raw, "image/png")},
        data={"garment_case": "full_dress"},
    )

    assert response.status_code == 400
    assert words in response.json()["detail"]
    assert list(settings.tmp_path.iterdir()) == []


def test_a_picture_just_over_the_limit_is_refused(tmp_path: Path) -> None:
    raw = encoded(photo()) + b"\0" * (1024 * 1024)

    response = client_for(settings_for(tmp_path, vm_max_upload_mb=1)).post(
        GENERATE, files={"garment_image": ("big.png", raw, "image/png")}, data={"garment_case": "full_dress"}
    )

    assert response.status_code == 413


def test_pictures_are_decoded_outside_the_event_loop(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    on_event_loop: list[bool] = []

    def remember(_raw: bytes, **_rules: object) -> Image.Image:
        try:
            asyncio.get_running_loop()
            on_event_loop.append(True)
        except RuntimeError:
            on_event_loop.append(False)
        raise PictureError("stop here")

    monkeypatch.setattr(uploads, "read_picture", remember)
    client = client_for(settings_for(tmp_path))
    client.post(
        GENERATE, files={"garment_image": ("a.png", b"x", "image/png")}, data={"garment_case": "full_dress"}
    )

    assert on_event_loop == [False]
