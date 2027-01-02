"""Returns and exchanges: customer request, admin review, refund, restock.

Policy (docs/01): panties are never returnable; defects must be reported within 3 days of delivery.
"""

import re
import uuid
from collections import Counter
from collections.abc import Collection
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import AppError, Conflict, NotFound
from app.modules.catalog.caching import invalidate_catalog_cache
from app.modules.catalog.models import Category, ProductVariant, product_categories
from app.modules.inventory.models import StockMovement
from app.modules.inventory.service import adjust
from app.modules.notifications.service import notify_order_event
from app.modules.orders import refunds
from app.modules.orders import service as orders
from app.modules.orders.models import Order, OrderStatusHistory, ReturnItem, ReturnRequest
from app.modules.orders.notes import return_note
from app.modules.orders.state import can_transition

RETURN_WINDOW_DAYS = 3
# Panties and sets with one. The storefront says so on the product page, by the same words (returnable.ts).
NOT_RETURNABLE = r"pant(y|ies)|brief|thong|bikini|g-?string"
RETURN_STATUS_FLOW: dict[str, frozenset[str]] = {
    "requested": frozenset({"approved", "rejected"}),
    "approved": frozenset({"received", "rejected"}),
    "received": frozenset({"refunded", "rejected"}),
    "refunded": frozenset({"completed"}),
}
TAKEN_BACK = ("received", "refunded", "completed")
RECEIVED_NOTE = re.compile(r"Return SCR\d+ received")


# ---------- the request of a customer ----------


def _check_order(order: Order) -> None:
    """Only a parcel that arrived can come back, and only for some days. A refused return adds no days."""
    if order.status not in ("delivered", "returned") or order.delivered_at is None:
        raise Conflict("Only delivered orders can have return requests", code="ORDER_NOT_DELIVERED")
    if datetime.now(UTC) - order.delivered_at > timedelta(days=RETURN_WINDOW_DAYS + 1):
        raise AppError(
            f"Returns must be requested within {RETURN_WINDOW_DAYS} days of delivery",
            code="RETURN_WINDOW_PASSED",
            details={"days": RETURN_WINDOW_DAYS},
        )


async def _check_pieces(db: AsyncSession, order: Order, lines: list[dict[str, Any]]) -> None:
    """Every piece can come back once. The pieces of refused requests can be asked for again."""
    asked: Counter[int] = Counter()
    for line in lines:
        asked[line["order_item_id"]] += line["qty"]
    if not asked:
        raise AppError("Select at least one item to return", code="RETURN_EMPTY")
    bought = {item.id: item.qty for item in order.items}
    if asked.keys() - bought.keys():
        raise NotFound("Order item not found on this order")
    stmt = (
        select(ReturnItem.order_item_id, ReturnItem.qty, ReturnRequest.status)
        .join(ReturnRequest, ReturnRequest.id == ReturnItem.return_request_id)
        .where(ReturnRequest.order_id == order.id, ReturnRequest.status != "rejected")
    )
    for item_id, qty, status in (await db.execute(stmt)).all():
        if status in refunds.OPEN_STATUSES and item_id in asked:
            raise Conflict("A request for this item is already open", code="RETURN_ALREADY_OPEN")
        bought[item_id] -= qty
    if any(qty > bought[item_id] for item_id, qty in asked.items()):
        raise Conflict(
            "You can only return the pieces you bought, and each of them once", code="RETURN_QTY_TOO_HIGH"
        )


async def _check_hygiene(db: AsyncSession, product_ids: Collection[int]) -> None:
    names = (Category.name_en, Category.slug)
    stmt = (
        select(Category.id)
        .join(product_categories, product_categories.c.category_id == Category.id)
        .where(
            product_categories.c.product_id.in_(product_ids),
            or_(*(name.regexp_match(NOT_RETURNABLE, flags="i") for name in names)),
        )
        .limit(1)
    )
    if (await db.execute(stmt)).first() is not None:
        raise AppError(
            "Panties, and sets that include one, cannot be returned or exchanged for hygiene reasons",
            code="NOT_RETURNABLE",
        )


async def _check_wanted(db: AsyncSession, variant_ids: Collection[int]) -> None:
    stmt = select(func.count()).where(ProductVariant.id.in_(variant_ids))
    if (await db.execute(stmt)).scalar_one() < len(variant_ids):
        raise NotFound("The option you want instead does not exist")


async def create_request(
    db: AsyncSession,
    *,
    order: Order,
    user_id: int | None,
    type_: str,
    reason: str,
    description: str | None,
    lines: list[dict[str, Any]],
    evidence_urls: list[str],
) -> ReturnRequest:
    """Ask to send items back. The caller holds the lock on the order, so two taps make one request."""
    _check_order(order)
    await _check_pieces(db, order, lines)
    asked = {line["order_item_id"] for line in lines}
    await _check_hygiene(db, {item.product_id for item in order.items if item.id in asked})
    await _check_wanted(db, {line["exchange_variant_id"] for line in lines} - {None})
    request = ReturnRequest(
        code=f"TMP-{uuid.uuid4().hex[:12]}",
        order_id=order.id,
        user_id=user_id,
        type=type_,
        reason=reason,
        description=description,
        status="requested",
        evidence_urls=evidence_urls,
        items=[ReturnItem(**line) for line in lines],
    )
    db.add(request)
    await db.flush()
    request.code = f"SCR{100000 + request.id}"
    await db.commit()
    await db.refresh(request)
    return request


# ---------- the decisions of staff ----------


def _stock_reason(request: ReturnRequest) -> str:
    return f"Return {request.code}"


def _came_back_whole(order: Order) -> bool:
    """Whether staff marked the whole parcel as returned, which puts all of its pieces into stock."""
    entry = next((h for h in reversed(order.history) if h.to_status == "returned"), None)
    return order.status == "returned" and entry is not None and not RECEIVED_NOTE.fullmatch(entry.note or "")


async def _take_back(db: AsyncSession, request: ReturnRequest, order: Order, actor_id: int | None) -> None:
    """Put the pieces into stock again and mark the order as returned."""
    variants = {item.id: item.variant_id for item in order.items}
    lines = [] if _came_back_whole(order) else [i for i in request.items if i.condition != "damaged"]
    for line in sorted(lines, key=lambda i: variants[i.order_item_id]):  # locks the stock in the usual order
        await adjust(db, variants[line.order_item_id], line.qty, "return_restock", _stock_reason(request),
                     "return", request.code, None, actor_id)
    if can_transition(order.status, "returned"):
        note = return_note(request.code, "received")
        await orders.transition(
            db, order, "returned", "staff", actor_id, note, is_note_public=True, stock_effects=False
        )


async def _is_delivered_again(db: AsyncSession, request: ReturnRequest, order: Order) -> bool:
    """Whether the customer has the whole parcel again once this return is refused."""
    if order.status != "returned" or order.delivered_at is None or _came_back_whole(order):
        return False
    others = select(ReturnRequest.id).where(
        ReturnRequest.order_id == order.id,
        ReturnRequest.id != request.id,
        ReturnRequest.status.in_(TAKEN_BACK),
    )
    return (await db.execute(others.limit(1))).first() is None


async def _undo_receipt(db: AsyncSession, request: ReturnRequest, order: Order, actor_id: int | None) -> None:
    """The pieces go back to the customer: take out of stock what their receipt put in."""
    note = return_note(request.code, "rejected")
    received = (
        select(StockMovement.variant_id, func.sum(StockMovement.qty_delta))
        .where(StockMovement.reason == _stock_reason(request))
        .group_by(StockMovement.variant_id)
        .order_by(StockMovement.variant_id)
    )
    try:
        for variant_id, qty in (await db.execute(received)).all():
            await adjust(db, variant_id, -qty, "return_restock", note, "return", request.code, None, actor_id)
    except Conflict as exc:
        raise Conflict(
            "Pieces of this return have been sold again, so it can no longer be rejected",
            code="RETURN_RESOLD",
        ) from exc
    if await _is_delivered_again(db, request, order):
        # Not a step forward: the time of delivery and the sales count of the products stay as they were.
        order.history.append(OrderStatusHistory(from_status=order.status, to_status="delivered", note=note,
                                                is_note_public=True, actor_type="staff", actor_id=actor_id))
        order.status = "delivered"
        after = {"to": "delivered", "note": note}
        record_audit(db, actor_id, "order_status", "order", order.code, after=after)


def _next_steps(request: ReturnRequest) -> frozenset[str]:
    steps = RETURN_STATUS_FLOW.get(request.status, frozenset())
    if request.type == "exchange" and request.status == "received":
        return steps | {"completed"}  # the customer gets another piece instead of money
    return steps


async def _locked(db: AsyncSession, code: str) -> tuple[ReturnRequest, Order]:
    """A request and its order. Nobody else can change them until the step is saved."""
    stmt = select(ReturnRequest).where(ReturnRequest.code == code).with_for_update()
    request = (await db.execute(stmt)).scalar_one_or_none()
    if request is None:
        raise NotFound("Return request not found")
    order = select(Order).where(Order.id == request.order_id).with_for_update()
    return request, (await db.execute(order)).scalar_one()


async def transition(
    db: AsyncSession,
    code: str,
    to: str,
    actor_id: int | None,
    note: str | None = None,
    refund_method: str = "bkash",
) -> ReturnRequest:
    """Move a request one step on. A second click finds the step done and changes nothing."""
    request, order = await _locked(db, code)
    before = request.status
    if before == to:
        return request
    if to not in _next_steps(request):
        raise Conflict(f"Cannot move a return from '{before}' to '{to}'", code="BAD_RETURN_STATUS")
    after: dict[str, str | None] = {"status": to, "note": note}
    if to == "received":
        await _take_back(db, request, order, actor_id)
    elif to == "refunded":
        amount = await refunds.pay_back(db, order, request, refund_method, note, actor_id)
        after = {**after, "amount": str(amount), "method": refund_method}
    elif to == "rejected" and before == "received":
        await _undo_receipt(db, request, order, actor_id)
    request.status = to
    if note is not None:
        request.resolution_note = note
    record_audit(db, actor_id, "return_status", "return_request", request.code,
                 before={"status": before}, after=after)
    await db.commit()
    if "received" in (before, to):
        await invalidate_catalog_cache()  # the pieces came into stock or left it again
    notify_order_event(order, "return_update", {"code": request.code, "status": to})
    await db.refresh(request)
    return request
