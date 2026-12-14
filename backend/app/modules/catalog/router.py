"""Public catalog endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy import select

from app.core.deps import DbSession, OptionalUser
from app.core.errors import AppError, NotFound
from app.core.rate_limit import ip_limiter
from app.core.responses import ApiResponse, PageParams, ok, paged
from app.core.security import normalize_phone
from app.modules.catalog import queries
from app.modules.catalog.models import ProductVariant
from app.modules.catalog.schemas import (
    BrandOut,
    CategoryDetail,
    ProductCard,
    ProductDetail,
    ProductQuery,
    StockAlertIn,
)
from app.modules.inventory.models import StockAlertSubscription

router = APIRouter(tags=["catalog"])


@router.get("/categories", response_model=ApiResponse[list[dict]])
async def categories(db: DbSession) -> dict:
    return ok(await queries.category_tree(db))


@router.get("/categories/{slug}", response_model=ApiResponse[CategoryDetail])
async def category(slug: str, db: DbSession) -> dict:
    return ok(await queries.category_detail(db, slug))


@router.get("/brands", response_model=ApiResponse[list[BrandOut]])
async def brands(db: DbSession) -> dict:
    return ok(await queries.list_brands(db))


@router.get("/products", response_model=ApiResponse[list[ProductCard]])
async def products(db: DbSession, query: ProductQuery = Depends(), page: PageParams = Depends()) -> dict:
    cards, total, facets = await queries.list_products(db, query, page)
    return paged(cards, page, total, facets)


@router.get("/products/{slug}", response_model=ApiResponse[ProductDetail])
async def product(slug: str, db: DbSession) -> dict:
    return ok(await queries.product_detail(db, slug))


@router.get("/products/{slug}/related", response_model=ApiResponse[dict[str, list[ProductCard]]])
async def related(slug: str, db: DbSession) -> dict:
    return ok(await queries.related_products(db, slug))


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
