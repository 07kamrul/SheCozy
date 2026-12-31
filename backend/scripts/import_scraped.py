"""Idempotent importer: backend/data/scraped/*.json -> SheCozy PostgreSQL database.

Usage:
    cd backend
    python -m scripts.import_scraped [--replace-demo] [--data-dir path/to/scraped]
"""

from __future__ import annotations

import argparse
import asyncio
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import Base, SessionFactory, ensure_extensions
from app.models_registry import *  # noqa: F401,F403
from app.modules.catalog.caching import invalidate_catalog_cache
from app.modules.catalog.choices import ensure_attributes
from app.modules.catalog.copied_content import remember_copied_texts
from app.modules.catalog.models import Attribute, Product, SizeChart
from app.modules.content.caching import invalidate_content_cache
from app.modules.inventory.models import Warehouse
from app.seed import DEMO_PRODUCTS, UNIFIED_SIZE_CHART_TABS, seed_base_data, seed_home_sections
from scripts.import_catalog import import_brands, import_categories
from scripts.import_content import import_content
from scripts.import_products import Shelves, import_products
from scripts.import_run import ImportRun, load_json, load_known_items, remember_items, slugify

__all__ = [
    "BACKEND_DIR",
    "DEFAULT_DATA_DIR",
    "import_scraped_data",
    "invalidate_storefront_caches",
    "load_json",
    "main",
    "scraped_texts",
    "slugify",
]

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = BACKEND_DIR / "data" / "scraped"


async def invalidate_storefront_caches() -> None:
    """Clear public response caches so newly imported data is visible at once.

    Run as a script, this reaches the API process only through Redis; without Redis the API shows new
    data as its cached entries expire. Neither call raises.
    """
    await invalidate_catalog_cache()
    await invalidate_content_cache()


async def _ensure_prerequisites(db: AsyncSession) -> tuple[Warehouse, SizeChart, dict[str, Attribute]]:
    wh = (await db.execute(select(Warehouse).where(Warehouse.code == "MAIN"))).scalar_one_or_none()
    if wh is None:
        wh = Warehouse(name="Main Warehouse", code="MAIN", is_default=True)
        db.add(wh)

    chart = (await db.execute(select(SizeChart).limit(1))).scalar_one_or_none()
    if chart is None:
        chart = SizeChart(name="Size Guide / সাইজ চার্ট (Inch)", content={"tabs": UNIFIED_SIZE_CHART_TABS})
        db.add(chart)

    attrs = await ensure_attributes(db)
    await db.flush()
    return wh, chart, attrs


async def _archive_demo_products(db: AsyncSession) -> None:
    demo_slugs = [d["slug"] for d in DEMO_PRODUCTS]
    await db.execute(
        update(Product)
        .where(Product.slug.in_(demo_slugs))
        .values(status="archived", deleted_at=datetime.now(UTC))
    )
    await db.flush()


def scraped_texts(data_dir: Path) -> list[str | None]:
    """Every description, article and page in a scrape, cut to the length the database stores."""
    products = load_json(data_dir / "products.json")
    blogs = load_json(data_dir / "blogs.json")
    return [
        *(p.get("description_html") for p in products),
        *((p.get("short_description") or "")[:500] for p in products),
        *((p.get("seo_description") or "")[:320] for p in products),
        *(b.get("content_html") for b in blogs),
        *((b.get("excerpt") or "")[:500] for b in blogs),
        *(page.get("content_en") for page in load_json(data_dir / "pages.json")),
        *(faq.get("answer_en") for faq in load_json(data_dir / "faqs.json")),
    ]


async def import_scraped_data(
    db: AsyncSession,
    data_dir: Path = DEFAULT_DATA_DIR,
    replace_demo: bool = False,
    update_existing: bool = True,
    publish: bool = False,
) -> dict[str, int]:
    """Import scraped JSON. With update_existing=False, rows that already exist (products and their
    variants/images, blog posts, pages, FAQs) are left untouched so admin edits survive re-imports, and
    items loaded by an earlier run are never re-added, even if an admin has since deleted or renamed them.

    Unless publish=True, which no command and no admin button uses, nothing from the scrape becomes visible:
    products, posts, pages and banners arrive unpublished, and FAQs are skipped because they cannot be
    unpublished. Sales and stock are zero instead of invented, and anything on sale is left as it is."""
    run = ImportRun(
        db=db,
        data_dir=data_dir,
        publish=publish,
        update_existing=update_existing,
        known=frozenset() if update_existing else await load_known_items(db),
        started_at=datetime.now(UTC),
    )
    await seed_base_data(db)
    warehouse, size_chart, attributes = await _ensure_prerequisites(db)
    if replace_demo:
        await _archive_demo_products(db)

    categories, category_items = await import_categories(run, size_chart)
    brands, brand_items = await import_brands(run)
    shelves = Shelves(categories, brands, attributes, size_chart, warehouse)
    product_counts, product_items = await import_products(run, shelves)
    content_counts, content_items = await import_content(run)

    await remember_items(db, category_items | brand_items | product_items | content_items)
    await remember_copied_texts(db, scraped_texts(data_dir))
    if publish:
        await seed_home_sections(db)
    await db.flush()
    return {"categories": len(categories), "brands": len(brands), **product_counts, **content_counts}


async def _run(data_dir: Path, replace_demo: bool) -> None:
    async with SessionFactory() as db:
        conn = await db.connection()
        await ensure_extensions(conn)
        await conn.run_sync(Base.metadata.create_all)
        summary = await import_scraped_data(
            db, data_dir=data_dir, replace_demo=replace_demo, publish=False
        )
        await db.commit()
    await invalidate_storefront_caches()
    print("Import complete:", summary)


def main() -> None:
    parser = argparse.ArgumentParser(description="Import scraped brashopbd.com data into SheCozy DB.")
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    parser.add_argument(
        "--replace-demo", action="store_true", help="Remove seed.py demo products before import."
    )
    args = parser.parse_args()
    asyncio.run(_run(args.data_dir, args.replace_demo))


if __name__ == "__main__":
    main()
