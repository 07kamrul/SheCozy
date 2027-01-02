"""Coupon validation — the same rules run for cart preview and at order placement."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.modules.orders.models import Order
from app.modules.promotions.models import Coupon, CouponRedemption
from app.modules.promotions.pricing import whole_taka

ZERO = Decimal("0")
CENT = Decimal("0.01")


@dataclass(frozen=True)
class PricedLine:
    product_id: int
    category_ids: tuple[int, ...]
    line_total: Decimal


@dataclass(frozen=True)
class CouponResult:
    coupon: Coupon
    discount: Decimal
    line_discounts: tuple[Decimal, ...]  # the share of each line, in the order of the lines
    free_shipping: bool


def _eligible_amounts(coupon: Coupon, lines: list[PricedLine]) -> list[Decimal]:
    """What the coupon applies to in each line: all of it or nothing."""
    scope = set(coupon.scope_ids or [])

    def is_eligible(line: PricedLine) -> bool:
        if coupon.scope == "all":
            return True
        if coupon.scope == "products":
            return line.product_id in scope
        return bool(scope.intersection(line.category_ids))

    return [line.line_total if is_eligible(line) else ZERO for line in lines]


def split_discount(discount: Decimal, amounts: Sequence[Decimal]) -> tuple[Decimal, ...]:
    """Share a discount over amounts in proportion to them. The shares always add up to the discount."""
    total = sum(amounts, ZERO)
    if not total:
        return tuple(ZERO for _ in amounts)
    shares: list[Decimal] = []
    reached = given = ZERO
    for amount in amounts:
        reached += amount
        up_to_here = (discount * reached / total).quantize(CENT)
        shares.append(up_to_here - given)
        given = up_to_here
    return tuple(shares)


def _check_window(coupon: Coupon) -> None:
    now = datetime.now(UTC)
    if not coupon.is_active:
        raise AppError("This coupon is not valid", code="COUPON_INVALID")
    if coupon.starts_at and coupon.starts_at > now:
        raise AppError("This coupon is not active yet", code="COUPON_NOT_STARTED")
    if coupon.ends_at and coupon.ends_at <= now:
        raise AppError("This coupon has expired", code="COUPON_EXPIRED")


async def _check_usage(db: AsyncSession, coupon: Coupon, phone: str | None) -> None:
    if coupon.usage_limit is not None:
        used = (
            await db.execute(select(func.count()).where(CouponRedemption.coupon_id == coupon.id))
        ).scalar_one()
        if used >= coupon.usage_limit:
            raise AppError("This coupon has reached its usage limit", code="COUPON_LIMIT_REACHED")
    if phone and coupon.per_customer_limit is not None:
        mine = (
            await db.execute(
                select(func.count()).where(
                    CouponRedemption.coupon_id == coupon.id, CouponRedemption.phone == phone
                )
            )
        ).scalar_one()
        if mine >= coupon.per_customer_limit:
            raise AppError("You have already used this coupon", code="COUPON_ALREADY_USED")
    if phone and coupon.first_order_only:
        previous = (
            await db.execute(
                select(func.count()).where(Order.phone == phone, Order.status.notin_(("cancelled",)))
            )
        ).scalar_one()
        if previous:
            raise AppError("This coupon is for first orders only", code="FIRST_ORDER_ONLY")


def _discount_for(coupon: Coupon, eligible: Decimal) -> Decimal:
    if coupon.type == "percent":
        raw = eligible * coupon.value / Decimal("100")
        if coupon.max_discount_amount is not None:
            raw = min(raw, coupon.max_discount_amount)
        return whole_taka(raw)
    if coupon.type == "fixed":
        return min(coupon.value, eligible)
    return ZERO


async def evaluate_coupon(
    db: AsyncSession, code: str, lines: list[PricedLine], phone: str | None
) -> CouponResult:
    coupon = (await db.execute(select(Coupon).where(Coupon.code == code.strip()))).scalar_one_or_none()
    if coupon is None:
        raise AppError("This coupon code is not valid", code="COUPON_INVALID")
    _check_window(coupon)
    subtotal = sum((line.line_total for line in lines), ZERO)
    missing = coupon.min_order_amount - subtotal
    if missing > 0:
        raise AppError(
            f"Add items worth Tk {missing:,.0f} more to use this coupon",
            code="MIN_ORDER_NOT_MET",
            details={
                "min_order_amount": str(coupon.min_order_amount),
                "missing_amount": str(missing.quantize(CENT)),
            },
        )
    amounts = _eligible_amounts(coupon, lines)
    eligible = sum(amounts, ZERO)
    if eligible <= 0:
        raise AppError("This coupon does not apply to the items in your cart", code="COUPON_NOT_APPLICABLE")
    await _check_usage(db, coupon, phone)
    discount = _discount_for(coupon, eligible)
    return CouponResult(
        coupon=coupon,
        discount=discount,
        line_discounts=split_discount(discount, amounts),
        free_shipping=coupon.type == "free_shipping",
    )
