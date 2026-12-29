"""Payment endpoints: retries, COD fallback, gateway callbacks/IPN, admin payment tools."""

from datetime import datetime
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.deps import DbSession, require_permissions
from app.core.errors import AppError, NotFound
from app.core.responses import ApiResponse, PageParams, Schema, ok, paged
from app.core.security import normalize_phone
from app.modules.orders import service as orders
from app.modules.orders.models import Order, Payment
from app.modules.orders.schemas import PaymentAction
from app.modules.payments import service
from app.modules.users.models import User

router = APIRouter(prefix="/payments", tags=["payments"])
admin_router = APIRouter(prefix="/admin", tags=["admin-payments"])


class PhoneIn(BaseModel):
    phone: str = Field(min_length=10, max_length=16)


class ManualPaymentIn(BaseModel):
    method: Literal["bkash", "nagad", "cash", "bank", "cod_remittance"]
    amount: Decimal = Field(gt=0)
    txn_id: str | None = Field(None, max_length=120)


class AdminPaymentOut(Schema):
    id: int
    order_id: int
    method: str
    provider_ref: str | None
    provider_txn_id: str | None
    amount: Decimal
    status: str
    paid_at: datetime | None
    created_at: datetime


def _result_redirect(order: Order) -> RedirectResponse:
    base = get_settings().storefront_url.rstrip("/")
    if order.payment_status == "paid":
        return RedirectResponse(f"{base}/order/{order.code}/success", status_code=303)
    return RedirectResponse(f"{base}/payment/result?code={order.code}&status=failed", status_code=303)


async def _owned_order(db: DbSession, code: str, phone: str) -> Order:
    order = await orders.get_by_code(db, code, for_update=True)
    if order.phone != normalize_phone(phone):
        raise NotFound("Order not found")
    return order


@router.post("/{code}/initiate", response_model=ApiResponse[PaymentAction])
async def retry_payment(code: str, body: PhoneIn, db: DbSession) -> dict:
    return ok(await service.initiate(db, await _owned_order(db, code, body.phone)))


@router.post("/{code}/cod", response_model=ApiResponse[dict])
async def fallback_to_cod(code: str, body: PhoneIn, db: DbSession) -> dict:
    order = await service.switch_to_cod(db, await _owned_order(db, code, body.phone))
    return ok({"code": order.code, "payment_method": order.payment_method})


@router.get("/bkash/callback", include_in_schema=False)
async def bkash_callback(request: Request, db: DbSession) -> RedirectResponse:
    params = dict(request.query_params)
    payment_id = params.get("paymentID")
    payment = (
        (
            await db.execute(select(Payment).where(Payment.raw_response["provider_id"].astext == payment_id))
        ).scalar_one_or_none()
        if payment_id
        else None
    )
    if payment is None or payment.provider_ref is None:
        return RedirectResponse(
            f"{get_settings().storefront_url}/payment/result?status=unknown", status_code=303
        )
    return _result_redirect(await service.complete(db, payment.provider_ref, params))


@router.post("/sslcommerz/ipn", include_in_schema=False)
async def sslcommerz_ipn(request: Request, db: DbSession) -> dict:
    form = dict(await request.form())
    reference = str(form.get("tran_id", ""))
    if not reference:
        raise AppError("Missing transaction reference", code="BAD_IPN")
    await service.complete(db, reference, {k: str(v) for k, v in form.items()})
    return ok()


@router.api_route("/sslcommerz/{result}", methods=["GET", "POST"], include_in_schema=False)
async def sslcommerz_return(result: Literal["success", "fail", "cancel"], ref: str, request: Request,
                            db: DbSession) -> RedirectResponse:
    params = dict(request.query_params)
    if request.method == "POST":
        params.update({k: str(v) for k, v in (await request.form()).items()})
    if result != "success":
        params["status"] = "cancel" if result == "cancel" else "failed"
        params.pop("val_id", None)
    return _result_redirect(await service.complete(db, ref, params))


@router.get("/fake/{reference}/complete", include_in_schema=False)
async def fake_complete(reference: str, db: DbSession, result: str = "success") -> RedirectResponse:
    if get_settings().env not in ("local", "test"):
        raise NotFound("Not found")
    return _result_redirect(await service.complete(db, reference, {"result": result, "status": result}))


@admin_router.get("/payments", response_model=ApiResponse[list[AdminPaymentOut]])
async def list_payments(
    db: DbSession,
    page: PageParams = Depends(),
    status: str | None = None,
    method: str | None = None,
    _: User = Depends(require_permissions("payments.read")),
) -> dict:
    stmt = select(Payment)
    if status:
        stmt = stmt.where(Payment.status == status)
    if method:
        stmt = stmt.where(Payment.method == method)
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = (
        await db.execute(stmt.order_by(Payment.id.desc()).offset(page.offset).limit(page.limit))
    ).scalars()
    return paged([AdminPaymentOut.model_validate(p) for p in rows], page, total)


@admin_router.post("/orders/{code}/payments", response_model=ApiResponse[AdminPaymentOut], status_code=201)
async def record_payment(code: str, body: ManualPaymentIn, db: DbSession,
                         _: User = Depends(require_permissions("payments.write"))) -> dict:
    order = await orders.get_by_code(db, code, for_update=True)
    payment = await service.record_manual(db, order, body.method, body.amount, body.txn_id)
    return ok(AdminPaymentOut.model_validate(payment))
