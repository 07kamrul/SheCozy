"""POST /payments/{code}/cod: changing to cash asks for the same proof as ordering with cash."""

from decimal import Decimal

import pytest

from app.core.cache import cache
from app.core.config import get_settings
from app.modules.orders.models import Order
from tests.factories import headers_for, make_catalog, make_customer, make_locations
from tests.factories_extra import make_order

PHONE = "+8801711111111"
PROOF = "proof-of-phone"


@pytest.fixture
async def shop(db) -> dict:
    return {"locations": await make_locations(db), "variant": (await make_catalog(db, stock=50))["variant"]}


@pytest.fixture
def order(db, shop):
    async def make(price: str = "650", **fields) -> Order:
        values = {"status": "pending", "payment_method": "bkash", "payment_status": "pending", **fields}
        return await make_order(db, **shop, unit_price=Decimal(price), **values)

    return make


async def _switch(client, order: Order, headers: dict | None = None, **body):
    url = f"/api/v1/payments/{order.code}/cod"
    return await client.post(url, json={"phone": PHONE, **body}, headers=headers or {})


async def test_large_order_changes_to_cash_only_with_a_code_sent_to_its_phone(client, db, order):
    large = await order("3500")
    await cache.set(f"checkout_otp:{PROOF}", "+8801799999999", 60)

    without = await _switch(client, large)
    of_another_phone = await _switch(client, large, otp_token=PROOF)

    for refused in (without, of_another_phone):
        assert refused.status_code == 403, refused.text
        assert refused.json()["error"]["code"] == "OTP_REQUIRED"
    await db.refresh(large)
    assert large.payment_method == "bkash"


async def test_large_order_changes_to_cash_with_the_code(client, db, order):
    large = await order("3500")
    await cache.set(f"checkout_otp:{PROOF}", PHONE, 60)

    changed = await _switch(client, large, otp_token=PROOF)

    assert changed.status_code == 200, changed.text
    assert changed.json()["data"]["payment_method"] == "cod"


async def test_customer_with_a_verified_phone_needs_no_code(client, db, order):
    large = await order("3500")
    customer = await make_customer(db, PHONE)

    changed = await _switch(client, large, headers=headers_for(customer))

    assert changed.status_code == 200, changed.text


async def test_risky_order_waits_for_staff_after_the_change(client, db, order):
    for _ in range(2):
        await order(status="returned", payment_method="cod")
    risky = await order()

    changed = await _switch(client, risky)

    assert changed.status_code == 200, changed.text
    await db.refresh(risky)
    assert (risky.status, risky.payment_method) == ("on_hold", "cod")
    assert "repeat_refusals" in risky.risk_reasons
    assert risky.risk_score >= 60


async def test_the_order_itself_does_not_count_as_an_earlier_order(client, db, order):
    await order()
    second = await order()

    await _switch(client, second)

    await db.refresh(second)
    assert second.status == "pending"
    assert "many_orders_24h" not in second.risk_reasons


@pytest.mark.parametrize("action", ["initiate", "cod"])
async def test_trying_order_codes_is_limited(client, monkeypatch, action):
    monkeypatch.setattr(get_settings(), "env", "local")  # IP limits are switched off in "test"

    statuses = [
        (await client.post(f"/api/v1/payments/SC{100000 + n}/{action}", json={"phone": PHONE})).status_code
        for n in range(31)
    ]

    assert statuses == [404] * 30 + [429]
