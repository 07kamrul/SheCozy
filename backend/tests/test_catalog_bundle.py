"""Tests for scripts.catalog_bundle: scrape verification, bundle build and safe extraction."""

from __future__ import annotations

import io
import json
import sys
import tarfile
from pathlib import Path

import pytest

from scripts.catalog_bundle import (
    BundleError,
    build_bundle,
    collect_media_refs,
    copy_media,
    extract_bundle,
    verify_scrape,
)


def _write_scrape(root: Path, products: list[dict], banners: list[dict] | None = None) -> tuple[Path, Path]:
    data_dir = root / "data" / "scraped"
    media_root = root / "media"
    data_dir.mkdir(parents=True)
    (media_root / "scraped" / "products").mkdir(parents=True)
    (data_dir / "products.json").write_text(json.dumps(products), encoding="utf-8")
    (data_dir / "banners.json").write_text(json.dumps(banners or []), encoding="utf-8")
    return data_dir, media_root


def _product(slug: str, images: list[str], price: float | None = 500.0) -> dict:
    return {"slug": slug, "name_en": slug, "price": price, "images": images}


def test_collect_media_refs_walks_nested_json(tmp_path):
    # Arrange
    data_dir, _ = _write_scrape(
        tmp_path,
        [_product("a", ["/media/scraped/products/a.jpg", "https://cdn.example/x.jpg"])],
        banners=[{"image_url": "/media/scraped/banners/b.jpg"}],
    )

    # Act
    refs = collect_media_refs(data_dir)

    # Assert
    assert refs == {"/media/scraped/products/a.jpg", "/media/scraped/banners/b.jpg"}


def test_verify_scrape_passes_when_all_files_present(tmp_path):
    data_dir, media_root = _write_scrape(tmp_path, [_product("a", ["/media/scraped/products/a.jpg"])])
    (media_root / "scraped" / "products" / "a.jpg").write_bytes(b"img")

    report = verify_scrape(data_dir, media_root)

    assert report.is_ok
    assert report.product_count == 1
    assert report.media_ref_count == 1


def test_verify_scrape_reports_missing_files_and_bad_products(tmp_path):
    data_dir, media_root = _write_scrape(
        tmp_path,
        [
            _product("a", ["/media/scraped/products/missing.jpg"]),
            _product("no-images", []),
            _product("no-price", ["https://cdn.example/x.jpg"], price=None),
        ],
    )

    report = verify_scrape(data_dir, media_root)

    assert not report.is_ok
    assert report.missing_files == ("/media/scraped/products/missing.jpg",)
    assert report.products_without_images == ("no-images",)
    assert report.products_without_price == ("no-price",)
    assert report.remote_image_count == 1


def test_build_and_extract_bundle_roundtrip(tmp_path):
    data_dir, media_root = _write_scrape(tmp_path / "src", [_product("a", ["/media/scraped/products/a.jpg"])])
    (media_root / "scraped" / "products" / "a.jpg").write_bytes(b"img")
    bundle = tmp_path / "bundle.tar.gz"

    build_bundle(data_dir, media_root, bundle)
    dest_data = tmp_path / "dst" / "data"
    dest_media = tmp_path / "dst" / "media"
    extract_bundle(bundle, dest_data, dest_media)

    assert json.loads((dest_data / "products.json").read_text())[0]["slug"] == "a"
    assert (dest_media / "scraped" / "products" / "a.jpg").read_bytes() == b"img"


def test_build_bundle_refuses_incomplete_scrape(tmp_path):
    data_dir, media_root = _write_scrape(tmp_path, [_product("a", ["/media/scraped/products/missing.jpg"])])

    with pytest.raises(BundleError, match="missing"):
        build_bundle(data_dir, media_root, tmp_path / "bundle.tar.gz")


@pytest.mark.parametrize(
    "bad_name", ["../evil.txt", "/etc/passwd", "media/scraped/../../evil", "other/x.json"]
)
def test_extract_bundle_rejects_unsafe_members(tmp_path, bad_name):
    bundle = tmp_path / "bad.tar.gz"
    with tarfile.open(bundle, "w:gz") as tar:
        info = tarfile.TarInfo(bad_name)
        info.size = 1
        tar.addfile(info, io.BytesIO(b"x"))

    with pytest.raises(BundleError, match="unsafe"):
        extract_bundle(bundle, tmp_path / "data", tmp_path / "media")

    assert not (tmp_path / "evil.txt").exists()


def test_extract_bundle_rejects_symlinks(tmp_path):
    bundle = tmp_path / "link.tar.gz"
    with tarfile.open(bundle, "w:gz") as tar:
        info = tarfile.TarInfo("media/scraped/link")
        info.type = tarfile.SYMTYPE
        info.linkname = "/etc/passwd"
        tar.addfile(info)

    with pytest.raises(BundleError, match="unsafe"):
        extract_bundle(bundle, tmp_path / "data", tmp_path / "media")


def _run_cli(monkeypatch, argv: list[str]) -> tuple[int, list[tuple]]:
    import scripts.catalog_bundle as cb

    calls: list[tuple] = []

    async def fake_import(
        data_dir: Path,
        replace_demo: bool,
        dry_run: bool,
        update_existing: bool,
        media_root: Path | None = None,
    ) -> dict:
        calls.append((data_dir, replace_demo, dry_run, update_existing))
        return {}

    monkeypatch.setattr(cb, "_import", fake_import)
    monkeypatch.setattr(sys, "argv", ["catalog_bundle", *argv])
    with pytest.raises(SystemExit) as exit_info:
        cb.main()
    return exit_info.value.code, calls


def test_import_command_imports_in_place_without_updating_existing(tmp_path, monkeypatch):
    data_dir, media_root = _write_scrape(tmp_path, [_product("a", ["/media/scraped/products/a.jpg"])])
    (media_root / "scraped" / "products" / "a.jpg").write_bytes(b"img")

    code, calls = _run_cli(
        monkeypatch, ["--data-dir", str(data_dir), "--media-root", str(media_root), "import"]
    )

    assert code == 0
    assert calls == [(data_dir, False, False, False)]


def test_import_command_passes_update_existing_and_dry_run(tmp_path, monkeypatch):
    data_dir, media_root = _write_scrape(tmp_path, [_product("a", ["/media/scraped/products/a.jpg"])])
    (media_root / "scraped" / "products" / "a.jpg").write_bytes(b"img")
    argv = [
        "--data-dir",
        str(data_dir),
        "--media-root",
        str(media_root),
        "import",
        "--update-existing",
        "--dry-run",
    ]

    code, calls = _run_cli(monkeypatch, argv)

    assert code == 0
    assert calls == [(data_dir, False, True, True)]


def test_import_command_refuses_when_media_missing(tmp_path, monkeypatch):
    data_dir, media_root = _write_scrape(tmp_path, [_product("a", ["/media/scraped/products/missing.jpg"])])

    code, calls = _run_cli(
        monkeypatch, ["--data-dir", str(data_dir), "--media-root", str(media_root), "import"]
    )

    assert code == 2
    assert calls == []


DATASTORED_DIR = Path(__file__).resolve().parent.parent / "datastored"


def _write_datastored(root: Path, image: bytes = b"img") -> Path:
    source = root / "datastored"
    (source / "data").mkdir(parents=True)
    (source / "media" / "scraped" / "products").mkdir(parents=True)
    products = [_product("a", ["/media/scraped/products/a.jpg"])]
    (source / "data" / "products.json").write_text(json.dumps(products), encoding="utf-8")
    (source / "media" / "scraped" / "products" / "a.jpg").write_bytes(image)
    return source


def test_copy_media_copies_new_and_changed_files_and_keeps_admin_uploads(tmp_path):
    # Arrange: one unchanged file, one with same-length but different content, and an admin upload
    source = _write_datastored(tmp_path, image=b"new")
    products = source / "media" / "scraped" / "products"
    (products / "same.jpg").write_bytes(b"same")
    media_root = tmp_path / "server-media"
    (media_root / "scraped" / "products").mkdir(parents=True)
    (media_root / "scraped" / "products" / "a.jpg").write_bytes(b"old")
    (media_root / "scraped" / "products" / "same.jpg").write_bytes(b"same")
    (media_root / "products").mkdir()
    (media_root / "products" / "upload.webp").write_bytes(b"admin")

    # Act
    first = copy_media(source / "media", media_root)
    second = copy_media(source / "media", media_root)

    # Assert
    assert (first, second) == (1, 0)
    assert (media_root / "scraped" / "products" / "a.jpg").read_bytes() == b"new"
    assert (media_root / "products" / "upload.webp").read_bytes() == b"admin"
    assert not list(media_root.rglob("*.part"))


def test_install_dir_copies_media_then_imports_add_only(tmp_path, monkeypatch):
    source = _write_datastored(tmp_path)
    media_root = tmp_path / "server-media"

    code, calls = _run_cli(monkeypatch, ["--media-root", str(media_root), "install-dir", str(source)])

    assert code == 0
    assert calls == [(source / "data", False, False, False)]
    assert (media_root / "scraped" / "products" / "a.jpg").read_bytes() == b"img"


def test_install_dir_refuses_missing_folder(tmp_path, monkeypatch):
    code, calls = _run_cli(
        monkeypatch, ["--media-root", str(tmp_path / "m"), "install-dir", str(tmp_path / "nope")]
    )

    assert code == 2
    assert calls == []


def test_committed_datastored_is_complete():
    """Blocks a deploy whose data names an image that was not committed."""
    report = verify_scrape(DATASTORED_DIR / "data", DATASTORED_DIR / "media")

    assert report.is_ok, report
    assert report.remote_image_count == 0
    assert report.product_count > 0
