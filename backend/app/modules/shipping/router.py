"""Courier webhooks (signed) and admin shipment endpoints."""

import hmac
from datetime import datetime
from decimal import Decimal
from typing import Any, Literal

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.deps import DbSession, require_permissions
from app.core.errors import AppError, Unauthorized
from app.core.responses import ApiResponse, PageParams, ok, paged
from app.modules.orders.models import Order, Shipment
from app.modules.orders.schemas import ShipmentOut
from app.modules.shipping import service
from app.modules.users.models import User

webhook_router = APIRouter(prefix="/webhooks/couriers", tags=["webhooks"])
admin_router = APIRouter(prefix="/admin", tags=["admin-shipping"])


class BookIn(BaseModel):
    courier: Literal["steadfast", "manual"] = "steadfast"
    tracking_code: str | None = Field(None, max_length=60)


class BulkBookIn(BaseModel):
    codes: list[str] = Field(min_length=1, max_length=200)
    courier: Literal["steadfast", "manual"] = "steadfast"


class RemittanceItem(BaseModel):
    consignment_id: str = Field(max_length=60)
    amount: Decimal = Field(ge=0)
    reference: str | None = Field(None, max_length=60)


class RemittanceIn(BaseModel):
    items: list[RemittanceItem] = Field(min_length=1, max_length=2000)


class AdminShipmentRow(ShipmentOut):
    order_code: str
    remitted_at: datetime | None


def _verify_secret(authorization: str | None) -> None:
    expected = f"Bearer {get_settings().courier_webhook_secret}"
    if not authorization or not hmac.compare_digest(authorization, expected):
        raise Unauthorized("Invalid webhook signature")


@webhook_router.post("/{courier}", include_in_schema=False)
async def courier_webhook(
    courier: Literal["steadfast", "manual"],
    request: Request,
    db: DbSession,
    authorization: str | None = Header(None),
) -> dict:
    _verify_secret(authorization)
    payload: dict[str, Any] = await request.json()
    if payload.get("notification_type") not in (None, "delivery_status", "tracking_update"):
        return ok()
    consignment = str(payload.get("consignment_id") or "")
    status = str(payload.get("status") or payload.get("delivery_status") or "")
    if not consignment or not status:
        raise AppError("consignment_id and status are required", code="BAD_WEBHOOK")
    charge = payload.get("delivery_charge")
    await service.apply_courier_update(
        db,
        courier,
        service.CourierUpdate(
            consignment_id=consignment,
            courier_status=status.lower(),
            message=payload.get("tracking_message"),
            delivery_charge=Decimal(str(charge)) if charge is not None else None,
        ),
    )
    return ok()


@admin_router.post("/orders/{code}/shipments", response_model=ApiResponse[ShipmentOut], status_code=201)
async def book(
    code: str, body: BookIn, db: DbSession, user: User = Depends(require_permissions("shipping.write"))
) -> dict:
    return ok(
        ShipmentOut.model_validate(await service.book(db, code, body.courier, user.id, body.tracking_code))
    )


@admin_router.post("/shipments/bulk-book", response_model=ApiResponse[dict])
async def bulk_book(
    body: BulkBookIn, db: DbSession, user: User = Depends(require_permissions("shipping.write"))
) -> dict:
    booked, failed = [], {}
    for code in body.codes:
        try:
            await service.book(db, code, body.courier, user.id)
            booked.append(code)
        except AppError as exc:
            await db.rollback()
            failed[code] = exc.message
    return ok({"booked": booked, "failed": failed})


@admin_router.get("/shipments", response_model=ApiResponse[list[AdminShipmentRow]])
async def list_shipments(
    db: DbSession,
    page: PageParams = Depends(),
    status: str | None = None,
    courier: str | None = None,
    unremitted: bool = False,
    _: User = Depends(require_permissions("shipping.read")),
) -> dict:
    stmt = select(Shipment, Order.code).join(Order, Order.id == Shipment.order_id)
    if status:
        stmt = stmt.where(Shipment.status == status)
    if courier:
        stmt = stmt.where(Shipment.courier == courier)
    if unremitted:
        stmt = stmt.where(
            Shipment.status == "delivered", Shipment.remitted_at.is_(None), Shipment.cod_amount > 0
        )
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = (await db.execute(stmt.order_by(Shipment.id.desc()).offset(page.offset).limit(page.limit))).all()
    data = [
        AdminShipmentRow(
            **ShipmentOut.model_validate(s).model_dump(), order_code=code, remitted_at=s.remitted_at
        )
        for s, code in rows
    ]
    return paged(data, page, total)


@admin_router.post("/shipments/{shipment_id}/cancel", response_model=ApiResponse[ShipmentOut])
async def cancel(
    shipment_id: int, db: DbSession, user: User = Depends(require_permissions("shipping.write"))
) -> dict:
    return ok(ShipmentOut.model_validate(await service.cancel_shipment(db, shipment_id, user.id)))


@admin_router.post("/shipments/remittances", response_model=ApiResponse[dict])
async def remittance(
    body: RemittanceIn, db: DbSession, user: User = Depends(require_permissions("payments.write"))
) -> dict:
    lines = [service.RemittanceLine(i.consignment_id, i.amount, i.reference) for i in body.items]
    return ok(await service.reconcile_remittance(db, lines, user.id))
