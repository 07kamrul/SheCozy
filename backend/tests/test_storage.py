"""Image storage: format checks, WebP normalisation, size limits, safe paths."""

import io
from pathlib import Path

import pytest
from PIL import Image

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.storage import MAX_DIMENSION, local_path_for, save_image, save_image_with_meta


@pytest.fixture
def media(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    settings = get_settings()
    monkeypatch.setattr(settings, "media_root", str(tmp_path))
    monkeypatch.setattr(settings, "media_url", "/media/")
    return tmp_path


def _image_bytes(fmt: str, size: tuple[int, int] = (20, 10), mode: str = "RGB") -> bytes:
    buf = io.BytesIO()
    Image.new(mode, size, "red").save(buf, fmt)
    return buf.getvalue()


def _files(root: Path) -> list[Path]:
    return list(root.iterdir())


def _stored(media: Path, url: str) -> Image.Image:
    return Image.open(media / url.removeprefix("/media/"))


@pytest.mark.parametrize("fmt", ["PNG", "JPEG", "WEBP"])
async def test_save_image_converts_allowed_formats_to_webp(media: Path, fmt: str) -> None:
    url = await save_image(_image_bytes(fmt), "products")
    assert url.startswith("/media/products/") and url.endswith(".webp")
    img = _stored(media, url)
    assert img.format == "WEBP" and img.size == (20, 10)


async def test_save_image_flattens_transparency_to_rgb(media: Path) -> None:
    url = await save_image(_image_bytes("PNG", mode="RGBA"), "products")
    assert _stored(media, url).mode == "RGB"


async def test_save_image_downscales_large_images_keeping_aspect(media: Path) -> None:
    url = await save_image(_image_bytes("PNG", size=(MAX_DIMENSION * 2, MAX_DIMENSION)), "banners")
    assert _stored(media, url).size == (MAX_DIMENSION, MAX_DIMENSION // 2)


async def test_save_image_gives_each_upload_a_unique_name(media: Path) -> None:
    raw = _image_bytes("PNG")
    assert await save_image(raw, "products") != await save_image(raw, "products")


async def test_save_image_sanitises_folder_name(media: Path) -> None:
    url = await save_image(_image_bytes("PNG"), "../../etc/pass wd")
    assert url.startswith("/media/etcpasswd/")
    assert (media / "etcpasswd").is_dir()


async def test_save_image_uses_misc_when_folder_has_no_safe_chars(media: Path) -> None:
    assert (await save_image(_image_bytes("PNG"), "../..")).startswith("/media/misc/")


async def test_save_image_rejects_disallowed_format(media: Path) -> None:
    with pytest.raises(AppError) as exc:
        await save_image(_image_bytes("GIF"), "products")
    assert exc.value.code == "INVALID_IMAGE"
    assert _files(media) == []


async def test_save_image_rejects_non_image_bytes(media: Path) -> None:
    with pytest.raises(AppError) as exc:
        await save_image(b"definitely not an image", "products")
    assert exc.value.code == "INVALID_IMAGE"


async def test_save_image_rejects_oversized_upload_before_decoding(
    media: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "max_upload_mb", 1)
    with pytest.raises(AppError) as exc:
        await save_image(b"x" * (1024 * 1024 + 1), "products")
    assert exc.value.code == "IMAGE_TOO_LARGE"
    assert "1 MB" in exc.value.message


async def test_save_image_with_meta_records_dimensions_size_and_hash(media: Path) -> None:
    saved = await save_image_with_meta(_image_bytes("PNG", size=(40, 20)), "products")
    assert saved.url.startswith("/media/products/") and saved.url.endswith(".webp")
    assert saved.relative_path.startswith("products/")
    assert saved.folder == "products"
    assert saved.content_type == "image/webp"
    assert (saved.width, saved.height) == (40, 20)
    assert saved.size_bytes > 0
    assert len(saved.sha256) == 64


def test_local_path_for_maps_media_url_to_file(media: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    assert local_path_for("/media/products/a.webp") == (media / "products" / "a.webp").resolve()
    monkeypatch.setattr(get_settings(), "media_url", "http://localhost:8000/media")
    assert local_path_for("/media/scraped/products/b.webp") == (
        media / "scraped" / "products" / "b.webp"
    ).resolve()
    assert local_path_for("http://localhost:8000/media/products/a.webp") == (
        media / "products" / "a.webp"
    ).resolve()


@pytest.mark.parametrize("url", ["https://cdn.example.com/products/a.webp", "/static/a.webp"])
def test_local_path_for_returns_none_for_non_media_urls(media: Path, url: str) -> None:
    assert local_path_for(url) is None


@pytest.mark.parametrize("url", ["/media/../secret.txt", "/media/products/../../secret.txt", "/media/"])
def test_local_path_for_blocks_paths_outside_media_root(media: Path, url: str) -> None:
    assert local_path_for(url) is None
