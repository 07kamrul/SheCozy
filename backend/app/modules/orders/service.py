"""Order lifecycle: status transitions with stock side effects, cancellation, tracking, listing."""

from datetime import UTC, date, datetime, time
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import AppError, Conflict, NotFound
from app.core.responses import PageParams
from app.core.security import mask_phone, normalize_phone
from app.modules.catalog.caching import invalidate_catalog_cache
from app.modules.catalog.models import Product
from app.modules.inventory import service as inventory
from app.modules.notifications.service import notify_order_event
from app.modules.orders.bangla import address_in_bangla, items_for_customer
from app.modules.orders.models import Order, OrderStatusHistory, Shipment
from app.modules.orders.schemas import AdminOrderRow, AdminOrderUpdate, OrderSummary, TrackOut
from app.modules.orders.state import CUSTOMER_CANCELLABLE, NOTIFY_ON, RESERVED_STATES, can_transition
from app.modules.shipping.fees import resolve_area

RESTOCKING_STATUSES = frozenset({"cancelled", "returned"})


def _lines(order: Order) -> list[inventory.StockLine]:
    return [inventory.StockLine(i.variant_id, i.qty) for i in order.items]


async def get_by_code(db: AsyncSession, code: str, for_update: bool = False) -> Order:
    stmt = select(Order).where(Order.code == code.upper())
    if for_update:
        stmt = stmt.with_for_update()
    order = (await db.execute(stmt)).scalar_one_or_none()
    if order is None:
        raise NotFound("Order not found")
    return order


async def _apply_stock_effects(db: AsyncSession, order: Order, target: str, actor_id: int | None) -> None:
    current = order.status
    if target == "cancelled" and current in RESERVED_STATES:
        await inventory.release(db, _lines(order))
    elif target == "shipped" and order.shipped_at is None:
        await inventory.commit_sale(db, _lines(order), order.code, actor_id)
    elif target == "returned":
        for line in _lines(order):
            await inventory.adjust(db, line.variant_id, line.qty, "return_restock", "Returned to sender",
                                   "order", order.code, None, actor_id)


async def _apply_timestamps(db: AsyncSession, order: Order, target: str) -> None:
    now = datetime.now(UTC)
    if target == "confirmed" and order.confirmed_at is None:
        order.confirmed_at = now
    elif target == "shipped" and order.shipped_at is None:
        order.shipped_at = now
    elif target == "delivered":
        order.delivered_at = now
        for item in order.items:
            product = await db.get(Product, item.product_id)
            if product:
                product.sold_count += item.qty
    elif target == "cancelled":
        order.cancelled_at = now


async def transition(
    db: AsyncSession,
    order: Order,
    target: str,
    actor_type: str,
    actor_id: int | None,
    note: str | None = None,
    *,
    is_note_public: bool = False,
    stock_effects: bool = True,
) -> Order:
    """Move an order to `target`, enforcing the state machine. Caller commits.

    The customer never reads the note, unless `is_note_public` says that it is meant for them.
    """
    if order.status == target:
        return order
    if not can_transition(order.status, target):
        raise Conflict(f"Cannot change order from '{order.status}' to '{target}'", code="INVALID_TRANSITION")
    if (
        target in ("confirmed", "processing")
        and order.payment_method != "cod"
        and order.payment_status != "paid"
    ):
        raise Conflict("Prepaid order is not paid yet", code="PAYMENT_PENDING")
    if stock_effects:
        await _apply_stock_effects(db, order, target, actor_id)
    await _apply_timestamps(db, order, target)
    if target == "cancelled":
        order.cancel_reason = note
    order.history.append(OrderStatusHistory(from_status=order.status, to_status=target, note=note,
                                            is_note_public=is_note_public, actor_type=actor_type,
                                            actor_id=actor_id))
    order.status = target
    if actor_type == "staff":
        record_audit(db, actor_id, "order_status", "order", order.code, after={"to": target, "note": note})
    return order


async def change_status(db: AsyncSession, code: str, target: str, actor_type: str, actor_id: int | None,
                        note: str | None = None, *, is_note_public: bool = False) -> Order:
    order = await get_by_code(db, code, for_update=True)
    await transition(db, order, target, actor_type, actor_id, note, is_note_public=is_note_public)
    await db.commit()
    if target in RESTOCKING_STATUSES:
        await invalidate_catalog_cache()
    if target in NOTIFY_ON:
        notify_order_event(order, NOTIFY_ON[target])
    return order


async def customer_cancel(db: AsyncSession, code: str, user_id: int, reason: str) -> Order:
    order = await get_by_code(db, code, for_update=True)
    if order.user_id != user_id:
        raise NotFound("Order not found")
    if order.status not in CUSTOMER_CANCELLABLE:
        raise Conflict("This order can no longer be cancelled online. Please call our hotline.",
                       code="NOT_CANCELLABLE")
    if order.payment_status == "paid":
        raise Conflict(
            "Paid orders are cancelled by our support team so we can refund you.", code="PAID_ORDER"
        )
    return await change_status(db, code, "cancelled", "customer", user_id, reason, is_note_public=True)


async def track(db: AsyncSession, code: str, phone_raw: str) -> TrackOut:
    order = await get_by_code(db, code)
    if order.phone != normalize_phone(phone_raw):
        raise NotFound("No order matches this code and phone number")
    address_bn = await address_in_bangla(db, order)
    return TrackOut(
        code=order.code,
        status=order.status,
        payment_status=order.payment_status,
        created_at=order.created_at,
        grand_total=order.grand_total,
        items=await items_for_customer(db, order),
        history=order.history,
        shipments=order.shipments,
        address_hint=_address_hint(order.address_text, order.phone),
        address_hint_bn=_address_hint(address_bn, order.phone) if address_bn else None,
    )


def _address_hint(address: str, phone: str) -> str:
    """The district and the end of the phone number: enough to know the order by, not to find anybody."""
    district = address.split(",")[-2].strip() if "," in address else ""
    return f"{district} · {mask_phone(phone)}"


async def list_for_user(db: AsyncSession, user_id: int, page: PageParams) -> tuple[list[OrderSummary], int]:
    base = select(Order).where(Order.user_id == user_id)
    total = (await db.execute(select(func.count()).select_from(base.subquery()))).scalar_one()
    rows = (
        (await db.execute(base.order_by(Order.id.desc()).offset(page.offset).limit(page.limit)))
        .scalars()
        .all()
    )
    return [
        OrderSummary(
            code=o.code,
            status=o.status,
            payment_status=o.payment_status,
            payment_method=o.payment_method,
            grand_total=o.grand_total,
            item_count=sum(i.qty for i in o.items),
            first_image=o.items[0].image_url if o.items else None,
            created_at=o.created_at,
        )
        for o in rows
    ], total


def _admin_filters(status: str | None, q: str | None, date_from: date | None, date_to: date | None,
                   source: str | None, payment_method: str | None, high_risk: bool) -> list[Any]:
    clauses: list[Any] = []
    if status:
        clauses.append(Order.status == status)
    if q:
        term = q.strip()
        digits = "".join(ch for ch in term if ch.isdigit())
        options = [Order.code.ilike(f"%{term}%"), Order.customer_name.ilike(f"%{term}%")]
        if len(digits) >= 4:
            options.append(Order.phone.like(f"%{digits[-10:]}%"))
        clauses.append(or_(*options))
    if date_from:
        clauses.append(Order.created_at >= datetime.combine(date_from, time.min, UTC))
    if date_to:
        clauses.append(Order.created_at <= datetime.combine(date_to, time.max, UTC))
    if source:
        clauses.append(Order.source == source)
    if payment_method:
        clauses.append(Order.payment_method == payment_method)
    if high_risk:
        clauses.append(Order.risk_score >= 60)
    return clauses


async def admin_list(
    db: AsyncSession, page: PageParams, can_view_phone: bool, **filters: Any
) -> tuple[list[AdminOrderRow], int]:
    stmt = select(Order).where(*_admin_filters(**filters))
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = (
        (await db.execute(stmt.order_by(Order.id.desc()).offset(page.offset).limit(page.limit)))
        .scalars()
        .all()
    )
    return [
        AdminOrderRow(
            id=o.id,
            code=o.code,
            created_at=o.created_at,
            customer_name=o.customer_name,
            phone=o.phone if can_view_phone else mask_phone(o.phone),
            item_count=sum(i.qty for i in o.items),
            grand_total=o.grand_total,
            status=o.status,
            payment_method=o.payment_method,
            payment_status=o.payment_status,
            source=o.source,
            risk_score=o.risk_score,
            courier=o.shipments[-1].courier if o.shipments else None,
        )
        for o in rows
    ], total


async def admin_update(db: AsyncSession, code: str, body: AdminOrderUpdate, actor_id: int) -> Order:
    order = await get_by_code(db, code, for_update=True)
    changes = body.model_dump(exclude_unset=True)
    address_fields = {"address_line", "area_id", "landmark"}
    if address_fields & changes.keys() and order.status not in RESERVED_STATES:
        raise Conflict("Address cannot be changed after the order is shipped", code="ORDER_SHIPPED")
    if "area_id" in changes:
        area = await resolve_area(db, changes["area_id"])
        if area.zone.id != order.shipping_zone_id:
            raise AppError(
                "New area is in a different delivery zone; re-create the order", code="ZONE_CHANGED"
            )
    for key, value in changes.items():
        setattr(order, key, value)
    if address_fields & changes.keys():
        area = await resolve_area(db, order.area_id)
        order.address_text = f"{order.address_line}, {area.address_suffix}"
    record_audit(
        db, actor_id, "order_update", "order", code, after=body.model_dump(mode="json", exclude_unset=True)
    )
    await db.commit()
    return order


async def latest_shipment(order: Order) -> Shipment | None:
    return order.shipments[-1] if order.shipments else None
