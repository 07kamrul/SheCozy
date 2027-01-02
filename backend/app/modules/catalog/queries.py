"""Storefront read side: category tree, product listing with facets, product detail."""

from collections import defaultdict
from decimal import Decimal
from typing import Any

from pydantic_core import to_json
from sqlalchemy import Select, and_, case, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import defer, load_only, raiseload, selectinload

from app.core.cached_response import cache_key
from app.core.db import SessionFactory
from app.core.errors import NotFound
from app.core.response_cache import PARSED_JSON_SIZE_FACTOR, Loaded, response_cache
from app.core.responses import PageParams
from app.modules.catalog.caching import PRICED
from app.modules.catalog.models import (
    Attribute,
    AttributeValue,
    Brand,
    Category,
    Product,
    ProductImage,
    ProductVariant,
    SizeChart,
    product_categories,
    variant_attribute_values,
)
from app.modules.catalog.schemas import (
    AttributeOut,
    BrandOut,
    CategoryDetail,
    CategoryNode,
    CategoryOut,
    ImageOut,
    ProductCard,
    ProductDetail,
    ProductQuery,
    SizeChartOut,
    VariantOut,
)
from app.modules.content.store_profile import store_name
from app.modules.inventory.models import InventoryLevel
from app.modules.inventory.service import available_map
from app.modules.promotions.pricing import campaign_discounts, effective_price

RELATED_LIMIT = 12
TOP_SELLING_LIMIT = 6


def card_options() -> tuple[Any, ...]:
    """Load only what to_cards() reads; raiseload turns an accidental extra lazy load into an error."""
    return (
        load_only(Product.slug, Product.name_en, Product.name_bn, Product.avg_rating, Product.review_count,
                  Product.tags),
        raiseload(Product.brand),
        raiseload(Product.categories),
        selectinload(Product.images).load_only(ProductImage.product_id, ProductImage.url,
                                               ProductImage.sort_order),
        selectinload(Product.variants).options(
            load_only(ProductVariant.product_id, ProductVariant.price, ProductVariant.compare_at_price,
                      ProductVariant.is_active),
            raiseload(ProductVariant.product),
            raiseload(ProductVariant.values),
        ),
    )


def _detail_options() -> tuple[Any, ...]:
    return (
        selectinload(Product.images).options(defer(ProductImage.embedding)),
        selectinload(Product.variants).options(
            raiseload(ProductVariant.product),
            selectinload(ProductVariant.values).selectinload(AttributeValue.attribute)
            .raiseload(Attribute.values),
        ),
    )


# ---------- categories ----------
async def category_tree(db: AsyncSession) -> list[dict[str, Any]]:
    rows = (
        (
            await db.execute(
                select(Category)
                .where(Category.is_active.is_(True))
                .order_by(Category.sort_order, Category.id)
            )
        )
        .scalars()
        .all()
    )
    nodes = {c.id: CategoryNode.model_validate(c) for c in rows}
    roots: list[CategoryNode] = []
    for node in nodes.values():
        parent = nodes.get(node.parent_id) if node.parent_id else None
        (parent.children if parent else roots).append(node)
    return [r.model_dump(mode="json") for r in roots]


async def descendant_ids(db: AsyncSession, root_id: int) -> list[int]:
    rows = (await db.execute(select(Category.id, Category.parent_id))).all()
    children: dict[int | None, list[int]] = defaultdict(list)
    for cid, pid in rows:
        children[pid].append(cid)
    result, stack = [], [root_id]
    while stack:
        current = stack.pop()
        result.append(current)
        stack.extend(children.get(current, []))
    return result


async def category_detail(db: AsyncSession, slug: str) -> CategoryDetail:
    cat = (
        await db.execute(select(Category).where(Category.slug == slug, Category.is_active.is_(True)))
    ).scalar_one_or_none()
    if cat is None:
        raise NotFound("Category not found")
    all_rows = {c.id: c for c in (await db.execute(select(Category))).scalars().all()}
    breadcrumb: list[CategoryOut] = []
    cursor = cat
    while cursor.parent_id and cursor.parent_id in all_rows:
        cursor = all_rows[cursor.parent_id]
        breadcrumb.insert(0, CategoryOut.model_validate(cursor))
    children = [
        CategoryOut.model_validate(c) for c in all_rows.values() if c.parent_id == cat.id and c.is_active
    ]
    chart_id = cat.size_chart_id or next((all_rows[b.id].size_chart_id for b in reversed(breadcrumb)
                                          if all_rows[b.id].size_chart_id), None)
    chart = await db.get(SizeChart, chart_id) if chart_id else None
    return CategoryDetail(
        category=CategoryOut.model_validate(cat),
        breadcrumb=breadcrumb,
        children=sorted(children, key=lambda c: c.sort_order),
        size_chart=SizeChartOut.model_validate(chart) if chart else None,
    )


# ---------- listing ----------
def _min_price_subquery() -> Any:
    return (
        select(ProductVariant.product_id, func.min(ProductVariant.price).label("min_price"))
        .where(ProductVariant.is_active.is_(True))
        .group_by(ProductVariant.product_id)
        .subquery()
    )


def _has_attribute_value(values: list[str], attribute_code: str) -> Any:
    return exists(
        select(1)
        .select_from(ProductVariant)
        .join(variant_attribute_values, variant_attribute_values.c.variant_id == ProductVariant.id)
        .join(AttributeValue, AttributeValue.id == variant_attribute_values.c.attribute_value_id)
        .join(Attribute, Attribute.id == AttributeValue.attribute_id)
        .where(ProductVariant.product_id == Product.id, ProductVariant.is_active.is_(True),
               Attribute.code == attribute_code, AttributeValue.value.in_(values))
    )


def _in_stock_clause() -> Any:
    return exists(
        select(1)
        .select_from(ProductVariant)
        .join(InventoryLevel, InventoryLevel.variant_id == ProductVariant.id)
        .where(ProductVariant.product_id == Product.id, ProductVariant.is_active.is_(True),
               InventoryLevel.on_hand - InventoryLevel.reserved > 0)
    )


async def _base_filters(db: AsyncSession, query: ProductQuery) -> list[Any]:
    clauses: list[Any] = [Product.status == "active", Product.deleted_at.is_(None)]
    if query.category:
        cat_id = (
            await db.execute(select(Category.id).where(Category.slug == query.category))
        ).scalar_one_or_none()
        if cat_id is None:
            raise NotFound("Category not found")
        ids = await descendant_ids(db, cat_id)
        clauses.append(exists(select(1).where(product_categories.c.product_id == Product.id,
                                               product_categories.c.category_id.in_(ids))))
    if query.q:
        term = f"%{query.q.strip()}%"
        clauses.append(or_(Product.name_en.ilike(term), Product.name_bn.ilike(term),
                           Product.tags.contains([query.q.strip().lower()])))
    if query.tag:
        clauses.append(Product.tags.contains([query.tag]))
    if ids := query.id_list():
        clauses.append(Product.id.in_(ids))
    return clauses


def _selection_filters(query: ProductQuery, min_price: Any) -> list[Any]:
    clauses: list[Any] = []
    if brands := query.csv("brand"):
        clauses.append(Product.brand_id.in_(select(Brand.id).where(Brand.slug.in_(brands))))
    if sizes := query.csv("size"):
        clauses.append(_has_attribute_value(sizes, "size"))
    if colors := query.csv("color"):
        clauses.append(_has_attribute_value(colors, "color"))
    if query.price_min is not None:
        clauses.append(min_price.c.min_price >= query.price_min)
    if query.price_max is not None:
        clauses.append(min_price.c.min_price <= query.price_max)
    if query.in_stock:
        clauses.append(_in_stock_clause())
    if query.sold:
        clauses.append(Product.sold_count > 0)
    return clauses


def _apply_sort(stmt: Select[Any], sort: str, min_price: Any) -> Select[Any]:
    order = {
        "newest": [Product.published_at.desc().nulls_last(), Product.id.desc()],
        "oldest": [Product.published_at.asc().nulls_last(), Product.id.asc()],
        "price_asc": [min_price.c.min_price.asc(), Product.id.desc()],
        "price_desc": [min_price.c.min_price.desc(), Product.id.desc()],
        "best_selling": [Product.sold_count.desc(), Product.id.desc()],
        "rating": [Product.avg_rating.desc(), Product.review_count.desc(), Product.id.desc()],
    }[sort]
    return stmt.order_by(*order)


def _order_by_ids(stmt: Select[Any], ids: list[int]) -> Select[Any]:
    """Keep the caller's id order (e.g. recently viewed)."""
    return stmt.order_by(case({pid: pos for pos, pid in enumerate(ids)}, value=Product.id))


async def list_products(
    db: AsyncSession, query: ProductQuery, page: PageParams
) -> tuple[list[ProductCard], int, dict]:
    # Before the first use of `db`: the facets load has its own connection, and waiting for it while
    # already holding one could exhaust the pool under load.
    facets = await cached_facets(query)
    min_price = _min_price_subquery()
    base = await _base_filters(db, query)
    selection = _selection_filters(query, min_price)
    stmt = (
        select(Product).join(min_price, min_price.c.product_id == Product.id).where(and_(*base, *selection))
    )
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    ids = query.id_list()
    ordered = _order_by_ids(stmt, ids) if ids else _apply_sort(stmt, query.sort, min_price)
    rows = (
        await db.execute(ordered.options(*card_options()).offset(page.offset).limit(page.limit))
    ).scalars().all()
    return await to_cards(db, list(rows)), total, facets


async def cached_facets(query: ProductQuery) -> dict[str, Any]:
    """Filter counts depend only on the base filters, so every page, sort and selection shares them."""
    base_query = ProductQuery(category=query.category, q=query.q, tag=query.tag, ids=query.ids)

    async def _load() -> Loaded:
        async with SessionFactory() as db:
            facets = await _facets(db, await _base_filters(db, base_query), _min_price_subquery())
        return Loaded(facets, len(to_json(facets)) * PARSED_JSON_SIZE_FACTOR)

    return (await response_cache.get(cache_key("facets", base_query), PRICED, _load)).value


async def _facets(db: AsyncSession, base: list[Any], min_price: Any) -> dict[str, Any]:
    product_ids = select(Product.id).where(and_(*base)).scalar_subquery()
    # Dedupe on integer ids first: grouping every variant row by the text columns is several times slower.
    offered = (
        select(variant_attribute_values.c.attribute_value_id.label("value_id"), ProductVariant.product_id)
        .join(ProductVariant, ProductVariant.id == variant_attribute_values.c.variant_id)
        .where(ProductVariant.product_id.in_(product_ids), ProductVariant.is_active.is_(True))
        .distinct()
        .subquery()
    )
    attr_rows = await db.execute(
        select(Attribute.code, AttributeValue.value, AttributeValue.label_en, AttributeValue.label_bn,
               AttributeValue.color_hex, func.count(func.distinct(offered.c.product_id)))
        .select_from(offered)
        .join(AttributeValue, AttributeValue.id == offered.c.value_id)
        .join(Attribute, Attribute.id == AttributeValue.attribute_id)
        .group_by(Attribute.code, AttributeValue.value, AttributeValue.label_en, AttributeValue.label_bn,
                  AttributeValue.color_hex, AttributeValue.sort_order)
        .order_by(Attribute.code, AttributeValue.sort_order, AttributeValue.value)
    )
    attributes: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for code, value, label, label_bn, hex_, count in attr_rows.all():
        attributes[code].append(
            {"value": value, "label": label, "label_bn": label_bn, "color_hex": hex_, "count": count}
        )
    brand_rows = await db.execute(
        select(Brand.slug, Brand.name, func.count(Product.id))
        .join(Product, Product.brand_id == Brand.id)
        .where(Product.id.in_(product_ids))
        .group_by(Brand.slug, Brand.name)
        .order_by(Brand.name)
    )
    price_row = (
        await db.execute(select(func.min(min_price.c.min_price), func.max(min_price.c.min_price))
                         .where(min_price.c.product_id.in_(product_ids)))
    ).one()
    return {
        "attributes": dict(attributes),
        "brands": [{"slug": s, "name": n, "count": c} for s, n, c in brand_rows.all()],
        "price": {"min": price_row[0], "max": price_row[1]},
    }


async def to_cards(db: AsyncSession, products: list[Product]) -> list[ProductCard]:
    variant_ids = [v.id for p in products for v in p.variants if v.is_active]
    stock = await available_map(db, variant_ids)
    discounts = await campaign_discounts(db, [p.id for p in products])
    cards = []
    for p in products:
        active = [v for v in p.variants if v.is_active]
        if not active:
            continue
        cheapest = min(active, key=lambda v: v.price)
        price = effective_price(cheapest.price, cheapest.compare_at_price, discounts.get(p.id))
        cards.append(ProductCard(
            id=p.id, slug=p.slug, name_en=p.name_en, name_bn=p.name_bn,
            image_url=p.images[0].url if p.images else None,
            price=price.price, compare_at_price=price.compare_at, discount_percent=price.discount_percent,
            avg_rating=p.avg_rating, review_count=p.review_count,
            in_stock=any(stock.get(v.id, 0) > 0 for v in active), tags=p.tags or [],
        ))
    return cards


# ---------- detail ----------
async def product_by_slug(db: AsyncSession, slug: str, options: tuple[Any, ...] = ()) -> Product:
    product = (
        await db.execute(
            select(Product).options(*options)
            .where(Product.slug == slug, Product.status == "active", Product.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if product is None:
        raise NotFound("Product not found")
    return product


async def product_detail(db: AsyncSession, slug: str) -> ProductDetail:
    """Cacheable part of the product page: view_count is the saved total, without the current visitor."""
    p = await product_by_slug(db, slug, _detail_options())
    active = [v for v in p.variants if v.is_active]
    stock = await available_map(db, [v.id for v in active])
    pct = (await campaign_discounts(db, [p.id])).get(p.id)
    variants = []
    for v in active:
        price = effective_price(v.price, v.compare_at_price, pct)
        variants.append(VariantOut(id=v.id, sku=v.sku, label=v.label, label_bn=v.label_bn,
                                   price=price.price, compare_at_price=price.compare_at,
                                   available=stock.get(v.id, 0),
                                   in_stock=stock.get(v.id, 0) > 0, value_ids=[x.id for x in v.values]))
    attributes = _attributes_from_variants(active)
    chart_id = p.size_chart_id or next((c.size_chart_id for c in p.categories if c.size_chart_id), None)
    chart = await db.get(SizeChart, chart_id) if chart_id else None
    prices = [v.price for v in variants] or [Decimal("0")]
    best = min(variants, key=lambda v: v.price) if variants else None
    return ProductDetail(
        id=p.id,
        slug=p.slug,
        name_en=p.name_en,
        name_bn=p.name_bn,
        short_description=p.short_description,
        short_description_bn=p.short_description_bn,
        description_html=p.description_html,
        description_html_bn=p.description_html_bn,
        unit=p.unit,
        brand=BrandOut.model_validate(p.brand) if p.brand else None,
        categories=[CategoryOut.model_validate(c) for c in p.categories],
        images=[ImageOut.model_validate(i) for i in p.images],
        attributes=attributes,
        variants=variants,
        price_min=min(prices),
        price_max=max(prices),
        compare_at_price=best.compare_at_price if best else None,
        discount_percent=_pct(best.price, best.compare_at_price) if best else 0,
        in_stock=any(v.in_stock for v in variants),
        avg_rating=p.avg_rating,
        review_count=p.review_count,
        view_count=p.view_count or 0,
        tags=p.tags or [],
        size_chart=SizeChartOut.model_validate(chart) if chart else None,
        seo_title=p.seo_title or f"{p.name_en} | {await store_name(db)}",
        seo_description=p.seo_description or p.short_description,
        video_url=p.video_url,
    )


def _pct(price: Decimal, compare_at: Decimal | None) -> int:
    if not compare_at or compare_at <= price:
        return 0
    return round(float((compare_at - price) / compare_at * 100))


def _attributes_from_variants(variants: list[ProductVariant]) -> list[AttributeOut]:
    by_attr: dict[int, tuple[Attribute, dict[int, AttributeValue]]] = {}
    for v in variants:
        for val in v.values:
            entry = by_attr.setdefault(val.attribute_id, (val.attribute, {}))
            entry[1][val.id] = val
    result = []
    for attr, values in sorted(by_attr.values(), key=lambda e: (e[0].sort_order, e[0].id)):
        ordered = sorted(values.values(), key=lambda x: (x.sort_order, x.id))
        result.append(AttributeOut(id=attr.id, code=attr.code, name_en=attr.name_en, name_bn=attr.name_bn,
                                   display=attr.display, sort_order=attr.sort_order,
                                   values=[{"id": x.id, "value": x.value, "label_en": x.label_en,
                                            "label_bn": x.label_bn, "color_hex": x.color_hex,
                                            "sort_order": x.sort_order} for x in ordered]))
    return result


async def related_products(
    db: AsyncSession, slug: str, limit: int = RELATED_LIMIT
) -> dict[str, list[ProductCard]]:
    p = await product_by_slug(db, slug, (raiseload(Product.brand), raiseload(Product.images),
                                         raiseload(Product.variants)))
    cat_ids = [c.id for c in p.categories] or [p.primary_category_id]
    related = (
        await db.execute(
            select(Product)
            .where(Product.id != p.id, Product.status == "active", Product.deleted_at.is_(None),
                   exists(select(1).where(product_categories.c.product_id == Product.id,
                                          product_categories.c.category_id.in_(cat_ids))))
            .order_by(Product.sold_count.desc(), Product.id.desc()).limit(limit).options(*card_options())
        )
    ).scalars().all()
    top = (
        await db.execute(select(Product).where(Product.id != p.id, Product.status == "active",
                                               Product.deleted_at.is_(None), Product.sold_count > 0)
                         .order_by(Product.sold_count.desc(), Product.id.desc()).limit(TOP_SELLING_LIMIT)
                         .options(*card_options()))
    ).scalars().all()
    unique = {product.id: product for product in (*related, *top)}
    cards = {card.id: card for card in await to_cards(db, list(unique.values()))}
    return {
        "related": [cards[product.id] for product in related if product.id in cards],
        "top_selling": [cards[product.id] for product in top if product.id in cards],
    }


async def list_brands(db: AsyncSession) -> list[BrandOut]:
    rows = (
        (await db.execute(select(Brand).where(Brand.is_active.is_(True)).order_by(Brand.name)))
        .scalars()
        .all()
    )
    return [BrandOut.model_validate(b) for b in rows]
