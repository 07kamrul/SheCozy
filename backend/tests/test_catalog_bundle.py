"""Tests for scripts.catalog_bundle: scrape verification, bundle build and safe extraction."""

from __future__ import annotations

import io
import json
import tarfile
from pathlib import Path

import pytest

from scripts.catalog_bundle import (
    BundleError,
    build_bundle,
    collect_media_refs,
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
