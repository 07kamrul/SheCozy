"""Admin write side for products and variants."""

import itertools
from datetime import UTC, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import AppError, Conflict, NotFound
from app.core.responses import PageParams
from app.core.tasks import enqueue
from app.core.text import sanitize_html, slugify
from app.modules.catalog.caching import invalidate_catalog_cache
from app.modules.catalog.copied_content import copied_parts, ensure_publishable
from app.modules.catalog.models import (
    AttributeValue,
    Category,
    Product,
    ProductImage,
    ProductVariant,
)
from app.modules.catalog.schemas import (
    AdminProductOut,
    AdminProductRow,
    AdminVariantOut,
    GenerateVariantsIn,
    ImageIn,
    ImageOut,
    ProductIn,
    ProductUpdate,
    VariantIn,
    VariantUpdate,
)
from app.modules.inventory import service as inventory


async def _unique_slug(db: AsyncSession, base: str, exclude_id: int | None = None) -> str:
    slug, n = base, 2
    while True:
        stmt = select(Product.id).where(Product.slug == slug)
        if exclude_id:
            stmt = stmt.where(Product.id != exclude_id)
        if not (await db.execute(stmt)).first():
            return slug
        slug, n = f"{base}-{n}", n + 1


async def _categories(db: AsyncSession, ids: list[int]) -> list[Category]:
    if not ids:
        return []
    rows = (await db.execute(select(Category).where(Category.id.in_(set(ids))))).scalars().all()
    if len(rows) != len(set(ids)):
        raise AppError("One or more categories do not exist", code="INVALID_CATEGORY")
    return list(rows)


async def _values(db: AsyncSession, ids: list[int]) -> list[AttributeValue]:
    if not ids:
        return []
    rows = (await db.execute(select(AttributeValue).where(AttributeValue.id.in_(set(ids))))).scalars().all()
    if len(rows) != len(set(ids)):
        raise AppError("One or more attribute values do not exist", code="INVALID_ATTRIBUTE_VALUE")
    if len({v.attribute_id for v in rows}) != len(rows):
        raise AppError("A variant can have only one value per attribute", code="DUPLICATE_ATTRIBUTE")
    return list(rows)


async def _auto_sku(db: AsyncSession, product_id: int, values: list[AttributeValue]) -> str:
    parts = [slugify(v.value).upper()[:6] for v in sorted(values, key=lambda x: (x.attribute_id, x.id))]
    base = "-".join(["SC", str(product_id), *parts])
    # "Light Pink" and "Light Purple" shorten to the same letters, so the second one gets a number.
    similar = select(ProductVariant.sku).where(ProductVariant.sku.startswith(base, autoescape=True))
    taken = set((await db.execute(similar)).scalars())
    return next(sku for n in itertools.count(1) if (sku := base if n == 1 else f"{base}-{n}") not in taken)


async def _add_variant(db: AsyncSession, product: Product, data: VariantIn, actor_id: int) -> ProductVariant:
    values = await _values(db, data.value_ids)
    variant = ProductVariant(
        product_id=product.id, sku=data.sku or await _auto_sku(db, product.id, values), barcode=data.barcode,
        price=data.price, compare_at_price=data.compare_at_price, cost_price=data.cost_price,
        weight_grams=data.weight_grams, is_active=data.is_active, values=values,
    )
    db.add(variant)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise Conflict(f"SKU '{variant.sku}' already exists", code="DUPLICATE_SKU") from exc
    if data.opening_stock:
        await inventory.adjust(db, variant.id, data.opening_stock, "opening", "Opening stock",
                               "product", str(product.id), data.cost_price, actor_id)
    return variant


def _images(images: list[ImageIn]) -> list[ProductImage]:
    return [ProductImage(url=i.url, alt=i.alt, color_value_id=i.color_value_id, sort_order=idx)
            for idx, i in enumerate(images)]


async def add_product(db: AsyncSession, body: ProductIn, actor_id: int) -> Product:
    """Add a product to the open transaction. The caller commits it."""
    cats = await _categories(db, list({body.primary_category_id, *body.category_ids}))
    product = Product(
        slug=await _unique_slug(db, body.slug or slugify(body.name_en)), name_en=body.name_en,
        name_bn=body.name_bn, short_description=body.short_description,
        short_description_bn=body.short_description_bn,
        description_html=sanitize_html(body.description_html),
        description_html_bn=sanitize_html(body.description_html_bn), brand_id=body.brand_id,
        primary_category_id=body.primary_category_id, unit=body.unit, status=body.status,
        is_featured=body.is_featured, tags=[t.strip().lower() for t in body.tags if t.strip()],
        size_chart_id=body.size_chart_id, seo_title=body.seo_title, seo_description=body.seo_description,
        video_url=body.video_url, categories=cats,
        published_at=datetime.now(UTC) if body.status == "active" else None,
        images=_images(body.images), variants=[],
    )
    db.add(product)
    await db.flush()
    if product.status == "active":
        await ensure_publishable(db, [product])
    for v in body.variants:
        await _add_variant(db, product, v, actor_id)
    record_audit(db, actor_id, "create", "product", product.id, after={"name": body.name_en})
    return product


async def create_product(db: AsyncSession, body: ProductIn, actor_id: int) -> AdminProductOut:
    product_id = (await add_product(db, body, actor_id)).id
    await db.commit()
    await invalidate_catalog_cache()
    if body.images:
        enqueue("search.embed_product_images", product_id=product_id)
    return await admin_product(db, product_id)


async def update_product(
    db: AsyncSession, product_id: int, body: ProductUpdate, actor_id: int
) -> AdminProductOut:
    product = await _get(db, product_id)
    # Copied products that are live already stay editable until the clean-up unpublishes them.
    was_live_copy = product.status == "active" and bool(await copied_parts(db, [product]))
    changes = body.model_dump(exclude_unset=True)
    if "category_ids" in changes or "primary_category_id" in changes:
        primary = changes.get("primary_category_id") or product.primary_category_id
        ids = changes.pop("category_ids", None)
        if ids is None:  # absent/null keeps current categories; [] clears all but the primary
            ids = [c.id for c in product.categories]
        product.categories = await _categories(db, list({primary, *ids}))
    if "images" in changes:
        changes.pop("images")
        product.images = _images(body.images or [])
        enqueue("search.embed_product_images", product_id=product.id)
    if "slug" in changes and changes["slug"]:
        changes["slug"] = await _unique_slug(db, changes["slug"], exclude_id=product.id)
    for field in ("description_html", "description_html_bn"):
        if field in changes:
            changes[field] = sanitize_html(changes[field])
    if "tags" in changes and changes["tags"] is not None:
        changes["tags"] = [t.strip().lower() for t in changes["tags"] if t.strip()]
    if changes.get("status") == "active" and product.published_at is None:
        product.published_at = datetime.now(UTC)
    for key, value in changes.items():
        setattr(product, key, value)
    if product.status == "active" and not was_live_copy:
        await ensure_publishable(db, [product])
    record_audit(
        db, actor_id, "update", "product", product.id, after=body.model_dump(mode="json", exclude_unset=True)
    )
    await db.commit()
    await invalidate_catalog_cache()
    return await admin_product(db, product.id)


async def archive_product(db: AsyncSession, product_id: int, actor_id: int) -> None:
    product = await _get(db, product_id)
    product.status, product.deleted_at = "archived", datetime.now(UTC)
    record_audit(db, actor_id, "archive", "product", product_id)
    await db.commit()
    await invalidate_catalog_cache()


async def bulk_status(
    db: AsyncSession, ids: list[int], status: str, actor_id: int
) -> tuple[int, list[int]]:
    """Returns how many products were changed, and the ids that no product has."""
    rows = (await db.execute(select(Product).where(Product.id.in_(ids)))).scalars().all()
    if status == "active":
        await ensure_publishable(db, [p for p in rows if p.status != "active"])
    now = datetime.now(UTC)
    for p in rows:
        p.status = status
        if status == "active" and p.published_at is None:
            p.published_at = now
    record_audit(db, actor_id, "bulk_status", "product", None, after={"ids": ids, "status": status})
    await db.commit()
    await invalidate_catalog_cache()
    return len(rows), sorted(set(ids) - {p.id for p in rows})


async def add_variant(db: AsyncSession, product_id: int, body: VariantIn, actor_id: int) -> AdminProductOut:
    product = await _get(db, product_id)
    await _add_variant(db, product, body, actor_id)
    await db.commit()
    await invalidate_catalog_cache()
    return await admin_product(db, product_id)


async def generate_variants(
    db: AsyncSession, product_id: int, body: GenerateVariantsIn, actor_id: int
) -> AdminProductOut:
    product = await _get(db, product_id)
    existing = {frozenset(x.id for x in v.values) for v in product.variants}
    groups = [ids for ids in body.value_ids_by_attribute.values() if ids]
    if not groups:
        raise AppError("Select at least one attribute value", code="NO_VALUES")
    for combo in itertools.product(*groups):
        if frozenset(combo) in existing:
            continue
        await _add_variant(db, product, VariantIn(price=body.price, compare_at_price=body.compare_at_price,
                                                  cost_price=body.cost_price, value_ids=list(combo),
                                                  opening_stock=body.opening_stock), actor_id)
    await db.commit()
    await invalidate_catalog_cache()
    return await admin_product(db, product_id)


async def update_variant(
    db: AsyncSession, variant_id: int, body: VariantUpdate, actor_id: int
) -> AdminVariantOut:
    variant = await db.get(ProductVariant, variant_id)
    if variant is None:
        raise NotFound("Variant not found")
    changes = body.model_dump(exclude_unset=True)
    for key, value in changes.items():
        setattr(variant, key, value)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise Conflict("SKU already exists", code="DUPLICATE_SKU") from exc
    record_audit(
        db, actor_id, "update", "variant", variant_id, after=body.model_dump(mode="json", exclude_unset=True)
    )
    await db.commit()
    await invalidate_catalog_cache()
    stock = await inventory.available_map(db, [variant.id])
    return _variant_out(variant, stock.get(variant.id, 0))


async def _get(db: AsyncSession, product_id: int) -> Product:
    product = await db.get(Product, product_id)
    if product is None:
        raise NotFound("Product not found")
    return product


def _variant_out(v: ProductVariant, available: int) -> AdminVariantOut:
    return AdminVariantOut(id=v.id, sku=v.sku, barcode=v.barcode, label=v.label, price=v.price,
                           compare_at_price=v.compare_at_price, cost_price=v.cost_price,
                           weight_grams=v.weight_grams, is_active=v.is_active,
                           value_ids=[x.id for x in v.values], available=available)


async def admin_product(db: AsyncSession, product_id: int) -> AdminProductOut:
    db.expire_all()
    p = await _get(db, product_id)
    stock = await inventory.available_map(db, [v.id for v in p.variants])
    return AdminProductOut(
        id=p.id,
        slug=p.slug,
        name_en=p.name_en,
        name_bn=p.name_bn,
        short_description=p.short_description,
        short_description_bn=p.short_description_bn,
        description_html=p.description_html,
        description_html_bn=p.description_html_bn,
        brand_id=p.brand_id,
        primary_category_id=p.primary_category_id,
        category_ids=[c.id for c in p.categories],
        unit=p.unit,
        status=p.status,
        is_featured=p.is_featured,
        tags=p.tags or [],
        size_chart_id=p.size_chart_id,
        seo_title=p.seo_title,
        seo_description=p.seo_description,
        video_url=p.video_url,
        images=[ImageOut.model_validate(i) for i in p.images],
        variants=[_variant_out(v, stock.get(v.id, 0)) for v in p.variants],
        total_stock=sum(stock.values()),
        created_at=p.created_at,
        published_at=p.published_at,
    )


async def list_admin_products(
    db: AsyncSession, page: PageParams, q: str | None, status: str | None, category_id: int | None
) -> tuple[list[AdminProductRow], int]:
    stmt = select(Product).where(Product.deleted_at.is_(None))
    if q:
        stmt = stmt.where(or_(Product.name_en.ilike(f"%{q}%"),
                              Product.variants.any(ProductVariant.sku.ilike(f"%{q}%"))))
    if status:
        stmt = stmt.where(Product.status == status)
    if category_id:
        stmt = stmt.where(Product.categories.any(Category.id == category_id))
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = (
        (await db.execute(stmt.order_by(Product.id.desc()).offset(page.offset).limit(page.limit)))
        .scalars()
        .all()
    )
    stock = await inventory.available_map(db, [v.id for p in rows for v in p.variants])
    result = []
    for p in rows:
        prices = [v.price for v in p.variants]
        primary = next((c.name_en for c in p.categories if c.id == p.primary_category_id), None)
        result.append(AdminProductRow(
            id=p.id, slug=p.slug, name_en=p.name_en, status=p.status,
            image_url=p.images[0].url if p.images else None, category=primary, variant_count=len(p.variants),
            price_min=min(prices) if prices else None, price_max=max(prices) if prices else None,
            total_stock=sum(stock.get(v.id, 0) for v in p.variants), created_at=p.created_at,
        ))
    return result, total
