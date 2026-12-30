"""Catalog part of scripts.refresh_store: copied products and pictures leave the shop, made-up numbers too."""

from collections.abc import Mapping, Sequence
from decimal import Decimal
from pathlib import Path
from typing import Any

from sqlalchemy import exists, func, insert, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.copied_content import (
    COPIED_MEDIA_PREFIX,
    copied_parts,
    is_copied_media,
    remember_copied_texts,
)
from app.modules.catalog.models import Brand, Category, Product, ProductVariant
from app.modules.inventory.models import InventoryLevel, StockMovement
from app.modules.orders.models import Order, OrderItem
from app.modules.promotions.models import Banner
from scripts.copied_text import is_mostly_copied
from scripts.import_scraped import load_json, scraped_texts, slugify
from scripts.refresh_report import Change, note

Spec = Mapping[str, Any]
LINK_TEXT = "see more"
ORDER_MOVEMENTS = ("sale", "return_restock")
STOCK_REASON = "Removed the made-up number from the copied catalog"


async def clean_catalog(db: AsyncSession, data_dir: Path) -> list[Change]:
    await remember_copied_texts(db, scraped_texts(data_dir))
    scraped = {str(spec["slug"])[:200]: spec for spec in load_json(data_dir / "products.json")}
    products = (await db.execute(select(Product).where(Product.deleted_at.is_(None)))).scalars().all()
    copied = await _copied_ids(db, products, scraped)
    imported = copied | {p.id for p in products if p.slug in scraped}
    live = [p for p in products if p.status == "active"]
    return [
        await _unpublish(db, [p for p in live if p.id in copied]),
        await _remove_made_up_stock(db, imported),
        await _count_real_sales(db),
        await _remove_copied_discounts(db, products, scraped),
        await _hide_banners(db),
        *await _clean_categories(db),
        *await _clean_brands(db, data_dir),
        _still_on_sale(len([p for p in live if p.id not in copied])),
    ]


def _still_on_sale(count: int) -> Change:
    if count == 0:
        return note(0, "products stay on sale: THE SHOP IS EMPTY until you publish your own")
    return note(count, "products stay on sale, with your own photos and text")


async def _copied_ids(
    db: AsyncSession, products: Sequence[Product], scraped: Mapping[str, Spec]
) -> frozenset[int]:
    """Products with a copied photo or text, including text that staff changed only a little."""
    exact = await copied_parts(db, products)
    edited = {
        p.id
        for p in products
        if p.id not in exact
        and p.slug in scraped
        and is_mostly_copied(p.description_html, [scraped[p.slug].get("description_html")])
    }
    return frozenset(exact) | edited


async def _unpublish(db: AsyncSession, copied: Sequence[Product]) -> Change:
    ids = [p.id for p in copied]
    await db.execute(update(Product).where(Product.id.in_(ids)).values(status="draft", published_at=None))
    return Change(len(ids), "products taken off sale (kept as drafts): their photos or text are copied")


async def _remove_made_up_stock(db: AsyncSession, imported: frozenset[int]) -> Change:
    """The importer gave every variant 20 pieces. Keep only what open orders have reserved.

    Stock that staff have counted, bought in or adjusted leaves a line in the ledger, and is not touched.
    """
    set_by_staff = exists().where(
        StockMovement.variant_id == InventoryLevel.variant_id, StockMovement.type.not_in(ORDER_MOVEMENTS)
    )
    rows = (
        await db.execute(
            select(InventoryLevel)
            .join(ProductVariant, ProductVariant.id == InventoryLevel.variant_id)
            .where(
                ProductVariant.product_id.in_(imported),
                InventoryLevel.on_hand > InventoryLevel.reserved,
                ~set_by_staff,
            )
        )
    ).scalars().all()
    if rows:
        corrections = [
            {
                "variant_id": level.variant_id,
                "warehouse_id": level.warehouse_id,
                "qty_delta": level.reserved - level.on_hand,
                "type": "count_correction",
                "reason": STOCK_REASON,
            }
            for level in rows
        ]
        await db.execute(insert(StockMovement), corrections)
        for level in rows:
            level.on_hand = level.reserved
        await db.flush()
    return Change(len(rows), "sizes/colours lose their made-up stock (open orders keep what they need)")


async def _count_real_sales(db: AsyncSession) -> Change:
    """The importer invented "sold" numbers. Count what customers really received."""
    sold = (
        select(func.coalesce(func.sum(OrderItem.qty), 0))
        .join(Order, Order.id == OrderItem.order_id)
        .where(OrderItem.product_id == Product.id, Order.delivered_at.is_not(None))
        .scalar_subquery()
    )
    wrong = (await db.execute(select(Product.id).where(Product.sold_count != sold))).scalars().all()
    await db.execute(update(Product).where(Product.id.in_(wrong)).values(sold_count=sold))
    return Change(len(wrong), "products get their real number of sales instead of a made-up one")


async def _remove_copied_discounts(
    db: AsyncSession, products: Sequence[Product], scraped: Mapping[str, Spec]
) -> Change:
    """An old price copied from the other shop was never this shop's price, so it is not a real discount."""
    ids = [
        v.id
        for p in products
        if (spec := scraped.get(p.slug)) and spec.get("compare_at_price")
        for v in p.variants
        if (v.price, v.compare_at_price)
        == (Decimal(str(spec.get("price") or 0)), Decimal(str(spec["compare_at_price"])))
    ]
    await db.execute(update(ProductVariant).where(ProductVariant.id.in_(ids)).values(compare_at_price=None))
    return Change(len(ids), 'sizes/colours lose a copied "was" price, so no discount is shown for them')


async def _hide_banners(db: AsyncSession) -> Change:
    copied = or_(
        Banner.image_desktop.contains(COPIED_MEDIA_PREFIX), Banner.image_mobile.contains(COPIED_MEDIA_PREFIX)
    )
    ids = (await db.execute(select(Banner.id).where(copied, Banner.is_active.is_(True)))).scalars().all()
    await db.execute(update(Banner).where(Banner.id.in_(ids)).values(is_active=False))
    return Change(len(ids), "copied banners switched off")


async def _clean_categories(db: AsyncSession) -> list[Change]:
    pictures, renamed = [], []
    for category in (await db.execute(select(Category).order_by(Category.sort_order))).scalars():
        if is_copied_media(category.image_url) or is_copied_media(category.icon_url):
            category.image_url = None if is_copied_media(category.image_url) else category.image_url
            category.icon_url = None if is_copied_media(category.icon_url) else category.icon_url
            pictures.append(category.slug)
        if category.name_en.strip().lower() == LINK_TEXT:
            category.name_en = category.slug.replace("-", " ").title()
            renamed.append(category.name_en)
    await db.flush()
    return [
        Change(len(pictures), "category pictures removed", pictures),
        Change(len(renamed), 'categories that were called "See More" get their name', renamed),
    ]


async def _clean_brands(db: AsyncSession, data_dir: Path) -> list[Change]:
    imported = {
        (spec.get("slug") or slugify(spec["name"]))[:120] for spec in load_json(data_dir / "brands.json")
    }
    on_sale = set((await db.execute(select(Product.brand_id).where(Product.status == "active"))).scalars())
    logos, hidden = [], []
    for brand in (await db.execute(select(Brand).order_by(Brand.name))).scalars():
        if is_copied_media(brand.logo_url):
            brand.logo_url = None
            logos.append(brand.name)
        if brand.is_active and brand.slug in imported and brand.id not in on_sale:
            brand.is_active = False
            hidden.append(brand.name)
    await db.flush()
    return [
        Change(len(logos), "brand logos removed", logos),
        Change(len(hidden), "brands with nothing on sale hidden", hidden),
    ]
