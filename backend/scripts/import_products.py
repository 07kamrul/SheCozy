"""Products of a scrape, with their pictures, sizes, colours, prices and stock."""

from __future__ import annotations

import hashlib
from collections.abc import Mapping
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from sqlalchemy import String, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.modules.catalog.choices import COLOR_HEX, bangla_choice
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
from app.modules.inventory.models import InventoryLevel, Warehouse
from app.modules.users.models import AuditLog
from scripts.import_run import ImportRun, ItemKey, slugify

FEATURED_WITHOUT_A_CHOICE = 16  # products put on the home page when the scrape does not say which
TAGGED_AS_NEW = 24
PUBLISHED_STOCK = 20

# The counts in the summary, in this order
COUNTED = (
    "products_upserted",
    "products_created",
    "products_updated",
    "products_skipped",
    "descriptions_backfilled",
    "variants_upserted",
)

AttributeValues = dict[tuple[int, str], AttributeValue]  # by attribute and value in lower case


@dataclass(frozen=True)
class Shelves:
    """What the products of this shop refer to."""

    categories: Mapping[str, Category]
    brands: Mapping[str, Brand]
    attributes: Mapping[str, Attribute]
    size_chart: SizeChart
    warehouse: Warehouse


@dataclass(frozen=True)
class Placement:
    """Where a scraped product goes and how it is shown."""

    categories: list[Category]
    is_category_gone: bool
    brand_id: int | None
    is_featured: bool
    tags: list[str]
    sold_count: int


def is_trivial_description(html: str | None, name_en: str) -> bool:
    """True when a product has no real description (empty, null, or just `<p>{name_en}</p>`)."""
    raw = (html or "").strip()
    if not raw:
        return True
    lower = raw.lower()
    title = (name_en or "").strip().lower()
    return lower in (title, f"<p>{title}</p>", f"<div>{title}</div>")


async def import_products(run: ImportRun, shelves: Shelves) -> tuple[dict[str, int], set[ItemKey]]:
    """Returns the counts for the summary, and the products of this scrape."""
    specs = run.load("products")
    has_featured = any(bool(spec.get("is_featured")) for spec in specs)
    edited = await _edited_by_staff(run.db) if run.update_existing and not run.publish else frozenset()
    values: AttributeValues = {}
    counts = dict.fromkeys(COUNTED, 0)
    items: set[ItemKey] = set()
    for spec in specs:
        slug = spec["slug"][:200]
        if not shelves.categories:  # a product has to be in one
            continue
        items.add(("product", slug))
        if ("product", slug) in run.known:
            existing = await _find_product(run.db, slug)
            if existing is not None and _backfill_missing_fields(existing, spec):
                counts["descriptions_backfilled"] += 1
            counts["products_skipped"] += 1
            continue
        position = counts["products_upserted"]
        is_featured = bool(spec.get("is_featured")) if has_featured else position < FEATURED_WITHOUT_A_CHOICE
        placement = _placement(
            run, shelves, spec, is_featured=is_featured, is_new=position < TAGGED_AS_NEW
        )
        product = await _find_product(run.db, slug)
        if product is None:
            product = _new_product(run, spec, slug, placement, shelves.size_chart)
            run.db.add(product)
            await run.db.flush()
            counts["products_created"] += 1
        elif _may_update(run, product, edited):
            _update_product(run, product, spec, placement)
            counts["products_updated"] += 1
        else:
            if _backfill_missing_fields(product, spec):
                counts["descriptions_backfilled"] += 1
            counts["products_skipped"] += 1
            continue
        await _add_images(run.db, product, spec.get("images", []))
        counts["variants_upserted"] += await _save_variants(run, shelves, product, spec, values)
        counts["products_upserted"] += 1
    return counts, items


def _backfill_missing_fields(product: Product, spec: dict[str, Any]) -> bool:
    """Safely fill missing description_html, short_description, and name_bn without changing status."""
    from scripts.scrape_text import sanitize_html

    changed = False
    incoming_html = (spec.get("description_html") or "").strip()
    if (
        incoming_html
        and is_trivial_description(product.description_html, product.name_en)
        and not is_trivial_description(incoming_html, spec.get("name_en", product.name_en))
    ):
        product.description_html = sanitize_html(incoming_html, rebrand=True)
        changed = True
    incoming_short = (spec.get("short_description") or "").strip()[:500]
    if incoming_short and not (product.short_description or "").strip():
        product.short_description = incoming_short
        changed = True
    incoming_bn = (spec.get("name_bn") or "").strip()[:200]
    if incoming_bn and not (product.name_bn or "").strip():
        product.name_bn = incoming_bn
        changed = True
    return changed


async def _edited_by_staff(db: AsyncSession) -> frozenset[int]:
    """Products that staff have saved in admin, themselves or one of their sizes and colours."""
    by_staff = AuditLog.actor_id.is_not(None)
    products = select(AuditLog.entity_id).where(by_staff, AuditLog.entity_type == "product")
    variants = select(AuditLog.entity_id).where(by_staff, AuditLog.entity_type == "variant")
    owners = select(ProductVariant.product_id).where(cast(ProductVariant.id, String).in_(variants))
    saved = (await db.execute(products)).scalars()
    return frozenset(
        {int(id_) for id_ in saved if id_ is not None} | set((await db.execute(owners)).scalars())
    )


def _placement(
    run: ImportRun, shelves: Shelves, spec: dict[str, Any], *, is_featured: bool, is_new: bool
) -> Placement:
    named = [shelves.categories[slug] for slug in spec.get("categories", []) if slug in shelves.categories]
    brand = shelves.brands.get(slugify(spec["brand"])[:120]) if spec.get("brand") else None
    return Placement(
        categories=named or list(shelves.categories.values())[:1],
        # Its categories were deleted or renamed in admin: let staff pick one before it goes on sale.
        is_category_gone=bool(spec.get("categories")) and not named,
        brand_id=brand.id if brand else None,
        is_featured=is_featured,
        tags=[*(["featured"] if is_featured else []), *(["new"] if is_new else [])],
        sold_count=_invented_sales(spec.get("best_seller_rank")) if run.publish else 0,
    )


def _invented_sales(rank: Any) -> int:
    """A number of sales that sorts the best sellers of the source shop as they were sorted there."""
    return max(1, 200 - (rank - 1) * 5) if isinstance(rank, int) and rank > 0 else 0


async def _find_product(db: AsyncSession, slug: str) -> Product | None:
    stmt = select(Product).options(selectinload(Product.categories)).where(Product.slug == slug)
    return (await db.execute(stmt)).scalar_one_or_none()


def _may_update(run: ImportRun, product: Product, edited: frozenset[int]) -> bool:
    """An import that publishes nothing leaves what is on sale, and what staff have worked on, as it is."""
    if not run.update_existing:
        return False
    return run.publish or not (product.status == "active" or product.id in edited)


def _new_product(
    run: ImportRun, spec: dict[str, Any], slug: str, placement: Placement, size_chart: SizeChart
) -> Product:
    from scripts.scrape_text import sanitize_html

    raw_html = spec.get("description_html") or f"<p>{spec['name_en']}</p>"
    product = Product(
        slug=slug,
        name_en=spec["name_en"][:200],
        name_bn=(spec.get("name_bn") or "").strip()[:200] or None,
        short_description=(spec.get("short_description") or "")[:500] or None,
        description_html=sanitize_html(raw_html, rebrand=True),
        brand_id=placement.brand_id,
        primary_category_id=placement.categories[0].id,
        size_chart_id=size_chart.id,
        status="active" if run.publish and not placement.is_category_gone else "draft",
        is_featured=placement.is_featured,
        tags=placement.tags,
        sold_count=placement.sold_count,
        video_url=_video_url(spec),
        seo_title=(spec.get("seo_title") or spec["name_en"])[:160],
        seo_description=(spec.get("seo_description") or "")[:320] or None,
        published_at=run.started_at if run.publish else None,
    )
    product.categories = placement.categories
    return product


def _update_product(run: ImportRun, product: Product, spec: dict[str, Any], placement: Placement) -> None:
    """Take over what the scrape says; where it says nothing, the old value stays."""
    from scripts.scrape_text import sanitize_html

    product.name_en = spec["name_en"][:200]
    if (spec.get("name_bn") or "").strip():
        product.name_bn = spec["name_bn"].strip()[:200]
    product.short_description = (spec.get("short_description") or "")[:500] or product.short_description
    if (spec.get("description_html") or "").strip():
        product.description_html = sanitize_html(spec["description_html"], rebrand=True)
    product.brand_id = placement.brand_id or product.brand_id
    product.primary_category_id = placement.categories[0].id
    product.categories = placement.categories
    product.is_featured = placement.is_featured
    old_tags = product.tags or []
    product.tags = sorted({*old_tags, *placement.tags}) if placement.tags else old_tags
    if placement.sold_count and not product.sold_count:
        product.sold_count = placement.sold_count
    if _video_url(spec) and not product.video_url:
        product.video_url = _video_url(spec)
    if run.publish:
        product.status = "active"


def _video_url(spec: dict[str, Any]) -> str | None:
    return (spec.get("video_url") or "")[:500] or None


async def _add_images(db: AsyncSession, product: Product, urls: list[str | None]) -> None:
    """Add the pictures that the product does not have yet."""
    # An explicit query: a product that was just added cannot load its pictures by itself.
    stmt = select(ProductImage.url).where(ProductImage.product_id == product.id)
    existing = set((await db.execute(stmt)).scalars())
    for sort_order, url in enumerate(urls):
        if not url or url in existing:
            continue
        db.add(
            ProductImage(
                product_id=product.id, url=url[:500], alt=product.name_en[:200], sort_order=sort_order
            )
        )
        existing.add(url)


async def _save_variants(
    run: ImportRun, shelves: Shelves, product: Product, spec: dict[str, Any], values: AttributeValues
) -> int:
    """Set the price of every size in every colour, adding what is missing. Returns how many there are."""
    price = Decimal(str(spec.get("price") or 0))
    compare_at = Decimal(str(spec["compare_at_price"])) if spec.get("compare_at_price") else None
    on_hand = PUBLISHED_STOCK if run.publish and spec.get("in_stock", True) else 0
    sizes = _dedupe_ci(spec.get("sizes") or []) or ["Free Size"]
    colors = _dedupe_ci(spec.get("colors") or []) or ["Assorted"]
    stmt = select(ProductVariant).where(ProductVariant.product_id == product.id)
    by_sku = {variant.sku: variant for variant in (await run.db.execute(stmt)).scalars()}
    for size in sizes:
        size_value = await _get_or_create_attr_value(run.db, shelves.attributes["size"], size, values)
        for color in colors:
            color_value = await _get_or_create_attr_value(run.db, shelves.attributes["color"], color, values)
            combo_hash = hashlib.sha1(f"{size}|{color}".encode()).hexdigest()[:6].upper()
            sku = f"SC-{product.id}-{combo_hash}"
            variant = by_sku.get(sku)
            if variant is not None:
                variant.price = price
                variant.compare_at_price = compare_at
                continue
            variant = ProductVariant(
                product_id=product.id, sku=sku, price=price, compare_at_price=compare_at, is_active=True
            )
            variant.values = [size_value, color_value]
            run.db.add(variant)
            await run.db.flush()
            run.db.add(
                InventoryLevel(
                    variant_id=variant.id, warehouse_id=shelves.warehouse.id, on_hand=on_hand, reserved=0
                )
            )
            by_sku[sku] = variant
    return len(sizes) * len(colors)


def _dedupe_ci(values: list[str]) -> list[str]:
    """Without blanks and repeats, whatever their case, so that every combination has its own SKU."""
    unique: dict[str, str] = {}
    for value in values:
        clean = value.strip()[:60]
        if clean:
            unique.setdefault(clean.lower(), clean)
    return list(unique.values())


async def _get_or_create_attr_value(
    db: AsyncSession, attr: Attribute, value: str, values: AttributeValues
) -> AttributeValue:
    clean_val = value.strip()[:60] or "Standard"
    key = (attr.id, clean_val.lower())
    if key in values:
        return values[key]
    stmt = select(AttributeValue).where(
        AttributeValue.attribute_id == attr.id, func.lower(AttributeValue.value) == clean_val.lower()
    )
    found = (await db.execute(stmt)).scalar_one_or_none()
    if found is None:
        color_hex = COLOR_HEX.get(clean_val.lower()) if attr.code == "color" else None
        found = AttributeValue(
            attribute_id=attr.id,
            value=clean_val,
            label_en=clean_val,
            label_bn=bangla_choice(clean_val),
            color_hex=color_hex,
        )
        db.add(found)
        await db.flush()
    values[key] = found
    return found
