"""Public catalog endpoints."""

from fastapi import APIRouter, Depends, Request
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cached_response import cache_key, cached_json, uncached_json
from app.core.db import SessionFactory
from app.core.deps import DbSession, OptionalUser
from app.core.errors import AppError, NotFound
from app.core.rate_limit import ip_limiter
from app.core.response_cache import PARSED_JSON_SIZE_FACTOR, Loaded, response_cache
from app.core.responses import ApiResponse, PageParams, ok, paged
from app.core.security import normalize_phone
from app.modules.catalog import queries
from app.modules.catalog.caching import PRICED, TAXONOMY, seconds_until_schedule_change
from app.modules.catalog.models import ProductVariant
from app.modules.catalog.schemas import (
    BrandOut,
    CategoryDetail,
    ProductCard,
    ProductDetail,
    ProductQuery,
    StockAlertIn,
)
from app.modules.catalog.views import active_viewers, view_counter, visitor_key
from app.modules.inventory.models import StockAlertSubscription

router = APIRouter(tags=["catalog"])


@router.get("/categories", response_model=ApiResponse[list[dict]])
async def categories(request: Request) -> Response:
    async def load(db: AsyncSession) -> dict:
        return ok(await queries.category_tree(db))

    return await cached_json(request, TAXONOMY, ApiResponse[list[dict]], load)


@router.get("/categories/{slug}", response_model=ApiResponse[CategoryDetail])
async def category(slug: str, request: Request) -> Response:
    async def load(db: AsyncSession) -> dict:
        return ok(await queries.category_detail(db, slug))

    return await cached_json(request, TAXONOMY, ApiResponse[CategoryDetail], load)


@router.get("/brands", response_model=ApiResponse[list[BrandOut]])
async def brands(request: Request) -> Response:
    async def load(db: AsyncSession) -> dict:
        return ok(await queries.list_brands(db))

    return await cached_json(request, TAXONOMY, ApiResponse[list[BrandOut]], load)


@router.get("/products", response_model=ApiResponse[list[ProductCard]])
async def products(
    request: Request, query: ProductQuery = Depends(), page: PageParams = Depends()
) -> Response:
    async def load(db: AsyncSession) -> dict:
        cards, total, facets = await queries.list_products(db, query, page)
        return paged(cards, page, total, facets)

    return await cached_json(request, PRICED, ApiResponse[list[ProductCard]], load, query, page,
                             expires_in=seconds_until_schedule_change)


@router.get("/products/{slug}", response_model=ApiResponse[ProductDetail])
async def product(slug: str, request: Request) -> Response:
    async def load() -> Loaded:
        async with SessionFactory() as db:
            expires_in = await seconds_until_schedule_change(db)
            detail = await queries.product_detail(db, slug)
        size = len(detail.model_dump_json()) * PARSED_JSON_SIZE_FACTOR
        return Loaded(detail.model_dump(mode="json"), size, expires_in)

    found = await response_cache.get(cache_key(request.url.path), PRICED, load)
    live = {
        "view_count": view_counter.record(found.value["id"], found.value["view_count"]),
        "active_viewers": await active_viewers(found.value["id"], visitor_key(request)),
    }
    return uncached_json(request, ok({**found.value, **live}), found.status)


@router.get("/products/{slug}/related", response_model=ApiResponse[dict[str, list[ProductCard]]])
async def related(slug: str, request: Request) -> Response:
    async def load(db: AsyncSession) -> dict:
        return ok(await queries.related_products(db, slug))

    return await cached_json(request, PRICED, ApiResponse[dict[str, list[ProductCard]]], load,
                             expires_in=seconds_until_schedule_change)


@router.post("/products/{slug}/stock-alerts", response_model=ApiResponse[None], status_code=201,
             dependencies=[Depends(ip_limiter("stock-alert", 20, 3600))])
async def stock_alert(slug: str, body: StockAlertIn, user: OptionalUser, db: DbSession) -> dict:
    product = await queries.product_by_slug(db, slug)
    variant = await db.get(ProductVariant, body.variant_id)
    if variant is None or variant.product_id != product.id:
        raise NotFound("Variant not found for this product")
    phone = normalize_phone(body.phone) if body.phone else (user.phone if user else None)
    if not phone and not body.email:
        raise AppError("Provide a phone number or email for the alert", code="CONTACT_REQUIRED")
    exists = (await db.execute(select(StockAlertSubscription.id).where(
        StockAlertSubscription.variant_id == variant.id, StockAlertSubscription.phone == phone,
        StockAlertSubscription.notified_at.is_(None)))).first()
    if not exists:
        db.add(StockAlertSubscription(variant_id=variant.id, user_id=user.id if user else None,
                                      phone=phone, email=body.email))
        await db.commit()
    return ok()
