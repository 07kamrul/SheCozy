"""Customer and admin endpoints for returns/exchanges."""

from collections.abc import Sequence
from datetime import datetime
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.core.deps import CurrentUser, DbSession, require_permissions
from app.core.errors import Forbidden, NotFound
from app.core.responses import ApiResponse, PageParams, Schema, ok, paged
from app.modules.orders import refunds, returns_service
from app.modules.orders.bangla import item_names
from app.modules.orders.models import Order, OrderItem, Refund, ReturnItem, ReturnRequest
from app.modules.orders.service import get_by_code
from app.modules.users.models import User

router = APIRouter(tags=["returns"])
admin_router = APIRouter(prefix="/admin/returns", tags=["admin-returns"])


class ReturnLineIn(BaseModel):
    order_item_id: int
    qty: int = Field(ge=1, le=10)
    exchange_variant_id: int | None = None


class ReturnRequestIn(BaseModel):
    type: Literal["return", "exchange"]
    reason: Literal["damaged", "wrong_item", "wrong_size", "other"]
    description: str | None = Field(None, max_length=1000)
    lines: list[ReturnLineIn] = Field(min_length=1, max_length=20)
    evidence_urls: list[str] = Field(default_factory=list, max_length=5)


class ReturnItemOut(Schema):
    order_item_id: int
    product_name: str
    product_name_bn: str | None
    variant_label: str
    variant_label_bn: str | None
    qty: int
    condition: str | None
    exchange_variant_id: int | None


class ReturnRequestOut(Schema):
    code: str
    order_code: str
    type: str
    reason: str
    status: str
    description: str | None
    resolution_note: str | None
    items: list[ReturnItemOut]
    created_at: datetime


class AdminReturnRequestOut(ReturnRequestOut):
    refund_amount: Decimal | None = Field(
        description="What was paid back or, while the request is open, what a refund would pay back now."
    )


class ReturnDecisionIn(BaseModel):
    to: Literal["approved", "rejected", "received", "refunded", "completed"]
    note: str | None = Field(None, max_length=500)
    refund_method: Literal["bkash", "sslcommerz", "cash"] = "bkash"


class RefundOut(Schema):
    id: int
    order_code: str
    amount: Decimal
    method: str
    status: str
    created_at: datetime


async def _out(db: DbSession, requests: Sequence[ReturnRequest]) -> list[ReturnRequestOut]:
    """Adds the order codes and item names, with the same few queries for any number of requests."""
    codes_stmt = select(Order.id, Order.code).where(Order.id.in_({r.order_id for r in requests}))
    codes = {row.id: row.code for row in await db.execute(codes_stmt)}
    item_ids = {item.order_item_id for request in requests for item in request.items}
    items = (await db.execute(select(OrderItem).where(OrderItem.id.in_(item_ids)))).scalars()
    bought = {item.id: item for item in items}
    bangla = await item_names(db, bought.values())

    def item_out(item: ReturnItem) -> ReturnItemOut:
        return ReturnItemOut(
            order_item_id=item.order_item_id,
            product_name=bought[item.order_item_id].product_name,
            product_name_bn=bangla[item.order_item_id].product,
            variant_label=bought[item.order_item_id].variant_label,
            variant_label_bn=bangla[item.order_item_id].option,
            qty=item.qty,
            condition=item.condition,
            exchange_variant_id=item.exchange_variant_id,
        )

    return [
        ReturnRequestOut.model_validate(
            {**r.__dict__, "order_code": codes[r.order_id], "items": [item_out(i) for i in r.items]}
        )
        for r in requests
    ]


async def _admin_out(db: DbSession, requests: Sequence[ReturnRequest]) -> list[AdminReturnRequestOut]:
    amounts = await refunds.refund_amounts(db, requests)
    return [
        AdminReturnRequestOut(**out.model_dump(), refund_amount=amounts[request.id])
        for request, out in zip(requests, await _out(db, requests), strict=True)
    ]


async def _request_by_code(db: DbSession, code: str) -> ReturnRequest:
    req = (await db.execute(select(ReturnRequest).where(ReturnRequest.code == code))).scalar_one_or_none()
    if req is None:
        raise NotFound("Return request not found")
    return req


@router.post("/me/orders/{code}/returns", response_model=ApiResponse[ReturnRequestOut], status_code=201)
async def request_return(code: str, body: ReturnRequestIn, db: DbSession, user: CurrentUser) -> dict:
    order = await get_by_code(db, code, for_update=True)
    if order.user_id != user.id and not (user.is_phone_verified and order.phone == user.phone):
        raise NotFound("Order not found")
    req = await returns_service.create_request(
        db,
        order=order,
        user_id=user.id,
        type_=body.type,
        reason=body.reason,
        description=body.description,
        evidence_urls=body.evidence_urls,
        lines=[line.model_dump() for line in body.lines],
    )
    return ok((await _out(db, [req]))[0])


@router.get("/me/returns", response_model=ApiResponse[list[ReturnRequestOut]])
async def my_returns(db: DbSession, user: CurrentUser, page: PageParams = Depends()) -> dict:
    stmt = select(ReturnRequest).where(ReturnRequest.user_id == user.id).order_by(ReturnRequest.id.desc())
    total = len(list((await db.execute(stmt)).scalars()))
    rows = (await db.execute(stmt.offset(page.offset).limit(page.limit))).scalars().all()
    return paged(await _out(db, rows), page, total)


@admin_router.get("", response_model=ApiResponse[list[AdminReturnRequestOut]])
async def list_requests(
    db: DbSession,
    status: str | None = None,
    page: PageParams = Depends(),
    _: User = Depends(require_permissions("returns.read")),
) -> dict:
    stmt = select(ReturnRequest).order_by(ReturnRequest.id.desc())
    if status:
        stmt = stmt.where(ReturnRequest.status == status)
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = (await db.execute(stmt.offset(page.offset).limit(page.limit))).scalars().all()
    return paged(await _admin_out(db, rows), page, total)


@admin_router.get("/refunds", response_model=ApiResponse[list[RefundOut]])
async def list_refunds(
    db: DbSession, page: PageParams = Depends(), _: User = Depends(require_permissions("returns.refund"))
) -> dict:

    stmt = select(Refund, Order.code).join(Order, Order.id == Refund.order_id).order_by(Refund.id.desc())
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = (await db.execute(stmt.offset(page.offset).limit(page.limit))).all()
    data = [RefundOut.model_validate({**r.__dict__, "order_code": code}) for r, code in rows]
    return paged(data, page, total)


@admin_router.get("/{code}", response_model=ApiResponse[AdminReturnRequestOut])
async def get_request(
    code: str, db: DbSession, _: User = Depends(require_permissions("returns.read"))
) -> dict:
    req = await _request_by_code(db, code)
    return ok((await _admin_out(db, [req]))[0])


@admin_router.post("/{code}/decision", response_model=ApiResponse[AdminReturnRequestOut])
async def decide(
    code: str,
    body: ReturnDecisionIn,
    db: DbSession,
    user: User = Depends(require_permissions("returns.write")),
) -> dict:
    if (
        body.to == "refunded"
        and not any(r.name == "super_admin" for r in user.roles)
        and "returns.refund" not in user.permission_codes
    ):
        raise Forbidden("Refunding requires the returns.refund permission")
    req = await returns_service.transition(db, code, body.to, user.id, body.note, body.refund_method)
    return ok((await _admin_out(db, [req]))[0])
