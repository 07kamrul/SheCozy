"""Checkout: quote and order placement (idempotent, stock-reserving, risk-checked)."""

import uuid
from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError, Conflict, Forbidden, TooManyRequests
from app.core.security import normalize_phone
from app.modules.auth.service import checkout_otp_phone
from app.modules.cart import service as cart_service
from app.modules.cart.models import Cart, CartItem
from app.modules.catalog.models import ProductVariant
from app.modules.inventory import service as inventory
from app.modules.notifications.service import notify_order_event
from app.modules.orders import risk
from app.modules.orders.models import CustomerBlocklist, Order, OrderItem, OrderStatusHistory
from app.modules.orders.schemas import AddressIn, CustomerIn, LineIn, PaymentAction, QuoteOut
from app.modules.orders.state import RESERVED_STATES
from app.modules.payments import service as payments
from app.modules.payments.providers import provider_for
from app.modules.promotions.coupons import evaluate_coupon
from app.modules.promotions.models import CouponRedemption
from app.modules.shipping.fees import AreaInfo, delivery_fee, resolve_area
from app.modules.users.models import User

ZERO = Decimal("0")
CUSTOMER_SOURCES = frozenset({"web", "app"})  # placed by the shopper; every other source is staff


@dataclass(frozen=True)
class Totals:
    lines: list[cart_service.CartLineOut]
    line_discounts: tuple[Decimal, ...]
    subtotal: Decimal
    discount: Decimal
    shipping_fee: Decimal
    grand_total: Decimal
    coupon_code: str | None
    coupon_error: str | None
    coupon_error_bn: str | None
    coupon_id: int | None
    area: AreaInfo
    weight: int


async def _items_for(db: AsyncSession, cart: Cart | None, explicit: list[LineIn] | None) -> list[CartItem]:
    if explicit:
        items = []
        for line in explicit:
            variant = await db.get(ProductVariant, line.variant_id)
            if variant is None:
                raise AppError("A selected product option no longer exists", code="ITEM_UNAVAILABLE")
            items.append(CartItem(variant_id=variant.id, qty=line.qty, variant=variant))
        return items
    if cart is None or not cart.items:
        raise AppError("Your cart is empty", code="CART_EMPTY")
    return list(cart.items)


async def compute_totals(
    db: AsyncSession, items: list[CartItem], area_id: int, coupon_code: str | None, phone: str | None,
    strict_coupon: bool,
) -> Totals:
    priced = await cart_service.price_lines(db, items)
    subtotal = sum((line.line_total for line in priced.lines), ZERO)
    discount, free_ship, coupon_id = ZERO, False, None
    coupon_error, coupon_error_bn = None, None
    line_discounts = tuple(ZERO for _ in priced.lines)
    if coupon_code:
        try:
            result = await evaluate_coupon(db, coupon_code, priced.priced, phone)
            discount, free_ship, coupon_id = result.discount, result.free_shipping, result.coupon.id
            line_discounts = result.line_discounts
        except AppError as exc:
            if strict_coupon:
                raise
            coupon_error, coupon_error_bn, coupon_code = exc.message, exc.message_bn, None
    area = await resolve_area(db, area_id)
    weight = sum(i.variant.weight_grams * i.qty for i in items)
    fee = delivery_fee(area.zone, subtotal - discount, weight, free_ship)
    return Totals(lines=priced.lines, line_discounts=line_discounts, subtotal=subtotal, discount=discount,
                  shipping_fee=fee, grand_total=subtotal - discount + fee, coupon_code=coupon_code,
                  coupon_error=coupon_error, coupon_error_bn=coupon_error_bn, coupon_id=coupon_id, area=area,
                  weight=weight)


def otp_required(payment_method: str, grand_total: Decimal, phone: str | None, user: User | None) -> bool:
    if payment_method != "cod":
        return False
    if user is not None and user.is_phone_verified and phone and user.phone == phone:
        return False
    return grand_total >= Decimal(get_settings().cod_otp_threshold)


async def require_verified_phone(
    payment_method: str, grand_total: Decimal, phone: str, user: User | None, otp_token: str | None
) -> None:
    if not otp_required(payment_method, grand_total, phone, user):
        return
    if await checkout_otp_phone(otp_token) != phone:
        raise Forbidden("Please verify your phone number to place this order", code="OTP_REQUIRED",
                        details={"phone": phone})


async def quote(
    db: AsyncSession, cart: Cart | None, user: User | None, area_id: int, payment_method: str,
    phone_raw: str | None, coupon_code: str | None, buy_now: LineIn | None = None,
    explicit_lines: list[LineIn] | None = None,
) -> QuoteOut:
    phone = normalize_phone(phone_raw) if phone_raw else (user.phone if user else None)
    lines = explicit_lines if explicit_lines else ([buy_now] if buy_now else None)
    items = await _items_for(db, cart, lines)
    code = coupon_code or (cart.coupon_code if cart and not lines else None)
    t = await compute_totals(db, items, area_id, code, phone, strict_coupon=False)
    return QuoteOut(
        subtotal=t.subtotal,
        discount_total=t.discount,
        shipping_fee=t.shipping_fee,
        grand_total=t.grand_total,
        coupon_code=t.coupon_code,
        coupon_error=t.coupon_error,
        coupon_error_bn=t.coupon_error_bn,
        zone=t.area.zone.name,
        est_days_min=t.area.zone.est_days_min,
        est_days_max=t.area.zone.est_days_max,
        requires_otp=otp_required(payment_method, t.grand_total, phone, user),
    )


@dataclass(frozen=True)
class PlaceCommand:
    customer: CustomerIn
    address: AddressIn
    payment_method: str
    note: str | None
    coupon_code: str | None
    lines: list[LineIn] | None
    source: str
    idempotency_key: str | None
    otp_token: str | None
    affiliate_code: str | None
    ip: str | None
    skip_otp: bool = False


async def _guard_customer(db: AsyncSession, phone: str) -> None:
    if (await db.execute(select(CustomerBlocklist.id).where(CustomerBlocklist.phone == phone))).first():
        raise Forbidden("We could not place this order. Please contact our hotline.", code="CUSTOMER_BLOCKED")
    from datetime import UTC, datetime, timedelta

    hour_ago = datetime.now(UTC) - timedelta(hours=1)
    recent = (
        await db.execute(select(func.count()).where(Order.phone == phone, Order.created_at >= hour_ago))
    ).scalar_one()
    if recent >= get_settings().max_orders_per_phone_per_hour:
        raise TooManyRequests(
            "Too many orders from this number. Please call our hotline.", code="TOO_MANY_ORDERS"
        )


async def _affiliate_id(db: AsyncSession, code: str | None) -> int | None:
    if not code:
        return None
    return (
        await db.execute(select(User.id).where(User.affiliate_code == code.strip().upper()))
    ).scalar_one_or_none()


def _build_order(
    cmd: PlaceCommand, phone: str, t: Totals, user: User | None, assessment: risk.RiskAssessment
) -> Order:
    order = Order(
        code=f"TMP-{uuid.uuid4().hex[:12]}",
        user_id=user.id if user else None,
        customer_name=cmd.customer.name.strip(),
        phone=phone,
        email=cmd.customer.email,
        area_id=t.area.area.id,
        shipping_zone_id=t.area.zone.id,
        address_line=cmd.address.address_line.strip(),
        landmark=cmd.address.landmark,
        address_text=f"{cmd.address.address_line.strip()}, {t.area.address_suffix}",
        status="pending",
        payment_status="unpaid" if cmd.payment_method == "cod" else "pending",
        payment_method=cmd.payment_method,
        source=cmd.source,
        subtotal=t.subtotal,
        discount_total=t.discount,
        shipping_fee=t.shipping_fee,
        grand_total=t.grand_total,
        coupon_code=t.coupon_code,
        customer_note=cmd.note,
        risk_score=assessment.score,
        risk_reasons=list(assessment.reasons),
        idempotency_key=cmd.idempotency_key,
        ip=cmd.ip,
    )
    order.items = [
        _order_item(line, discount) for line, discount in zip(t.lines, t.line_discounts, strict=True)
    ]
    order.history = [
        OrderStatusHistory(
            to_status="pending",
            actor_type="customer" if cmd.source in CUSTOMER_SOURCES else "staff",
            note=f"Order placed via {cmd.source}",
        )
    ]
    order.payments, order.shipments = [], []
    if assessment.level == "high" and cmd.payment_method == "cod":
        hold(order)
    return order


def _order_item(line: cart_service.CartLineOut, discount: Decimal) -> OrderItem:
    return OrderItem(
        variant_id=line.variant_id,
        product_id=line.product_id,
        product_name=line.product_name,
        product_slug=line.product_slug,
        variant_label=line.variant_label,
        sku=line.sku,
        image_url=line.image_url,
        unit_price=line.unit_price,
        qty=line.qty,
        line_total=line.line_total,
        discount=discount,
    )


def hold(order: Order) -> None:
    order.status = "on_hold"
    order.history.append(
        OrderStatusHistory(
            from_status="pending",
            to_status="on_hold",
            note="High risk: verify before confirming",
            actor_type="system",
        )
    )


def _quantities(lines: Iterable[LineIn | OrderItem]) -> Counter[int]:
    total: Counter[int] = Counter()
    for line in lines:
        total[line.variant_id] += line.qty
    return total


def _coupon_key(code: str | None) -> str:
    return (code or "").strip().casefold()


def _is_same_coupon(placed: Order, cmd: PlaceCommand) -> bool:
    asked = _coupon_key(cmd.coupon_code)
    if not asked and cmd.lines is None:
        return True  # the first request may have used the coupon of the bag
    return asked == _coupon_key(placed.coupon_code)


def _is_same_order(placed: Order, cmd: PlaceCommand) -> bool:
    """Whether a request asks for exactly what its key ordered before.

    A retry from the bag names no items: the first request took them from the bag and emptied it.
    """
    return (
        placed.phone == normalize_phone(cmd.customer.phone)
        and placed.customer_name == cmd.customer.name.strip()
        and placed.email == cmd.customer.email
        and placed.area_id == cmd.address.area_id
        and placed.address_line == cmd.address.address_line.strip()
        and placed.landmark == cmd.address.landmark
        and placed.payment_method == cmd.payment_method
        and placed.customer_note == cmd.note
        and _is_same_coupon(placed, cmd)
        and (cmd.lines is None or _quantities(placed.items) == _quantities(cmd.lines))
    )


def _saved_order(order: Order) -> dict[str, Any]:
    """What a client needs to go on with an order that is saved although its request was refused or failed.

    An app with a bag of its own takes out the items that are ordered, and keeps what was added since.
    """
    return {
        "order_code": order.code,
        "status": order.status,
        "payment_method": order.payment_method,
        "payment_status": order.payment_status,
        "items": [{"variant_id": item.variant_id, "qty": item.qty} for item in order.items],
    }


async def _already_placed(db: AsyncSession, cmd: PlaceCommand) -> Order | None:
    """The order that this key placed before.

    The same key for another order is refused, not mixed up. So is one whose order was cancelled or sent
    meanwhile: returning that order would tell the shopper that a new parcel is on its way.
    """
    if not cmd.idempotency_key:
        return None
    stmt = select(Order).where(Order.idempotency_key == cmd.idempotency_key)
    placed = (await db.execute(stmt)).scalar_one_or_none()
    if placed is None:
        return None
    if placed.status == "cancelled":
        raise Conflict(
            f"Your order {placed.code} was cancelled. Please order again if you still want these items.",
            code="ORDER_CANCELLED",
            details=_saved_order(placed),
        )
    if placed.status not in RESERVED_STATES:
        raise Conflict(
            f"Your order {placed.code} was already sent. Please order again if you want the same once more.",
            code="ORDER_ALREADY_SENT",
            details=_saved_order(placed),
        )
    if not _is_same_order(placed, cmd):
        raise Conflict(
            f"Your order {placed.code} has already been placed. Please contact us if you want to change it.",
            code="ORDER_ALREADY_PLACED",
            details=_saved_order(placed),
        )
    return placed


async def place_order(db: AsyncSession, cmd: PlaceCommand, cart: Cart | None, user: User | None) -> Order:
    """Place an order, once per key: the same request again gets the order that is already there."""
    if (existing := await _already_placed(db, cmd)) is not None:
        return existing
    try:
        return await _place_new(db, cmd, cart, user)
    except (AppError, IntegrityError):
        # A second request with this key may have been faster, and have taken the last piece or the bag.
        await db.rollback()
        if (existing := await _already_placed(db, cmd)) is not None:
            return existing
        raise


async def start_payment(db: AsyncSession, order: Order) -> PaymentAction | None:
    """Where to pay a new order, or None when nothing is paid online.

    The order is saved by now. So when the payment cannot start, the error names it, and the shopper can pay
    it later or switch to cash instead of ordering again.
    """
    if order.payment_method == "cod" or order.payment_status == "paid":
        return None
    saved = _saved_order(order)
    try:
        return await payments.initiate(db, order)
    except AppError as exc:
        raise type(exc)(exc.message, exc.code, {**exc.details, **saved}) from exc


def _require_way_to_pay(cmd: PlaceCommand) -> None:
    """A shopper pays online right after ordering, so that must work. Staff record payments by hand."""
    if cmd.source in CUSTOMER_SOURCES and cmd.payment_method != "cod":
        provider_for(cmd.payment_method)


async def _sellable_items(db: AsyncSession, cart: Cart | None, lines: list[LineIn] | None) -> list[CartItem]:
    items = await _items_for(db, cart, lines)
    if any(not i.variant.is_active or i.variant.product.status != "active" for i in items):
        raise AppError(
            "Some items are no longer available. Please review your cart.", code="ITEM_UNAVAILABLE"
        )
    return items


async def _place_new(db: AsyncSession, cmd: PlaceCommand, cart: Cart | None, user: User | None) -> Order:
    _require_way_to_pay(cmd)
    phone = normalize_phone(cmd.customer.phone)
    await _guard_customer(db, phone)
    items = await _sellable_items(db, cart, cmd.lines)
    code = cmd.coupon_code or (cart.coupon_code if cart and not cmd.lines else None)
    t = await compute_totals(db, items, cmd.address.area_id, code, phone, strict_coupon=True)
    if not cmd.skip_otp:
        await require_verified_phone(cmd.payment_method, t.grand_total, phone, user, cmd.otp_token)
    assessment = await risk.assess(db, phone, t.area.zone.code, t.grand_total, cmd.payment_method, cmd.ip)
    order = _build_order(cmd, phone, t, user, assessment)
    order.affiliate_user_id = await _affiliate_id(db, cmd.affiliate_code)
    costs = {i.variant_id: i.variant.cost_price for i in items}
    for item in order.items:
        item.unit_cost = costs[item.variant_id]
    await inventory.reserve(db, [inventory.StockLine(i.variant_id, i.qty) for i in items])
    db.add(order)
    await db.flush()
    order.code = f"SC{100000 + order.id}"
    if t.coupon_id:
        db.add(
            CouponRedemption(
                coupon_id=t.coupon_id, order_id=order.id, phone=phone, discount_amount=t.discount
            )
        )
    if cart is not None and not cmd.lines:
        await cart_service.clear(db, cart)
    await db.commit()
    if cmd.payment_method == "cod":
        notify_order_event(order, "order_placed")
    return order
