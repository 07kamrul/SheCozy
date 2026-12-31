"""Return request → approve → receive (restock) → refund flow."""

from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select

from app.modules.inventory.models import InventoryLevel
from app.modules.orders.models import Order
from tests.factories import headers_for, make_catalog, make_customer, make_locations, make_staff
from tests.factories_extra import make_order

PHONE = "01712345678"


async def _delivered_cod_order(db, client) -> dict:
    loc, cat = await make_locations(db), await make_catalog(db, stock=10, price="650")
    staff = headers_for(await make_staff(db, super_admin=True))
    vid = cat["variant"].id
    r = await client.post(
        "/api/v1/orders",
        json={
            "customer": {"name": "Test Buyer", "phone": PHONE},
            "address": {"area_id": loc["inside_area"], "address_line": "House 1, Road 2"},
            "payment_method": "cod",
            "buy_now": {"variant_id": vid, "qty": 2},
        },
    )
    assert r.status_code == 201, r.text
    code = r.json()["data"]["order"]["code"]
    for to in ("confirmed", "processing", "shipped", "delivered"):
        r = await client.post(f"/api/v1/admin/orders/{code}/status", json={"to": to}, headers=staff)
        assert r.status_code == 200, (to, r.text)
    order = (await db.execute(select(Order).where(Order.code == code))).scalar_one()
    return {"code": code, "staff": staff, "order": order, "variant": cat["variant"]}


def _body(order) -> dict:
    item = order.items[0]
    return {"type": "return", "reason": "wrong_size", "lines": [{"order_item_id": item.id, "qty": 1}]}


async def test_return_full_flow(client, db):
    ctx = await _delivered_cod_order(db, client)
    order, staff = ctx["order"], ctx["staff"]

    r = await client.post(
        f"/api/v1/me/orders/{ctx['code']}/returns",
        json=_body(order),
        headers=headers_for(await make_customer(db, phone="+8801712345678")),
    )
    assert r.status_code == 201, r.text
    ret = r.json()["data"]
    assert ret["status"] == "requested" and ret["code"].startswith("SCR")

    for to in ("approved", "received"):
        r = await client.post(f"/api/v1/admin/returns/{ret['code']}/decision", json={"to": to}, headers=staff)
        assert r.status_code == 200, (to, r.text)
    # delivered → returned; resellable restock: 10 - 2 (ship) + 1 (restock) = 9
    lvl = (
        await db.execute(select(InventoryLevel.on_hand).where(InventoryLevel.variant_id == ctx["variant"].id))
    ).scalar_one()
    assert lvl == 9
    tr = (await client.get("/api/v1/orders/track", params={"code": ctx["code"], "phone": PHONE})).json()[
        "data"
    ]
    assert tr["status"] == "returned"

    r = await client.post(
        f"/api/v1/admin/returns/{ret['code']}/decision",
        json={"to": "refunded", "refund_method": "bkash"},
        headers=staff,
    )
    assert r.status_code == 200, r.text
    refunds = (await client.get("/api/v1/admin/returns/refunds", headers=staff)).json()["data"]
    assert len(refunds) == 1
    assert Decimal(refunds[0]["amount"]) == Decimal("650")
    bad = await client.post(
        f"/api/v1/admin/returns/{ret['code']}/decision", json={"to": "approved"}, headers=staff
    )
    assert bad.status_code == 409


async def test_return_names_its_items_for_the_customer_and_for_staff(client, db):
    ctx = await _delivered_cod_order(db, client)
    bought = ctx["order"].items[0]
    customer = headers_for(await make_customer(db, phone="+8801712345678"))

    created = await client.post(
        f"/api/v1/me/orders/{ctx['code']}/returns", json=_body(ctx["order"]), headers=customer
    )
    code = created.json()["data"]["code"]
    mine = await client.get("/api/v1/me/returns", headers=customer)
    listed = await client.get("/api/v1/admin/returns", headers=ctx["staff"])
    opened = await client.get(f"/api/v1/admin/returns/{code}", headers=ctx["staff"])

    one = [r.json()["data"] for r in (created, opened)]
    first_of_list = [r.json()["data"][0] for r in (mine, listed)]
    for answer in one + first_of_list:
        assert answer["order_code"] == ctx["code"]
        item = answer["items"][0]
        assert (item.get("product_name"), item.get("variant_label"), item["qty"]) == (
            bought.product_name,
            bought.variant_label,
            1,
        )


async def test_return_window_and_panty_rules(client, db):
    ctx = await _delivered_cod_order(db, client)
    customer = headers_for(await make_customer(db, phone="+8801712345678"))
    order = ctx["order"]
    # open a request for item 1, then a second overlapping request must fail
    r = await client.post(f"/api/v1/me/orders/{ctx['code']}/returns", json=_body(order), headers=customer)
    assert r.status_code == 201
    r = await client.post(f"/api/v1/me/orders/{ctx['code']}/returns", json=_body(order), headers=customer)
    assert r.status_code == 409

    # qty above purchased rejected
    item = order.items[0]
    r = await client.post(
        f"/api/v1/me/orders/{ctx['code']}/returns",
        json={
            "type": "return",
            "reason": "other",
            "lines": [{"order_item_id": item.id, "qty": item.qty + 1}],
        },
        headers=customer,
    )
    assert r.status_code == 409

    # returns.read permission gate
    staff = headers_for(await make_staff(db, permissions=["orders.read"]))
    r = await client.get("/api/v1/admin/returns", headers=staff)
    assert r.status_code == 403


async def test_only_a_verified_phone_opens_an_order_placed_without_an_account(client, db):
    loc, cat = await make_locations(db), await make_catalog(db)
    order = await make_order(db, locations=loc, variant=cat["variant"], delivered_at=datetime.now(UTC))
    customer = await make_customer(db, order.phone)
    lines = [{"order_item_id": order.items[0].id, "qty": 1}]
    body = {"type": "return", "reason": "wrong_size", "lines": lines}
    url = f"/api/v1/me/orders/{order.code}/returns"

    customer.is_phone_verified = False
    await db.commit()
    unverified = await client.post(url, json=body, headers=headers_for(customer))
    customer.is_phone_verified = True
    await db.commit()
    verified = await client.post(url, json=body, headers=headers_for(customer))

    assert (unverified.status_code, verified.status_code) == (404, 201), verified.text
