"""Returns and exchanges: customer request, admin review, refund, restock.

Policy (docs/01): panties are never returnable; defects must be reported within 3 days of delivery.
"""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import AppError, Conflict, NotFound
from app.modules.catalog.caching import invalidate_catalog_cache
from app.modules.catalog.models import Category, product_categories
from app.modules.inventory.service import adjust
from app.modules.notifications.service import notify_order_event
from app.modules.orders.models import Order, Refund, ReturnItem, ReturnRequest
from app.modules.orders.state import can_transition

RETURN_WINDOW_DAYS = 3
RETURN_STATUS_FLOW = {
    "requested": {"approved", "rejected"},
    "approved": {"received", "rejected"},
    "received": {"refunded", "rejected"},
    "refunded": {"completed"},
    "rejected": set(),
    "completed": set(),
}


async def _is_panty(db: AsyncSession, product_id: int) -> bool:
    stmt = (
        select(func.count())
        .select_from(product_categories.join(Category, Category.id == product_categories.c.category_id))
        .where(product_categories.c.product_id == product_id, Category.name_en.ilike("%panty%"))
    )
    return bool((await db.execute(stmt)).scalar_one())


def _within_window(order: Order) -> bool:
    delivered = next((s.delivered_at for s in order.shipments if s.delivered_at is not None), None)
    reference = delivered or order.updated_at or order.created_at
    if reference.tzinfo is None:
        reference = reference.replace(tzinfo=UTC)
    return datetime.now(UTC) - reference <= timedelta(days=RETURN_WINDOW_DAYS + 1)


async def create_request(
    db: AsyncSession,
    *,
    order: Order,
    user_id: int | None,
    type_: str,
    reason: str,
    description: str | None,
    lines: list[dict],
    evidence_urls: list[str],
) -> ReturnRequest:
    if order.status == "delivered" and not _within_window(order):
        raise AppError(
            f"Returns must be requested within {RETURN_WINDOW_DAYS} days of delivery",
            code="RETURN_WINDOW_PASSED",
        )
    if order.status not in ("delivered", "returned"):
        raise Conflict("Only delivered orders can have return requests", code="ORDER_NOT_DELIVERED")
    items = {i.id: i for i in order.items}
    if not lines:
        raise AppError("Select at least one item to return", code="RETURN_EMPTY")
    pending = [
        r
        for r in (
            await db.execute(
                select(ReturnRequest).where(
                    ReturnRequest.order_id == order.id,
                    ReturnRequest.status.in_(("requested", "approved", "received")),
                )
            )
        ).scalars()
    ]
    already = {ri.order_item_id for r in pending for ri in r.items}
    req = ReturnRequest(
        code="TMP",
        order_id=order.id,
        user_id=user_id,
        type=type_,
        reason=reason,
        description=description,
        status="requested",
        evidence_urls=evidence_urls,
    )
    db.add(req)
    await db.flush()
    req.code = f"SCR{100000 + req.id}"
    for line in lines:
        item = items.get(line["order_item_id"])
        if item is None:
            raise NotFound("Order item not found on this order")
        if item.id in already:
            raise Conflict("A request for this item is already open", code="RETURN_ALREADY_OPEN")
        if line["qty"] > item.qty:
            raise Conflict("Return quantity exceeds purchased quantity", code="RETURN_QTY_TOO_HIGH")
        if await _is_panty(db, item.product_id):
            raise AppError(
                "Panties cannot be returned or exchanged for hygiene reasons", code="NOT_RETURNABLE"
            )
        db.add(
            ReturnItem(
                return_request_id=req.id,
                order_item_id=item.id,
                qty=line["qty"],
                exchange_variant_id=line.get("exchange_variant_id"),
            )
        )
    await db.commit()
    await db.refresh(req)
    return req


async def admin_list(db: AsyncSession, status: str | None) -> list[ReturnRequest]:
    stmt = select(ReturnRequest).order_by(ReturnRequest.id.desc())
    if status:
        stmt = stmt.where(ReturnRequest.status == status)
    return list((await db.execute(stmt)).scalars())


async def _refund_amount(db: AsyncSession, order: Order, req: ReturnRequest) -> Decimal:
    items_by_id = {i.id: i for i in order.items}
    req_items = (
        (await db.execute(select(ReturnItem).where(ReturnItem.return_request_id == req.id))).scalars().all()
    )
    total = sum(
        (
            items_by_id[ri.order_item_id].line_total / items_by_id[ri.order_item_id].qty * ri.qty
            for ri in req_items
        ),
        Decimal("0"),
    )
    return total.quantize(Decimal("0.01"))


async def transition(
    db: AsyncSession,
    req: ReturnRequest,
    to: str,
    actor_id: int | None,
    note: str | None = None,
    refund_method: str = "bkash",
) -> ReturnRequest:
    if req.status == to:
        return req
    if to not in RETURN_STATUS_FLOW.get(req.status, set()):
        raise Conflict(f"Cannot move a return from '{req.status}' to '{to}'", code="BAD_RETURN_STATUS")
    order = await db.get(Order, req.order_id)
    old = req.status
    req.status = to
    if note is not None:
        req.resolution_note = note

    if to == "received":
        req_items = (
            (await db.execute(select(ReturnItem).where(ReturnItem.return_request_id == req.id)))
            .scalars()
            .all()
        )
        items_by_id = {i.id: i for i in order.items}
        for ri in req_items:
            item = items_by_id[ri.order_item_id]
            condition = ri.condition or "resellable"
            await adjust(
                db,
                ri.exchange_variant_id or item.variant_id,
                ri.qty,
                "return_restock" if condition == "resellable" else "damage",
                reason=f"Return {req.code}",
            )
            if condition != "resellable":
                ri.condition = "damaged"
        if can_transition(order.status, "returned"):
            from app.modules.orders import service as orders

            await orders.transition(
                db, order, "returned", "staff", actor_id, f"Return {req.code} received", stock_effects=False
            )

    if to == "refunded":
        amount = await _refund_amount(db, order, req)
        db.add(
            Refund(
                order_id=order.id,
                return_request_id=req.id,
                amount=amount,
                method=refund_method,
                status="completed",
                processed_by=actor_id,
                notes=note,
            )
        )
        if order.payment_status == "paid":
            order.payment_status = "refunded"

    record_audit(
        db,
        actor_id,
        "return_status",
        "return_request",
        req.code,
        before={"status": old},
        after={"status": to, "note": note},
    )
    await db.commit()
    if to == "received":
        await invalidate_catalog_cache()
    notify_order_event(order, "return_update", {"code": req.code, "status": to})
    await db.refresh(req)
    return req
