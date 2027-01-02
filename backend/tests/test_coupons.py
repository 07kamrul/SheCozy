"""Coupon evaluation rules: validity window, minimums, scope, usage limits, discount maths."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest

from app.core.errors import AppError
from app.modules.promotions.coupons import PricedLine, evaluate_coupon, split_discount
from app.modules.promotions.models import Coupon, CouponRedemption
from tests.factories import make_catalog, make_locations
from tests.factories_extra import make_order

PHONE = "+8801711111111"
LINES = [
    PricedLine(product_id=1, category_ids=(10,), line_total=Decimal("600")),
    PricedLine(product_id=2, category_ids=(20,), line_total=Decimal("400")),
]


async def _coupon(db, **fields) -> Coupon:
    values = {"code": "SAVE", "type": "percent", "value": Decimal("10"), "per_customer_limit": None}
    coupon = Coupon(**{**values, **fields})
    db.add(coupon)
    await db.commit()
    return coupon


async def _expect_error(db, code: str, phone: str | None = PHONE, lines=LINES) -> None:
    with pytest.raises(AppError) as exc:
        await evaluate_coupon(db, "SAVE", lines, phone)
    assert exc.value.code == code


async def test_percent_coupon_discounts_whole_cart_and_trims_code(db):
    await _coupon(db)
    result = await evaluate_coupon(db, "  SAVE ", LINES, PHONE)
    assert result.discount == Decimal("100")
    assert result.free_shipping is False


async def test_percent_coupon_is_capped_by_max_discount(db):
    await _coupon(db, value=Decimal("50"), max_discount_amount=Decimal("120"))
    assert (await evaluate_coupon(db, "SAVE", LINES, PHONE)).discount == Decimal("120")


async def test_fixed_coupon_never_exceeds_eligible_total(db):
    await _coupon(db, type="fixed", value=Decimal("500"), scope="products", scope_ids=[2])
    assert (await evaluate_coupon(db, "SAVE", LINES, PHONE)).discount == Decimal("400")


async def test_free_shipping_coupon_gives_no_discount_but_flags_shipping(db):
    await _coupon(db, type="free_shipping", value=Decimal("0"))
    result = await evaluate_coupon(db, "SAVE", LINES, PHONE)
    assert result.discount == Decimal("0")
    assert result.free_shipping is True


async def test_category_scope_only_counts_matching_lines(db):
    await _coupon(db, scope="categories", scope_ids=[10])
    assert (await evaluate_coupon(db, "SAVE", LINES, PHONE)).discount == Decimal("60")


async def test_unknown_code_is_invalid(db):
    with pytest.raises(AppError) as exc:
        await evaluate_coupon(db, "NOPE", LINES, PHONE)
    assert exc.value.code == "COUPON_INVALID"


async def test_inactive_coupon_is_invalid(db):
    await _coupon(db, is_active=False)
    await _expect_error(db, "COUPON_INVALID")


async def test_future_coupon_is_not_started(db):
    await _coupon(db, starts_at=datetime.now(UTC) + timedelta(days=1))
    await _expect_error(db, "COUPON_NOT_STARTED")


async def test_past_coupon_is_expired(db):
    await _coupon(db, ends_at=datetime.now(UTC) - timedelta(minutes=1))
    await _expect_error(db, "COUPON_EXPIRED")


async def test_subtotal_below_minimum_is_rejected_with_amount(db):
    await _coupon(db, min_order_amount=Decimal("1500"))
    with pytest.raises(AppError) as exc:
        await evaluate_coupon(db, "SAVE", LINES, PHONE)
    assert exc.value.code == "MIN_ORDER_NOT_MET"
    assert "500" in exc.value.message
    assert exc.value.message_bn == "কুপনটি ব্যবহার করতে আরও ৳৫০০-এর পণ্য নিন।"


async def test_scope_with_no_matching_items_is_not_applicable(db):
    await _coupon(db, scope="products", scope_ids=[999])
    await _expect_error(db, "COUPON_NOT_APPLICABLE")


async def _redeem(db, coupon: Coupon, phone: str) -> None:
    cat = await make_catalog(db)
    order = await make_order(db, locations=await make_locations(db), variant=cat["variant"], phone=phone)
    db.add(CouponRedemption(coupon_id=coupon.id, order_id=order.id, phone=phone, discount_amount=1))
    await db.commit()


async def test_global_usage_limit_reached(db):
    coupon = await _coupon(db, usage_limit=1)
    await _redeem(db, coupon, "+8801999999999")
    await _expect_error(db, "COUPON_LIMIT_REACHED")


async def test_per_customer_limit_reached(db):
    coupon = await _coupon(db, per_customer_limit=1)
    await _redeem(db, coupon, PHONE)
    await _expect_error(db, "COUPON_ALREADY_USED")


async def test_first_order_only_rejects_returning_customer(db):
    cat = await make_catalog(db)
    await make_order(db, locations=await make_locations(db), variant=cat["variant"], phone=PHONE)
    await _coupon(db, first_order_only=True)
    await _expect_error(db, "FIRST_ORDER_ONLY")


async def test_customer_limits_are_skipped_without_a_phone(db):
    await _coupon(db, per_customer_limit=0, first_order_only=True)
    assert (await evaluate_coupon(db, "SAVE", LINES, None)).discount == Decimal("100")


@pytest.mark.parametrize(
    ("discount", "amounts", "shares"),
    [
        ("100", ("600", "400"), ("60.00", "40.00")),
        ("100", ("50", "50", "50"), ("33.33", "33.34", "33.33")),
        ("50", ("600", "0"), ("50.00", "0.00")),
        ("0", ("600", "400"), ("0.00", "0.00")),
        ("10", ("0", "0"), ("0", "0")),
        ("10", (), ()),
    ],
    ids=["in proportion", "rounded", "line without discount", "no discount", "free items", "no lines"],
)
def test_the_shares_of_a_discount_add_up(discount, amounts, shares):
    split = split_discount(Decimal(discount), [Decimal(amount) for amount in amounts])

    assert split == tuple(Decimal(share) for share in shares)
    assert sum(split) == (Decimal(discount) if any(map(Decimal, amounts)) else 0)
