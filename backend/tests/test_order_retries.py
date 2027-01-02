"""Trying again after an answer got lost, and ordering while a payment gateway is down or not set up."""

import asyncio

import pytest
from sqlalchemy import func, select, update

from app.core.config import get_settings
from app.core.errors import ProviderError
from app.modules.inventory.models import InventoryLevel
from app.modules.orders.models import Order
from app.modules.payments import service as payments
from tests.factories import headers_for, make_catalog, make_locations, make_staff

ORDERS = "/api/v1/orders"
KEY = {"Idempotency-Key": "one-key-for-every-try"}


class GatewayDown:
    async def initiate(self, ctx):
        raise ProviderError("The payment service is not available")


def _body(area_id: int, variant_id: int, method: str = "cod") -> dict:
    return {
        "customer": {"name": "Test Buyer", "phone": "01712345678"},
        "address": {"area_id": area_id, "address_line": "House 1, Road 2"},
        "payment_method": method,
        "items": [{"variant_id": variant_id, "qty": 1}],
    }


async def _shop(db, stock: int = 10) -> tuple[int, int]:
    """The area to deliver to and the variant to buy."""
    locations = await make_locations(db)
    catalog = await make_catalog(db, stock=stock)
    return locations["inside_area"], catalog["variant"].id


async def _reserved(db, variant_id: int) -> int:
    stmt = select(InventoryLevel.reserved).where(InventoryLevel.variant_id == variant_id)
    return (await db.execute(stmt)).scalar_one()


async def _order_count(db) -> int:
    return (await db.execute(select(func.count()).select_from(Order))).scalar_one()


def _sell_live(monkeypatch, **gateway_settings: str | None) -> None:
    """A real shop: no pretend gateway steps in for one that is not set up."""
    unset = dict.fromkeys(
        ("bkash_app_key", "bkash_app_secret", "sslcommerz_store_id", "sslcommerz_store_password")
    )
    for name, value in {"env": "production", **unset, **gateway_settings}.items():
        monkeypatch.setattr(get_settings(), name, value)


# ---------- the same key again ----------


@pytest.mark.parametrize(
    ("placed_with", "tried_again_with", "payment_status"),
    [("bkash", "cod", "pending"), ("cod", "bkash", "unpaid")],
)
async def test_refused_retry_tells_how_the_saved_order_is_paid(
    client, db, placed_with, tried_again_with, payment_status
):
    area, variant = await _shop(db)
    placed = await client.post(ORDERS, json=_body(area, variant, placed_with), headers=KEY)

    again = await client.post(ORDERS, json=_body(area, variant, tried_again_with), headers=KEY)

    assert again.status_code == 409, again.text
    assert again.json()["error"]["details"] == {
        "order_code": placed.json()["data"]["order"]["code"],
        "status": "pending",
        "payment_method": placed_with,
        "payment_status": payment_status,
        "items": [{"variant_id": variant, "qty": 1}],
    }


async def test_refused_retry_lists_what_was_ordered_so_an_app_keeps_the_rest_in_its_bag(client, db):
    area, variant = await _shop(db)
    body = _body(area, variant)
    code = (await client.post(ORDERS, json=body, headers=KEY)).json()["data"]["order"]["code"]

    more = {**body, "items": [{"variant_id": variant, "qty": 3}]}
    again = await client.post(ORDERS, json=more, headers=KEY)

    assert again.status_code == 409, again.text
    assert again.json()["error"]["code"] == "ORDER_ALREADY_PLACED"
    assert f"আপনার অর্ডার {code} আগেই নেওয়া হয়েছে" in again.json()["error"]["message_bn"]
    assert again.json()["error"]["details"]["items"] == [{"variant_id": variant, "qty": 1}]


async def test_cancelled_order_is_not_confirmed_again(client, db):
    area, variant = await _shop(db)
    body = _body(area, variant)
    staff = headers_for(await make_staff(db, super_admin=True))
    code = (await client.post(ORDERS, json=body, headers=KEY)).json()["data"]["order"]["code"]
    await client.post(f"/api/v1/admin/orders/{code}/status", json={"to": "cancelled"}, headers=staff)

    same_key = await client.post(ORDERS, json=body, headers=KEY)
    new_key = await client.post(ORDERS, json=body, headers={"Idempotency-Key": "another-key"})

    assert same_key.status_code == 409, same_key.text
    error = same_key.json()["error"]
    assert error["code"] == "ORDER_CANCELLED"
    assert f"আপনার অর্ডার {code} বাতিল হয়েছিল" in error["message_bn"]
    assert error["details"]["order_code"] == code
    assert new_key.status_code == 201, new_key.text
    assert new_key.json()["data"]["order"]["code"] != code


@pytest.mark.parametrize("status", ["shipped", "delivered", "returned"])
async def test_order_that_was_sent_long_ago_is_not_confirmed_again(client, db, status):
    """The app keeps its key until it hears of the order, so weeks later the key may mean a new order."""
    area, variant = await _shop(db)
    body = _body(area, variant)
    code = (await client.post(ORDERS, json=body, headers=KEY)).json()["data"]["order"]["code"]
    await db.execute(update(Order).values(status=status))
    await db.commit()

    again = await client.post(ORDERS, json=body, headers=KEY)

    assert again.status_code == 409, again.text
    assert again.json()["error"]["code"] == "ORDER_ALREADY_SENT"
    assert f"আপনার অর্ডার {code} আগেই পাঠানো হয়েছে" in again.json()["error"]["message_bn"]
    assert again.json()["error"]["details"]["order_code"] == code
    assert await _order_count(db) == 1


async def test_two_taps_for_the_last_piece_both_get_the_one_order(client, db):
    area, variant = await _shop(db, stock=1)
    body = _body(area, variant)

    taps = await asyncio.gather(*(client.post(ORDERS, json=body, headers=KEY) for _ in range(2)))

    assert [tap.status_code for tap in taps] == [201, 201], [tap.text for tap in taps]
    assert len({tap.json()["data"]["order"]["code"] for tap in taps}) == 1
    assert await _order_count(db) == 1
    assert await _reserved(db, variant) == 1


async def test_two_taps_from_the_bag_both_get_the_one_order(client, db):
    area, variant = await _shop(db)
    token = (await client.post("/api/v1/cart")).json()["data"]["token"]
    headers = {**KEY, "X-Cart-Token": token}
    await client.post("/api/v1/cart/items", json={"variant_id": variant, "qty": 1}, headers=headers)
    body = {name: value for name, value in _body(area, variant).items() if name != "items"}

    taps = await asyncio.gather(*(client.post(ORDERS, json=body, headers=headers) for _ in range(2)))

    assert [tap.status_code for tap in taps] == [201, 201], [tap.text for tap in taps]
    assert await _order_count(db) == 1


async def test_sold_out_is_still_said_when_the_key_ordered_nothing(client, db):
    area, variant = await _shop(db, stock=0)

    answer = await client.post(ORDERS, json=_body(area, variant), headers=KEY)

    assert answer.status_code == 409
    assert answer.json()["error"]["code"] == "OUT_OF_STOCK"


# ---------- the payment cannot start ----------


async def test_gateway_failure_names_the_order_that_is_already_saved(client, db, monkeypatch):
    area, variant = await _shop(db)
    monkeypatch.setattr(payments, "provider_for", lambda method: GatewayDown())

    answer = await client.post(ORDERS, json=_body(area, variant, "bkash"), headers=KEY)

    saved = (await db.execute(select(Order))).scalar_one()
    assert answer.status_code == 502, answer.text
    error = answer.json()["error"]
    assert (error["code"], error["message"]) == ("PROVIDER_ERROR", "The payment service is not available")
    assert error["details"] == {
        "order_code": saved.code,
        "status": "pending",
        "payment_method": "bkash",
        "payment_status": "pending",
        "items": [{"variant_id": variant, "qty": 1}],
    }


async def test_order_goes_on_once_the_gateway_answers_again(client, db, monkeypatch):
    area, variant = await _shop(db)
    body = _body(area, variant, "bkash")
    with monkeypatch.context() as outage:
        outage.setattr(payments, "provider_for", lambda method: GatewayDown())
        failed = await client.post(ORDERS, json=body, headers=KEY)

    again = await client.post(ORDERS, json=body, headers=KEY)

    assert again.status_code == 201, again.text
    data = again.json()["data"]
    assert data["order"]["code"] == failed.json()["error"]["details"]["order_code"]
    assert data["payment_action"]["type"] == "redirect"
    assert await _order_count(db) == 1


# ---------- the way to pay is not set up ----------


@pytest.mark.parametrize("method", ["bkash", "sslcommerz"])
async def test_nothing_is_ordered_when_the_way_to_pay_is_not_set_up(client, db, monkeypatch, method):
    area, variant = await _shop(db)
    _sell_live(monkeypatch)

    refused = await client.post(ORDERS, json=_body(area, variant, method), headers=KEY)

    assert refused.status_code == 400, refused.text
    assert refused.json()["error"]["code"] == "PAYMENT_METHOD_DISABLED"
    assert (await _order_count(db), await _reserved(db, variant)) == (0, 0)
    with_cash = await client.post(ORDERS, json=_body(area, variant), headers=KEY)
    assert with_cash.status_code == 201, with_cash.text


async def test_staff_take_a_bkash_order_by_phone_without_a_gateway(client, db, monkeypatch):
    """The customer sends the money to the shop's number and staff record it by hand."""
    area, variant = await _shop(db)
    staff = headers_for(await make_staff(db, super_admin=True))
    _sell_live(monkeypatch)

    answer = await client.post("/api/v1/admin/orders", json=_body(area, variant, "bkash"), headers=staff)

    assert answer.status_code == 201, answer.text
    assert answer.json()["data"]["payment_method"] == "bkash"


@pytest.mark.parametrize(
    ("gateway_settings", "expected"),
    [
        ({}, ["cod"]),
        ({"bkash_app_key": "key"}, ["cod"]),
        ({"bkash_app_key": "key", "bkash_app_secret": "secret"}, ["cod", "bkash"]),
        ({"sslcommerz_store_id": "id", "sslcommerz_store_password": "pw"}, ["cod", "sslcommerz"]),
    ],
)
async def test_checkout_offers_only_ways_to_pay_that_work(client, monkeypatch, gateway_settings, expected):
    _sell_live(monkeypatch, **gateway_settings)

    answer = await client.get("/api/v1/checkout/payment-methods")

    assert answer.status_code == 200, answer.text
    assert answer.json()["data"] == expected


async def test_every_way_to_pay_can_be_tried_out_locally(client):
    answer = await client.get("/api/v1/checkout/payment-methods")

    assert answer.json()["data"] == ["cod", "bkash", "sslcommerz"]
