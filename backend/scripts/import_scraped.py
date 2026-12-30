"""Idempotent importer: backend/data/scraped/*.json -> SheCozy PostgreSQL database.

Usage:
    cd backend
    python -m scripts.import_scraped [--replace-demo] [--data-dir path/to/scraped]
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import re
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.db import Base, SessionFactory, ensure_extensions
from app.models_registry import *  # noqa: F401,F403
from app.modules.catalog.caching import invalidate_catalog_cache
from app.modules.catalog.copied_content import remember_copied_texts
from app.modules.catalog.models import (
    Attribute,
    AttributeValue,
    Brand,
    Category,
    Product,
    ProductImage,
    ProductVariant,
    SizeChart,
)
from app.modules.content.caching import invalidate_content_cache
from app.modules.content.models import BlogCategory, BlogPost, Faq, ImportedItem, Page
from app.modules.inventory.models import InventoryLevel, Warehouse
from app.modules.promotions.models import Banner
from app.seed import DEMO_PRODUCTS, UNIFIED_SIZE_CHART_TABS, seed_base_data, seed_home_sections

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = BACKEND_DIR / "data" / "scraped"

COLOR_HEX_MAP: dict[str, str] = {
    "black": "#111111",
    "white": "#FFFFFF",
    "nude": "#E8C3A9",
    "skin": "#E8C3A9",
    "beige": "#F5F5DC",
    "pink": "#F48FB1",
    "red": "#D32F2F",
    "maroon": "#800000",
    "purple": "#7B1FA2",
    "blue": "#1976D2",
    "sky blue": "#64B5F6",
    "navy": "#1A237E",
    "green": "#388E3C",
    "grey": "#9E9E9E",
    "gray": "#9E9E9E",
    "brown": "#6D4C41",
    "yellow": "#FBC02D",
    "orange": "#F57C00",
    "peach": "#FFAB91",
    "cream": "#FFFDD0",
    "ash": "#B0BEC5",
    "wine": "#722F37",
    "coffee": "#6F4E37",
}


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s or hashlib.sha1(text.encode("utf-8")).hexdigest()[:8]


def _load_json(path: Path) -> list[Any]:
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


def _dedupe_ci(values: list[str]) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for val in values:
        clean = val.strip()[:60]
        if not clean:
            continue
        low = clean.lower()
        if low not in seen:
            seen.add(low)
            out.append(clean)
    return out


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

    attrs: dict[str, Attribute] = {}
    for code, name_en, display in (("size", "Size", "button"), ("color", "Color", "swatch")):
        attr = (await db.execute(select(Attribute).where(Attribute.code == code))).scalar_one_or_none()
        if attr is None:
            attr = Attribute(code=code, name_en=name_en, display=display)
            db.add(attr)
        attrs[code] = attr

    await db.flush()
    return wh, chart, attrs


async def _get_or_create_attr_value(
    db: AsyncSession,
    attr: Attribute,
    value: str,
    cache_map: dict[tuple[int, str], AttributeValue],
) -> AttributeValue:
    clean_val = value.strip()[:60] or "Standard"
    key = (attr.id, clean_val.lower())
    if key in cache_map:
        return cache_map[key]

    existing = (
        await db.execute(
            select(AttributeValue).where(
                AttributeValue.attribute_id == attr.id,
                func.lower(AttributeValue.value) == clean_val.lower(),
            )
        )
    ).scalar_one_or_none()
    if existing is None:
        color_hex = COLOR_HEX_MAP.get(clean_val.lower()) if attr.code == "color" else None
        existing = AttributeValue(
            attribute_id=attr.id,
            value=clean_val,
            label_en=clean_val,
            color_hex=color_hex,
        )
        db.add(existing)
        await db.flush()
    cache_map[key] = existing
    return existing


ItemKey = tuple[str, str]  # (kind, slug / image URL / question)


async def _load_known_items(db: AsyncSession) -> frozenset[ItemKey]:
    rows = await db.execute(select(ImportedItem.kind, ImportedItem.key))
    return frozenset((kind, key) for kind, key in rows)


async def _remember_items(db: AsyncSession, items: set[ItemKey]) -> None:
    if not items:
        return
    values = [{"kind": kind, "key": key} for kind, key in sorted(items)]
    await db.execute(pg_insert(ImportedItem).values(values).on_conflict_do_nothing())


def _category_name(spec: dict[str, Any]) -> str:
    """The scraper sometimes picked up the link text "See More" instead of the category's name."""
    name = spec["name_en"].strip()
    return (spec["slug"].replace("-", " ").title() if name.lower() == "see more" else name)[:120]


def scraped_texts(data_dir: Path) -> list[str | None]:
    """Every description, article and page in a scrape, cut to the length the database stores."""
    products = _load_json(data_dir / "products.json")
    blogs = _load_json(data_dir / "blogs.json")
    return [
        *(p.get("description_html") for p in products),
        *((p.get("short_description") or "")[:500] for p in products),
        *((p.get("seo_description") or "")[:320] for p in products),
        *(b.get("content_html") for b in blogs),
        *((b.get("excerpt") or "")[:500] for b in blogs),
        *(page.get("content_en") for page in _load_json(data_dir / "pages.json")),
        *(faq.get("answer_en") for faq in _load_json(data_dir / "faqs.json")),
    ]


async def import_scraped_data(
    db: AsyncSession,
    data_dir: Path = DEFAULT_DATA_DIR,
    replace_demo: bool = False,
    update_existing: bool = True,
    publish: bool = True,
) -> dict[str, int]:
    """Import scraped JSON. With update_existing=False, rows that already exist (products and their
    variants/images, blog posts, pages, FAQs) are left untouched so admin edits survive re-imports, and
    items loaded by an earlier run are never re-added, even if an admin has since deleted or renamed them.

    With publish=False, which every command and admin button uses, nothing from the scrape becomes visible:
    products, posts, pages and banners arrive unpublished, and FAQs are skipped because they cannot be
    unpublished. Sales and stock are zero instead of invented, and anything on sale is left as it is."""
    known: frozenset[ItemKey] = frozenset() if update_existing else await _load_known_items(db)
    handled: set[ItemKey] = set()
    await seed_base_data(db)
    wh, chart, attrs = await _ensure_prerequisites(db)

    if replace_demo:
        demo_slugs = [d["slug"] for d in DEMO_PRODUCTS]
        if demo_slugs:
            await db.execute(
                update(Product)
                .where(Product.slug.in_(demo_slugs))
                .values(status="archived", deleted_at=datetime.now(UTC))
            )
            await db.flush()

    # 1. Categories (parents first, then children)
    raw_cats = _load_json(data_dir / "categories.json")
    cat_by_slug: dict[str, Category] = {
        c.slug: c for c in (await db.execute(select(Category))).scalars().all()
    }
    parents = [c for c in raw_cats if not c.get("parent_slug")]
    children = [c for c in raw_cats if c.get("parent_slug")]

    for idx, spec in enumerate(parents + children):
        slug = spec["slug"][:120]
        handled.add(("category", slug))
        if ("category", slug) in known:
            continue
        parent = cat_by_slug.get(spec.get("parent_slug") or "")
        name_bn = (spec.get("name_bn") or "")[:120] or None
        cat = cat_by_slug.get(slug)
        if cat is None:
            cat = Category(
                slug=slug,
                name_en=_category_name(spec),
                name_bn=name_bn,
                parent_id=parent.id if parent else None,
                image_url=spec.get("image_url") if publish else None,
                sort_order=idx,
                is_active=True,
                is_featured=True,
                size_chart_id=chart.id,
            )
            db.add(cat)
            await db.flush()
            cat_by_slug[slug] = cat
        else:
            if publish and spec.get("image_url") and not cat.image_url:
                cat.image_url = spec["image_url"]
            if name_bn and not cat.name_bn:
                cat.name_bn = name_bn
            if parent and cat.parent_id is None:
                cat.parent_id = parent.id

    # 2. Brands
    raw_brands = _load_json(data_dir / "brands.json")
    brand_by_slug: dict[str, Brand] = {
        b.slug: b for b in (await db.execute(select(Brand))).scalars().all()
    }
    for b_item in raw_brands:
        if isinstance(b_item, dict):
            b_name = b_item["name"]
            b_slug = (b_item.get("slug") or slugify(b_name))[:120]
            b_logo = b_item.get("logo_url")
        else:
            b_name = str(b_item)
            b_slug = slugify(b_name)[:120]
            b_logo = None
        handled.add(("brand", b_slug))
        if ("brand", b_slug) in known:
            continue
        existing_b = brand_by_slug.get(b_slug)
        if existing_b is None:
            b = Brand(
                slug=b_slug, name=b_name[:120], logo_url=b_logo if publish else None, is_active=publish
            )
            db.add(b)
            await db.flush()
            brand_by_slug[b_slug] = b
        elif publish and b_logo and not existing_b.logo_url:
            existing_b.logo_url = b_logo

    # 3. Products, Images, Variants, Inventory
    raw_products = _load_json(data_dir / "products.json")
    any_explicit_featured = any(bool(p.get("is_featured")) for p in raw_products)
    attr_cache: dict[tuple[int, str], AttributeValue] = {}
    products_upserted = 0
    products_created = 0
    products_updated = 0
    products_skipped = 0
    variants_upserted = 0
    now = datetime.now(UTC)

    fallback_cat = next(iter(cat_by_slug.values()), None)
    for spec in raw_products:
        slug = spec["slug"][:200]
        cat_objs = [cat_by_slug[cs] for cs in spec.get("categories", []) if cs in cat_by_slug]
        # Its categories were deleted or renamed in admin: let staff pick one before it goes on sale.
        is_category_gone = bool(spec.get("categories")) and not cat_objs
        if not cat_objs and fallback_cat:
            cat_objs = [fallback_cat]
        if not cat_objs:
            continue
        handled.add(("product", slug))
        if ("product", slug) in known:
            products_skipped += 1
            continue

        brand_obj = brand_by_slug.get(slugify(spec["brand"])[:120]) if spec.get("brand") else None
        is_featured = (
            bool(spec.get("is_featured")) if any_explicit_featured else (products_upserted < 16)
        )
        tags: list[str] = []
        if is_featured:
            tags.append("featured")
        if products_upserted < 24:
            tags.append("new")
        rank = spec.get("best_seller_rank")
        is_ranked = publish and isinstance(rank, int) and rank > 0
        initial_sold = max(1, 200 - (int(rank) - 1) * 5) if is_ranked else 0
        video_url = (spec.get("video_url") or "")[:500] or None

        product = (
            await db.execute(
                select(Product).options(selectinload(Product.categories)).where(Product.slug == slug)
            )
        ).scalar_one_or_none()
        if product is None:
            product = Product(
                slug=slug,
                name_en=spec["name_en"][:200],
                short_description=(spec.get("short_description") or "")[:500] or None,
                description_html=spec.get("description_html") or f"<p>{spec['name_en']}</p>",
                brand_id=brand_obj.id if brand_obj else None,
                primary_category_id=cat_objs[0].id,
                size_chart_id=chart.id,
                status="active" if publish and not is_category_gone else "draft",
                is_featured=is_featured,
                tags=tags,
                sold_count=initial_sold,
                video_url=video_url,
                seo_title=(spec.get("seo_title") or spec["name_en"])[:160],
                seo_description=(spec.get("seo_description") or "")[:320] or None,
                published_at=now if publish else None,
            )
            product.categories = cat_objs
            db.add(product)
            await db.flush()
            products_created += 1
        elif not update_existing or (product.status == "active" and not publish):
            products_skipped += 1
            continue
        else:
            products_updated += 1
            product.name_en = spec["name_en"][:200]
            product.short_description = (
                (spec.get("short_description") or "")[:500] or product.short_description
            )
            product.description_html = spec.get("description_html") or product.description_html
            product.brand_id = brand_obj.id if brand_obj else product.brand_id
            product.primary_category_id = cat_objs[0].id
            product.categories = cat_objs
            product.is_featured = is_featured
            product.tags = sorted(set((product.tags or []) + tags)) if tags else (product.tags or [])
            if initial_sold and not product.sold_count:
                product.sold_count = initial_sold
            if video_url and not product.video_url:
                product.video_url = video_url
            if publish:
                product.status = "active"

        # Sync images (explicit query to avoid async lazy-load on newly flushed Product)
        img_stmt = select(ProductImage.url).where(ProductImage.product_id == product.id)
        existing_urls = set((await db.execute(img_stmt)).scalars().all())
        for idx, img_url in enumerate(spec.get("images", [])):
            if img_url and img_url not in existing_urls:
                db.add(
                    ProductImage(
                        product_id=product.id,
                        url=img_url[:500],
                        alt=product.name_en[:200],
                        sort_order=idx,
                    )
                )
                existing_urls.add(img_url)

        # Sync variants (case-insensitively deduplicated to guarantee unique SKUs)
        price = Decimal(str(spec.get("price") or 0))
        compare_at = Decimal(str(spec["compare_at_price"])) if spec.get("compare_at_price") else None
        sizes = _dedupe_ci(spec.get("sizes") or []) or ["Free Size"]
        colors = _dedupe_ci(spec.get("colors") or []) or ["Assorted"]
        on_hand = 20 if publish and spec.get("in_stock", True) else 0

        existing_skus = {
            v.sku: v
            for v in (
                await db.execute(select(ProductVariant).where(ProductVariant.product_id == product.id))
            ).scalars().all()
        }
        for s_val in sizes:
            s_attr = await _get_or_create_attr_value(db, attrs["size"], s_val, attr_cache)
            for c_val in colors:
                c_attr = await _get_or_create_attr_value(db, attrs["color"], c_val, attr_cache)
                combo_hash = hashlib.sha1(f"{s_val}|{c_val}".encode()).hexdigest()[:6].upper()
                sku = f"SC-{product.id}-{combo_hash}"
                variant = existing_skus.get(sku)
                if variant is None:
                    variant = ProductVariant(
                        product_id=product.id,
                        sku=sku,
                        price=price,
                        compare_at_price=compare_at,
                        is_active=True,
                    )
                    variant.values = [s_attr, c_attr]
                    db.add(variant)
                    await db.flush()
                    db.add(
                        InventoryLevel(
                            variant_id=variant.id, warehouse_id=wh.id, on_hand=on_hand, reserved=0
                        )
                    )
                    existing_skus[sku] = variant
                else:
                    variant.price = price
                    variant.compare_at_price = compare_at
                variants_upserted += 1

        products_upserted += 1

    # 4. Banners
    raw_banners = _load_json(data_dir / "banners.json")
    existing_banner_imgs = set((await db.execute(select(Banner.image_desktop))).scalars().all())
    banners_added = 0
    for b in raw_banners:
        img = b.get("image_url")
        if not img:
            continue
        handled.add(("banner", img[:500]))
        if img in existing_banner_imgs or ("banner", img[:500]) in known:
            continue
        mobile_img = b.get("image_mobile") or img
        link_url = b.get("link_url") or "/shop"
        if link_url == "#":
            link_url = "/shop"
        db.add(
            Banner(
                placement="home_hero",
                title=(b.get("title") or "")[:120] or None,
                image_desktop=img[:500],
                image_mobile=mobile_img[:500],
                link_url=link_url[:500],
                sort_order=b.get("sort_order", banners_added),
                is_active=publish,
            )
        )
        existing_banner_imgs.add(img)
        banners_added += 1

    # 5. Blogs
    raw_blogs = _load_json(data_dir / "blogs.json")
    blog_cats = {bc.slug: bc for bc in (await db.execute(select(BlogCategory))).scalars().all()}
    blogs_upserted = 0
    for bl in raw_blogs:
        b_slug = bl["slug"][:200]
        handled.add(("blog", b_slug))
        if ("blog", b_slug) in known:
            continue
        cat_name = bl.get("category") or "Care & Hygiene"
        cat_slug = slugify(cat_name)[:120]
        bc = blog_cats.get(cat_slug)
        if bc is None:
            bc = BlogCategory(slug=cat_slug, name=cat_name[:120])
            db.add(bc)
            await db.flush()
            blog_cats[cat_slug] = bc

        post = (await db.execute(select(BlogPost).where(BlogPost.slug == b_slug))).scalar_one_or_none()
        if post is None:
            post = BlogPost(
                slug=b_slug,
                title=bl["title"][:200],
                excerpt=(bl.get("excerpt") or "")[:500] or None,
                content_html=bl.get("content_html") or "",
                cover_url=bl.get("cover_url"),
                category_id=bc.id,
                status="published" if publish else "draft",
                published_at=now if publish else None,
            )
            db.add(post)
        elif update_existing and (publish or post.status != "published"):
            post.title = bl["title"][:200]
            post.category_id = bc.id
            if bl.get("excerpt"):
                post.excerpt = bl["excerpt"][:500]
            if bl.get("content_html"):
                post.content_html = bl["content_html"]
            if bl.get("cover_url"):
                post.cover_url = bl["cover_url"]
        blogs_upserted += 1

    # 6. Policy Pages
    raw_pages = _load_json(data_dir / "pages.json")
    pages_upserted = 0
    for pg in raw_pages:
        p_slug = pg["slug"][:120]
        handled.add(("page", p_slug))
        if ("page", p_slug) in known:
            continue
        page = (await db.execute(select(Page).where(Page.slug == p_slug))).scalar_one_or_none()
        if page is None:
            page = Page(
                slug=p_slug,
                title_en=pg["title_en"][:200],
                title_bn=pg.get("title_bn"),
                content_en=pg.get("content_en") or "",
                is_active=publish,
            )
            db.add(page)
        elif update_existing and pg.get("content_en") and (publish or not page.is_active):
            page.content_en = pg["content_en"]
        pages_upserted += 1

    # 7. FAQs
    raw_faqs = _load_json(data_dir / "faqs.json") if publish else []
    existing_faqs = {
        f.question_en.strip().lower(): f for f in (await db.execute(select(Faq))).scalars().all()
    }
    faqs_upserted = 0
    for idx, fq in enumerate(raw_faqs):
        q_en = (fq.get("question_en") or "").strip()[:300]
        a_en = (fq.get("answer_en") or "").strip()
        if not q_en or not a_en:
            continue
        handled.add(("faq", q_en.lower()))
        if ("faq", q_en.lower()) in known:
            continue
        existing_f = existing_faqs.get(q_en.lower())
        if existing_f is None:
            faq = Faq(
                group=(fq.get("group") or "General")[:60],
                question_en=q_en,
                answer_en=a_en,
                question_bn=(fq.get("question_bn") or "")[:300] or None,
                answer_bn=fq.get("answer_bn") or None,
                sort_order=fq.get("sort_order", idx),
            )
            db.add(faq)
            existing_faqs[q_en.lower()] = faq
            faqs_upserted += 1
        elif update_existing:
            existing_f.answer_en = a_en
            existing_f.sort_order = fq.get("sort_order", idx)
            faqs_upserted += 1

    await _remember_items(db, handled)
    await remember_copied_texts(db, scraped_texts(data_dir))

    if publish:
        await seed_home_sections(db)
    await db.flush()

    return {
        "categories": len(cat_by_slug),
        "brands": len(brand_by_slug),
        "products_upserted": products_upserted,
        "products_created": products_created,
        "products_updated": products_updated,
        "products_skipped": products_skipped,
        "variants_upserted": variants_upserted,
        "banners_added": banners_added,
        "blogs_upserted": blogs_upserted,
        "pages_upserted": pages_upserted,
        "faqs_upserted": faqs_upserted,
    }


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
