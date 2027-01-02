"""Payment orchestration: initiate, verify callbacks idempotently, expire unpaid orders."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

import structlog
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import get_settings
from app.core.db import SessionFactory
from app.core.errors import AppError, Conflict, NotFound, ProviderError
from app.core.tasks import task
from app.modules.notifications.service import notify_order_event
from app.modules.orders import service as orders
from app.modules.orders.models import Order, Payment
from app.modules.orders.notes import NOT_PAID_IN_TIME, paid_via
from app.modules.orders.schemas import PaymentAction
from app.modules.payments.providers import InitContext, VerifyResult, provider_for

log = structlog.get_logger()


async def initiate(db: AsyncSession, order: Order) -> PaymentAction:
    if order.payment_method == "cod":
        raise AppError("Cash on delivery orders do not need online payment", code="COD_ORDER")
    if order.payment_status == "paid":
        raise Conflict("This order is already paid", code="ALREADY_PAID")
    if order.status not in ("pending", "on_hold"):
        raise Conflict("This order can no longer be paid online", code="NOT_PAYABLE")
    amount = order.amount_due
    payment = Payment(order_id=order.id, method=order.payment_method, amount=amount,
                      status="initiated", provider_ref=uuid.uuid4().hex)
    db.add(payment)
    await db.flush()
    ctx = InitContext(reference=payment.provider_ref or "", order_code=order.code, amount=amount,
                      customer_name=order.customer_name, phone=order.phone, email=order.email,
                      address=order.address_text)
    url, provider_id = await provider_for(order.payment_method).initiate(ctx)
    payment.raw_response = {"provider_id": provider_id}
    await db.commit()
    return PaymentAction(type="redirect", url=url)


async def _payment_by_ref(db: AsyncSession, reference: str) -> Payment:
    payment = (
        await db.execute(select(Payment).where(Payment.provider_ref == reference).with_for_update())
    ).scalar_one_or_none()
    if payment is None:
        raise NotFound("Payment not found")
    return payment


async def _mark_success(db: AsyncSession, payment: Payment, order: Order, result: VerifyResult) -> None:
    if result.amount is not None and result.amount < payment.amount:
        payment.status, payment.raw_response = (
            "failed",
            {**(payment.raw_response or {}), "amount_mismatch": True},
        )
        log.warning("payment_amount_mismatch", order=order.code)
        return
    payment.status, payment.provider_txn_id, payment.paid_at = "succeeded", result.txn_id, datetime.now(UTC)
    payment.raw_response = {**(payment.raw_response or {}), "verify": result.raw}
    order.payment_status = "paid"
    if order.status == "pending":
        note = paid_via(payment.method)
        await orders.transition(db, order, "confirmed", "system", None, note, is_note_public=True)


async def complete(db: AsyncSession, reference: str, params: dict[str, Any]) -> Order:
    """Verify a gateway callback/IPN. Safe to call repeatedly for the same payment.

    When the gateway cannot be asked, nothing changes and the ProviderError names the order.
    """
    payment = await _payment_by_ref(db, reference)
    order = await db.get(Order, payment.order_id)
    if order is None:
        raise NotFound("Order not found")
    if payment.status == "succeeded":
        return order
    provider_id = (payment.raw_response or {}).get("provider_id")
    try:
        result = await provider_for(payment.method).verify(reference, provider_id, params)
    except ProviderError as exc:
        raise ProviderError(exc.message, details={"order_code": order.code}) from exc
    if result.success:
        await _mark_success(db, payment, order, result)
    else:
        payment.status = "failed" if params.get("status") != "cancel" else "cancelled"
        order.payment_status = "failed"
    try:
        await db.commit()
    except IntegrityError:  # duplicate txn id from a concurrent IPN — the other request won
        await db.rollback()
        return await orders.get_by_code(db, order.code)
    if order.payment_status == "paid":
        notify_order_event(order, "order_placed")
    return order


async def record_manual(
    db: AsyncSession, order: Order, method: str, amount: Decimal, txn_id: str | None, actor_id: int
) -> Payment:
    payment = Payment(
        order_id=order.id,
        method=method,
        amount=amount,
        status="succeeded",
        provider_txn_id=txn_id,
        paid_at=datetime.now(UTC),
        provider_ref=f"manual-{uuid.uuid4().hex[:10]}",
    )
    db.add(payment)
    paid = sum((p.amount for p in order.payments if p.status == "succeeded"), Decimal("0")) + amount
    order.payment_status = "paid" if paid >= order.grand_total else "partially_paid"
    after = {"method": method, "amount": str(amount), "txn_id": txn_id}
    record_audit(db, actor_id, "payment_record", "order", order.code, after=after)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise Conflict("This transaction ID is already recorded", code="DUPLICATE_TXN") from exc
    return payment


@task("payments.expire_unpaid")
async def expire_unpaid() -> None:
    """Cancel prepaid orders left unpaid past the reservation window, releasing stock."""
    cutoff = datetime.now(UTC) - timedelta(minutes=get_settings().unpaid_reservation_minutes)
    async with SessionFactory() as db:
        stale = (await db.execute(select(Order).where(
            Order.payment_method != "cod", Order.payment_status.in_(("pending", "failed")),
            Order.status == "pending", Order.created_at < cutoff,
        ))).scalars().all()
        for order in stale:
            await orders.transition(
                db, order, "cancelled", "system", None, NOT_PAID_IN_TIME, is_note_public=True
            )
        await db.commit()
        log.info("expired_unpaid_orders", count=len(stale))
