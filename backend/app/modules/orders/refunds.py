"""What a return pays back: exactly what the customer paid for the pieces, without the delivery fee."""

from collections import Counter
from collections.abc import Collection, Sequence
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.orders.models import Order, Refund, ReturnItem, ReturnRequest
from app.modules.promotions.coupons import split_discount

ZERO = Decimal("0")
CENT = Decimal("0.01")
OPEN_STATUSES = frozenset({"requested", "approved", "received"})
REFUNDABLE = frozenset({"paid", "partially_refunded"})


async def _refunds(db: AsyncSession, order_ids: Collection[int]) -> Sequence[Refund]:
    return (await db.execute(select(Refund).where(Refund.order_id.in_(order_ids)))).scalars().all()


async def _refunded_pieces(db: AsyncSession, order_ids: Collection[int]) -> Counter[int]:
    """How many pieces of each order item were paid back before."""
    refunded = select(Refund.return_request_id).where(Refund.order_id.in_(order_ids))
    stmt = (
        select(ReturnItem.order_item_id, func.sum(ReturnItem.qty))
        .where(ReturnItem.return_request_id.in_(refunded))
        .group_by(ReturnItem.order_item_id)
    )
    return Counter({item_id: pieces for item_id, pieces in (await db.execute(stmt)).all()})


def _line_discounts(order: Order) -> Sequence[Decimal]:
    """The share of the coupon in each line. Old orders did not record it, so theirs is split evenly."""
    recorded = [item.discount for item in order.items if item.discount is not None]
    if len(recorded) == len(order.items):
        return recorded
    return split_discount(order.discount_total, [item.line_total for item in order.items])


def _part(paid: Decimal, pieces: int, of: int) -> Decimal:
    """What the first pieces of a line cost. The differences between such sums add up to the exact price."""
    return (paid * pieces / of).quantize(CENT, rounding=ROUND_HALF_UP)


def _paid_for_goods(order: Order) -> Decimal:
    goods = order.subtotal - order.discount_total
    if order.delivered_at is not None:
        return goods
    # The parcel never arrived, so nothing was collected at the door.
    return min(goods, sum((p.amount for p in order.payments if p.status == "succeeded"), ZERO))


def _expected(order: Order, request: ReturnRequest, paid_back: Decimal, refunded: Counter[int]) -> Decimal:
    """The price of the returned pieces, but never more than is left of what the customer paid."""
    asked: Counter[int] = Counter()
    for line in request.items:
        asked[line.order_item_id] += line.qty
    value = ZERO
    for item, discount in zip(order.items, _line_discounts(order), strict=True):
        paid, before = item.line_total - discount, refunded[item.id]
        value += _part(paid, before + asked[item.id], item.qty) - _part(paid, before, item.qty)
    return max(min(value, _paid_for_goods(order) - paid_back), ZERO)


async def refund_amounts(db: AsyncSession, requests: Sequence[ReturnRequest]) -> dict[int, Decimal | None]:
    """By request: what was paid back or, while it is open, what a refund would pay back now."""
    order_ids = {request.order_id for request in requests}
    found = (await db.execute(select(Order).where(Order.id.in_(order_ids)))).scalars()
    orders = {order.id: order for order in found}
    refunds, pieces = await _refunds(db, order_ids), await _refunded_pieces(db, order_ids)

    def amount(request: ReturnRequest) -> Decimal | None:
        paid = [refund.amount for refund in refunds if refund.return_request_id == request.id]
        if paid:
            return sum(paid, ZERO)
        if request.status not in OPEN_STATUSES:
            return None
        before = sum((r.amount for r in refunds if r.order_id == request.order_id), ZERO)
        return _expected(orders[request.order_id], request, before, pieces)

    return {request.id: amount(request) for request in requests}


async def pay_back(
    db: AsyncSession,
    order: Order,
    request: ReturnRequest,
    method: str,
    note: str | None,
    actor_id: int | None,
) -> Decimal:
    """Record the refund of a return. The caller holds the lock on the order, so nothing is paid twice."""
    before = sum((refund.amount for refund in await _refunds(db, {order.id})), ZERO)
    amount = _expected(order, request, before, await _refunded_pieces(db, {order.id}))
    if not amount:
        return amount
    db.add(
        Refund(
            order_id=order.id,
            return_request_id=request.id,
            amount=amount,
            method=method,
            status="completed",
            processed_by=actor_id,
            notes=note,
        )
    )
    if order.payment_status in REFUNDABLE:
        is_everything = before + amount >= _paid_for_goods(order)
        order.payment_status = "refunded" if is_everything else "partially_refunded"
    return amount
