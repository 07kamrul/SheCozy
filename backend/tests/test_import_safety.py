"""Copied catalog content stays off the shop: not loaded by default in production, and only ever as drafts."""

import io
import json
import os
import re
import shutil
import subprocess
import tarfile
from pathlib import Path

import pytest
from sqlalchemy import func, select

from app.core.audit import record_audit
from app.modules.catalog.models import Brand, Category, Product, ProductVariant
from app.modules.content.models import BlogPost, Faq, Page
from app.modules.inventory.models import InventoryLevel
from app.modules.promotions.models import Banner
from tests.factories import make_staff

BACKEND_DIR = Path(__file__).resolve().parent.parent
LOAD_RAN = "catalog load ran"
API_STARTED = "API started"
COPIED_DESCRIPTION = "Soft lace cups with a wide band for all-day support."


def write_scrape(root: Path) -> Path:
    """A one-product scrape with every kind of content, plus the media files it names."""
    data_dir = root / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    files = {
        "categories": [
            {"slug": "padded-bra", "name_en": "Padded Bra", "image_url": "/media/scraped/categories/c.webp"},
            {"slug": "panty", "name_en": "See More", "image_url": "/media/scraped/categories/p.webp"},
        ],
        "brands": [{"slug": "some-brand", "name": "Some Brand", "logo_url": "/media/scraped/brands/b.webp"}],
        "products": [
            {
                "slug": "bra-a",
                "name_en": "Bra A",
                "price": 500,
                "categories": ["padded-bra"],
                "brand": "Some Brand",
                "sizes": ["34"],
                "colors": ["Black"],
                "best_seller_rank": 1,
                "in_stock": True,
                "images": ["/media/scraped/products/a.webp"],
                "description_html": f"<div><p>{COPIED_DESCRIPTION}</p></div>",
            }
        ],
        "banners": [{"title": "Their ad", "image_url": "/media/scraped/banners/ad.webp"}],
        "blogs": [{"slug": "their-post", "title": "Their post", "content_html": "<p>Their words.</p>"}],
        "pages": [{"slug": "their-policy", "title_en": "Their policy", "content_en": "<p>Their terms.</p>"}],
        "faqs": [{"question_en": "Their question?", "answer_en": "Their answer."}],
    }
    for name, rows in files.items():
        (data_dir / f"{name}.json").write_text(json.dumps(rows), encoding="utf-8")
    for ref in re.findall(r"/media/(scraped/[^\"]+)", json.dumps(files)):
        (root / "media" / ref).parent.mkdir(parents=True, exist_ok=True)
        (root / "media" / ref).write_bytes(b"copied image")
    return data_dir


async def _count(db, model) -> int:
    return (await db.execute(select(func.count()).select_from(model))).scalar_one()


async def test_import_without_publishing_creates_only_hidden_content(db, tmp_path: Path) -> None:
    from scripts.import_scraped import import_scraped_data

    await import_scraped_data(db, data_dir=write_scrape(tmp_path), publish=False)

    product = (await db.execute(select(Product))).scalar_one()
    assert (product.status, product.published_at) == ("draft", None)
    assert (await db.execute(select(Banner.is_active))).scalar_one() is False
    post = (await db.execute(select(BlogPost))).scalar_one()
    assert (post.status, post.published_at) == ("draft", None)
    assert (await db.execute(select(Page.is_active).where(Page.slug == "their-policy"))).scalar_one() is False
    assert await _count(db, Faq) == 0, "FAQs have no unpublished state, so they must be skipped"


async def test_import_without_publishing_invents_no_sales_or_stock(db, tmp_path: Path) -> None:
    from scripts.import_scraped import import_scraped_data

    await import_scraped_data(db, data_dir=write_scrape(tmp_path), publish=False)

    assert (await db.execute(select(Product.sold_count))).scalar_one() == 0
    assert (await db.execute(select(InventoryLevel.on_hand))).scalars().all() == [0]


async def test_import_without_publishing_leaves_copied_pictures_off_visible_rows(db, tmp_path: Path) -> None:
    from scripts.import_scraped import import_scraped_data

    await import_scraped_data(db, data_dir=write_scrape(tmp_path), publish=False)

    categories = {c.slug: c for c in (await db.execute(select(Category))).scalars()}
    assert categories["padded-bra"].is_active and categories["padded-bra"].image_url is None
    assert categories["panty"].name_en == "Panty", "'See More' is link text, not a category name"
    brand = (await db.execute(select(Brand))).scalar_one()
    assert (brand.is_active, brand.logo_url) == (False, None)


async def test_reimport_never_overwrites_a_product_that_is_on_sale(db, tmp_path: Path) -> None:
    from scripts.import_scraped import import_scraped_data

    # Arrange: imported as a draft, then published with the owner's own text and price
    data_dir = write_scrape(tmp_path)
    await import_scraped_data(db, data_dir=data_dir, publish=False)
    product = (await db.execute(select(Product))).scalar_one()
    product.status, product.description_html = "active", "<p>My own words.</p>"
    variant = (await db.execute(select(ProductVariant))).scalar_one()
    variant.price = 999
    await db.flush()

    # Act
    await import_scraped_data(db, data_dir=data_dir, update_existing=True, publish=False)

    # Assert
    await db.refresh(product)
    await db.refresh(variant)
    assert (product.status, product.description_html) == ("active", "<p>My own words.</p>")
    assert variant.price == 999


async def test_reimport_with_update_does_not_publish_a_draft(db, tmp_path: Path) -> None:
    from scripts.import_scraped import import_scraped_data

    data_dir = write_scrape(tmp_path)
    await import_scraped_data(db, data_dir=data_dir, publish=False)
    await import_scraped_data(db, data_dir=data_dir, update_existing=True, publish=False)

    assert (await db.execute(select(Product.status))).scalar_one() == "draft"


async def test_command_line_import_leaves_products_unpublished(db, tmp_path: Path) -> None:
    """The start-up load, `catalog_bundle import` and the admin "sync" button all end in this function."""
    from scripts.catalog_bundle import _import

    data_dir = write_scrape(tmp_path)

    await _import(data_dir, False, False, False, media_root=tmp_path / "media")

    assert (await db.execute(select(Product.status))).scalar_one() == "draft"


def _run_entrypoint(tmp_path: Path, **env: str) -> list[str]:
    """Run the real entrypoint.sh with stand-ins for catalog_sync.sh and uvicorn."""
    shutil.copy(BACKEND_DIR / "entrypoint.sh", tmp_path / "entrypoint.sh")
    for folder in ("scripts", "bin"):
        (tmp_path / folder).mkdir()
    (tmp_path / "scripts" / "catalog_sync.sh").write_text(f'echo "{LOAD_RAN}"\n')
    uvicorn = tmp_path / "bin" / "uvicorn"
    uvicorn.write_text(f'#!/bin/sh\necho "{API_STARTED}"\n')
    uvicorn.chmod(0o755)
    result = subprocess.run(
        ["sh", str(tmp_path / "entrypoint.sh")],
        env={
            "PATH": f"{tmp_path / 'bin'}{os.pathsep}{os.environ['PATH']}",
            "TMPDIR": str(tmp_path),
            "SC_SKIP_MIGRATIONS": "true",
            "JWT_SECRET": "x" * 32,
            "SC_COURIER_WEBHOOK_SECRET": "x",
            **env,
        },
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    return result.stdout.splitlines()


def test_production_does_not_load_the_copied_catalog_by_default(tmp_path: Path) -> None:
    lines = _run_entrypoint(tmp_path, SC_ENV="production")

    assert LOAD_RAN not in lines
    assert lines[-1] == API_STARTED


def test_production_loads_the_copied_catalog_only_when_asked(tmp_path: Path) -> None:
    lines = _run_entrypoint(tmp_path, SC_ENV="production", SC_CATALOG_SYNC_ON_START="true")

    assert lines[-2:] == [LOAD_RAN, API_STARTED]


def test_deploy_config_keeps_the_startup_load_off() -> None:
    config = (BACKEND_DIR.parent / "infra" / "docker-compose.yml").read_text(encoding="utf-8")

    assert "SC_CATALOG_SYNC_ON_START: ${SC_CATALOG_SYNC_ON_START:-false}" in config


async def test_broken_catalog_bundle_is_refused_with_a_reason(client, db) -> None:
    from tests.factories import headers_for, make_staff

    headers = headers_for(await make_staff(db, super_admin=True))
    empty = io.BytesIO()
    with tarfile.open(fileobj=empty, mode="w:gz"):
        pass

    res = await client.post(
        "/api/v1/admin/catalog-sync/upload-bundle",
        headers=headers,
        files={"file": ("catalog.tar.gz", empty.getvalue(), "application/gzip")},
    )

    assert (res.status_code, res.json()["error"]["code"]) == (400, "INVALID_BUNDLE")


async def test_uploaded_catalog_bundle_stays_unpublished(client, db, tmp_path: Path) -> None:
    from scripts.catalog_bundle import build_bundle
    from tests.factories import headers_for, make_staff

    headers = headers_for(await make_staff(db, super_admin=True))
    bundle = tmp_path / "catalog.tar.gz"
    build_bundle(write_scrape(tmp_path), tmp_path / "media", bundle)

    res = await client.post(
        "/api/v1/admin/catalog-sync/upload-bundle",
        headers=headers,
        files={"file": ("catalog.tar.gz", bundle.read_bytes(), "application/gzip")},
    )

    assert res.status_code == 200, res.text
    assert (await db.execute(select(Product.status))).scalars().all() == ["draft"]


@pytest.mark.parametrize("edited", ["product", "variant"])
async def test_reimport_never_overwrites_a_draft_that_staff_have_edited(
    db, tmp_path: Path, edited: str
) -> None:
    from scripts.import_scraped import import_scraped_data

    # Arrange: a draft the owner is still rewriting
    data_dir = write_scrape(tmp_path)
    await import_scraped_data(db, data_dir=data_dir, publish=False)
    product = (await db.execute(select(Product))).scalar_one()
    variant = (await db.execute(select(ProductVariant))).scalar_one()
    staff = await make_staff(db)
    product.name_en, variant.price = "My own name", 999
    record_audit(db, staff.id, "update", edited, {"product": product, "variant": variant}[edited].id)
    await db.flush()

    # Act
    await import_scraped_data(db, data_dir=data_dir, update_existing=True, publish=False)

    # Assert
    await db.refresh(product)
    await db.refresh(variant)
    assert (product.name_en, variant.price) == ("My own name", 999)
