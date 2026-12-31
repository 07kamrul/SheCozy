"""What the courier still has to collect: on the invoice, in the booking and in the staff's order page."""

from decimal import Decimal

import pytest
from sqlalchemy import select

from app.modules.orders.models import Order
from tests.factories import headers_for, make_catalog, make_locations, make_staff
from tests.factories_extra import make_order

ADMIN = "/api/v1/admin/orders"


@pytest.fixture
async def staff(db) -> dict[str, str]:
    return headers_for(await make_staff(db, super_admin=True))


@pytest.fixture
async def order(db) -> Order:
    """A confirmed order of 720, to be paid in cash."""
    locations, catalog = await make_locations(db), await make_catalog(db)
    return await make_order(db, locations=locations, variant=catalog["variant"], status="confirmed")


async def _pay(client, staff, order: Order, amount: str) -> None:
    body = {"method": "bkash", "amount": amount, "txn_id": f"TXN-{amount}"}
    answer = await client.post(f"{ADMIN}/{order.code}/payments", json=body, headers=staff)
    assert answer.status_code == 201, answer.text


async def _book(client, staff, order: Order) -> dict:
    body = {"courier": "manual", "tracking_code": "TRACK-1"}
    answer = await client.post(f"{ADMIN}/{order.code}/shipments", json=body, headers=staff)
    assert answer.status_code == 201, answer.text
    return answer.json()["data"]


@pytest.mark.parametrize(
    ("advance", "due"),
    [(None, "720.00"), ("200", "520.00"), ("720", "0.00"), ("800", "0.00")],
)
async def test_an_advance_is_not_collected_again(client, staff, order, advance, due):
    if advance:
        await _pay(client, staff, order, advance)

    shown = (await client.get(f"{ADMIN}/{order.code}", headers=staff)).json()["data"]["amount_due"]
    invoice = (await client.get(f"{ADMIN}/{order.code}/invoice", headers=staff)).text
    parcel = await _book(client, staff, order)

    assert shown == due
    assert f"Collect on delivery: Tk {Decimal(due):,.0f}<" in invoice
    assert Decimal(parcel["cod_amount"]) == Decimal(due)


async def test_order_is_paid_once_the_courier_hands_over_the_rest(client, db, staff, order):
    await _pay(client, staff, order, "200")
    parcel = await _book(client, staff, order)
    line = {"consignment_id": parcel["consignment_id"], "amount": "520", "reference": "R1"}

    answer = await client.post("/api/v1/admin/shipments/remittances", json={"items": [line]}, headers=staff)

    assert answer.status_code == 200, answer.text
    assert (await db.execute(select(Order.payment_status))).scalar_one() == "paid"


async def test_nothing_is_due_on_an_order_whose_money_was_paid_back(client, db, staff, order):
    await _pay(client, staff, order, "720")
    order.payment_status = "partially_refunded"
    await db.commit()

    invoice = (await client.get(f"{ADMIN}/{order.code}/invoice", headers=staff)).text

    assert "Collect on delivery: Tk 0<" in invoice
