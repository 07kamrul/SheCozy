"""Admin inventory endpoints + back-in-stock task."""

from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select

from app.core.audit import record_audit
from app.core.config import get_settings
from app.core.db import SessionFactory
from app.core.deps import DbSession, require_permissions
from app.core.responses import ApiResponse, PageParams, Schema, ok, paged
from app.core.tasks import enqueue, task
from app.modules.catalog.caching import invalidate_catalog_cache
from app.modules.catalog.models import Product, ProductVariant
from app.modules.inventory import service
from app.modules.inventory.models import InventoryLevel, StockAlertSubscription, StockMovement
from app.modules.users.models import User

router = APIRouter(prefix="/admin/inventory", tags=["admin-inventory"])
READ = require_permissions("inventory.read")
WRITE = require_permissions("inventory.write")


class StockRow(BaseModel):
    variant_id: int
    product_id: int
    product_name: str
    sku: str
    label: str
    on_hand: int
    reserved: int
    available: int
    reorder_point: int
    reorder_qty: int
    bin_location: str | None
    is_low: bool


class AdjustmentIn(BaseModel):
    variant_id: int
    qty_delta: int = Field(ge=-100000, le=100000)
    type: Literal["adjustment", "damage", "count_correction", "return_restock"] = "adjustment"
    reason: str = Field(min_length=3, max_length=255)


class LevelUpdate(BaseModel):
    reorder_point: int | None = Field(None, ge=0)
    reorder_qty: int | None = Field(None, ge=0)
    bin_location: str | None = Field(None, max_length=30)


class MovementOut(Schema):
    id: int
    variant_id: int
    qty_delta: int
    type: str
    reason: str | None
    ref_type: str | None
    ref_id: str | None
    created_by: int | None
    created_at: datetime


@router.get("", response_model=ApiResponse[list[StockRow]])
async def stock(
    db: DbSession, page: PageParams = Depends(), q: str | None = Query(None, max_length=100),
    low_stock: bool = False, _: User = Depends(READ),
) -> dict:
    stmt = (
        select(InventoryLevel, ProductVariant, Product.name_en)
        .join(ProductVariant, ProductVariant.id == InventoryLevel.variant_id)
        .join(Product, Product.id == ProductVariant.product_id)
        .where(Product.deleted_at.is_(None))
    )
    if q:
        stmt = stmt.where(or_(Product.name_en.ilike(f"%{q}%"), ProductVariant.sku.ilike(f"%{q}%")))
    if low_stock:
        stmt = stmt.where(InventoryLevel.on_hand - InventoryLevel.reserved <= InventoryLevel.reorder_point)
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = (await db.execute(stmt.order_by(Product.name_en, ProductVariant.id)
                             .offset(page.offset).limit(page.limit))).all()
    data = [
        StockRow(variant_id=v.id, product_id=v.product_id, product_name=name, sku=v.sku, label=v.label,
                 on_hand=lvl.on_hand, reserved=lvl.reserved, available=lvl.available,
                 reorder_point=lvl.reorder_point, reorder_qty=lvl.reorder_qty, bin_location=lvl.bin_location,
                 is_low=lvl.available <= lvl.reorder_point)
        for lvl, v, name in rows
    ]
    return paged(data, page, total)


@router.post("/adjustments", response_model=ApiResponse[dict], status_code=201)
async def adjust(body: AdjustmentIn, db: DbSession, user: User = Depends(WRITE)) -> dict:
    lvl = await service.adjust(db, body.variant_id, body.qty_delta, body.type, body.reason,
                               "manual", None, None, user.id)
    record_audit(db, user.id, "stock_adjust", "variant", body.variant_id, after=body.model_dump())
    await db.commit()
    await invalidate_catalog_cache()
    return ok({"variant_id": body.variant_id, "on_hand": lvl.on_hand, "available": lvl.available})


@router.patch("/{variant_id}", response_model=ApiResponse[dict])
async def update_level(variant_id: int, body: LevelUpdate, db: DbSession, _: User = Depends(WRITE)) -> dict:
    lvl = await service.get_level(db, variant_id)
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(lvl, key, value)
    await db.commit()
    return ok({"variant_id": variant_id, "reorder_point": lvl.reorder_point, "reorder_qty": lvl.reorder_qty})


@router.get("/movements", response_model=ApiResponse[list[MovementOut]])
async def movements(
    db: DbSession, page: PageParams = Depends(), variant_id: int | None = None, type: str | None = None,
    _: User = Depends(READ),
) -> dict:
    stmt = select(StockMovement)
    if variant_id:
        stmt = stmt.where(StockMovement.variant_id == variant_id)
    if type:
        stmt = stmt.where(StockMovement.type == type)
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = (
        await db.execute(stmt.order_by(StockMovement.id.desc()).offset(page.offset).limit(page.limit))
    ).scalars()
    return paged([MovementOut.model_validate(r) for r in rows], page, total)


@task("inventory.notify_back_in_stock")
async def notify_back_in_stock(variant_id: int) -> None:
    async with SessionFactory() as db:
        variant = await db.get(ProductVariant, variant_id)
        if variant is None:
            return
        subs = (await db.execute(select(StockAlertSubscription).where(
            StockAlertSubscription.variant_id == variant_id, StockAlertSubscription.notified_at.is_(None)
        ))).scalars().all()
        url = f"{get_settings().storefront_url}/product/{variant.product.slug}"
        for sub in subs:
            if sub.phone:
                enqueue(
                    "notifications.send_sms", phone=sub.phone, template="back_in_stock", context={"url": url}
                )
            sub.notified_at = datetime.now(UTC)
        await db.commit()
