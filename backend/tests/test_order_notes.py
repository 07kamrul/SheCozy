"""Notes on an order: staff read all of them, the customer only those that are meant for them."""

from datetime import UTC, datetime

import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.core.db import SessionFactory
from app.modules.orders import risk
from app.modules.orders.models import Order, Payment
from app.modules.payments import service as payments
from app.modules.payments.providers import VerifyResult
from tests.factories import headers_for, make_catalog, make_customer, make_locations, make_staff
from tests.factories_extra import make_order

PHONE = "+8801712345678"
ADMIN = "/api/v1/admin/orders"
Notes = list[tuple[str, str | None]]


@pytest.fixture
async def shop(db) -> dict:
    locations, catalog = await make_locations(db), await make_catalog(db)
    customer = await make_customer(db, phone=PHONE)
    return {
        "locations": locations,
        "variant": catalog["variant"],
        "customer": customer,
        "as_customer": headers_for(customer),
        "as_staff": headers_for(await make_staff(db, super_admin=True)),
    }


@pytest.fixture
def order(db, shop):
    async def make(status: str = "pending", **values) -> str:
        placed = await make_order(db, locations=shop["locations"], variant=shop["variant"], phone=PHONE,
                                  user_id=shop["customer"].id, status=status, **values)
        return placed.code

    return make


def _notes(order: dict) -> Notes:
    return [(event["to_status"], event["note"]) for event in order["history"]]


async def _bangla_notes(client, shop, code: str) -> list[str | None]:
    """The same notes for a customer who reads Bangla. None where the words were typed by somebody."""
    mine = await client.get(f"/api/v1/me/orders/{code}", headers=shop["as_customer"])
    return [event["note_bn"] for event in mine.json()["data"]["history"]]


async def _seen_by_customer(client, shop, code: str) -> Notes:
    """The notes in the customer's account, which are the same in the public tracking."""
    tracked = await client.get("/api/v1/orders/track", params={"code": code, "phone": PHONE})
    mine = await client.get(f"/api/v1/me/orders/{code}", headers=shop["as_customer"])
    assert _notes(tracked.json()["data"]) == _notes(mine.json()["data"])
    return _notes(mine.json()["data"])


async def _seen_by_staff(client, shop, code: str) -> Notes:
    return _notes((await client.get(f"{ADMIN}/{code}", headers=shop["as_staff"])).json()["data"])


async def test_customer_does_not_learn_that_the_order_looks_risky(client, shop, monkeypatch):
    async def high(*_: object) -> risk.RiskAssessment:
        return risk.RiskAssessment(score=90, reasons=["many refusals"])

    monkeypatch.setattr(risk, "assess", high)
    body = {
        "customer": {"name": "Test Buyer", "phone": PHONE},
        "address": {"area_id": shop["locations"]["inside_area"], "address_line": "House 1, Road 2"},
        "payment_method": "cod",
        "items": [{"variant_id": shop["variant"].id, "qty": 1}],
    }

    placed = await client.post("/api/v1/orders", json=body, headers=shop["as_customer"])
    order = placed.json()["data"]["order"]

    assert _notes(order) == [("pending", None), ("on_hold", None)]
    assert await _seen_by_customer(client, shop, order["code"]) == _notes(order)
    assert await _seen_by_staff(client, shop, order["code"]) == [
        ("pending", "Order placed via web"),
        ("on_hold", "High risk: verify before confirming"),
    ]


@pytest.mark.parametrize(("is_public", "shown"), [(None, None), (False, None), (True, "Out of stock")])
async def test_customer_reads_a_reason_only_when_staff_say_so(client, shop, order, is_public, shown):
    code = await order()
    body = {"to": "cancelled", "note": "Out of stock"}
    choice = {} if is_public is None else {"is_note_public": is_public}

    answer = await client.post(f"{ADMIN}/{code}/status", json={**body, **choice}, headers=shop["as_staff"])

    event = answer.json()["data"]["history"][-1]
    assert (event["note"], event["is_note_public"]) == ("Out of stock", bool(is_public))
    assert await _seen_by_customer(client, shop, code) == [("cancelled", shown)]
    assert await _bangla_notes(client, shop, code) == [None]


async def test_notes_on_many_orders_at_once_stay_with_staff(client, shop, order):
    code = await order()
    body = {"codes": [code], "to": "on_hold", "note": "Check this customer"}

    await client.post(f"{ADMIN}/bulk/status", json=body, headers=shop["as_staff"])

    assert await _seen_by_customer(client, shop, code) == [("on_hold", None)]
    assert await _seen_by_staff(client, shop, code) == [("on_hold", "Check this customer")]


async def test_notes_on_the_courier_stay_with_staff(client, shop, order):
    code = await order("confirmed")
    body = {"courier": "manual", "tracking_code": "TRACK-1"}

    booked = await client.post(f"{ADMIN}/{code}/shipments", json=body, headers=shop["as_staff"])

    assert booked.status_code in (200, 201), booked.text
    assert await _seen_by_customer(client, shop, code) == [("processing", None)]
    assert await _seen_by_staff(client, shop, code) == [("processing", "Booked with manual")]


async def test_customer_reads_their_own_reason_again(client, shop, order):
    code = await order()

    await client.post(f"/api/v1/me/orders/{code}/cancel", json={"reason": "Wrong size"},
                      headers=shop["as_customer"])

    assert await _seen_by_customer(client, shop, code) == [("cancelled", "Wrong size")]
    assert await _bangla_notes(client, shop, code) == [None]


async def test_customer_learns_why_an_unpaid_order_was_cancelled(client, shop, order, monkeypatch):
    monkeypatch.setattr(get_settings(), "unpaid_reservation_minutes", -1)
    code = await order(payment_method="bkash", payment_status="pending")

    await payments.expire_unpaid()

    assert await _seen_by_customer(client, shop, code) == [("cancelled", "Payment not completed in time")]
    assert await _bangla_notes(client, shop, code) == ["সময়মতো পেমেন্ট করা হয়নি"]


async def test_customer_reads_that_the_order_changed_to_cash(client, shop, order):
    code = await order(payment_method="bkash", payment_status="failed")

    changed = await client.post(f"/api/v1/payments/{code}/cod", json={"phone": PHONE})

    assert changed.status_code == 200, changed.text
    assert await _seen_by_customer(client, shop, code) == [("pending", "Changed to cash on delivery")]
    assert await _bangla_notes(client, shop, code) == ["ক্যাশ অন ডেলিভারি করা হয়েছে"]


async def test_customer_reads_what_happened_to_a_return(client, shop, order):
    code = await order("delivered", delivered_at=datetime.now(UTC))
    mine = await client.get(f"/api/v1/me/orders/{code}", headers=shop["as_customer"])
    lines = [{"order_item_id": item["id"], "qty": 1} for item in mine.json()["data"]["items"]]
    body = {"type": "return", "reason": "wrong_size", "lines": lines}
    asked = await client.post(f"/api/v1/me/orders/{code}/returns", json=body, headers=shop["as_customer"])
    request = asked.json()["data"]["code"]

    for to in ("approved", "received", "rejected"):
        await client.post(f"/api/v1/admin/returns/{request}/decision",
                          json={"to": to, "note": "Smells of perfume"}, headers=shop["as_staff"])

    assert await _seen_by_customer(client, shop, code) == [
        ("returned", f"Return {request} received"),
        ("delivered", f"Return {request} rejected"),
    ]
    assert await _bangla_notes(client, shop, code) == [
        f"রিটার্ন {request}-এর পণ্য আমরা হাতে পেয়েছি",
        f"রিটার্ন {request} গ্রহণ করা হয়নি",
    ]


@pytest.mark.parametrize(
    ("method", "words"),
    [("bkash", "বিকাশে পেমেন্ট করা হয়েছে"), ("sslcommerz", "অনলাইনে পেমেন্ট করা হয়েছে")],
)
async def test_customer_reads_how_the_order_was_paid(client, db, shop, method, words):
    placed = await make_order(db, locations=shop["locations"], variant=shop["variant"], phone=PHONE,
                              user_id=shop["customer"].id, status="pending", payment_method=method,
                              payment_status="pending")
    db.add(Payment(order_id=placed.id, method=method, amount=placed.grand_total, provider_ref="ref-1"))
    await db.commit()
    paid = VerifyResult(success=True, txn_id="TXN-1", amount=placed.grand_total)

    async with SessionFactory() as session:
        payment = (await session.execute(select(Payment))).scalar_one()
        await payments._mark_success(session, payment, await session.get_one(Order, placed.id), paid)
        await session.commit()

    assert await _seen_by_customer(client, shop, placed.code) == [("confirmed", f"Paid via {method}")]
    assert await _bangla_notes(client, shop, placed.code) == [words]
