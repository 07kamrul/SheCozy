"""Cart → quote → order → payment → fulfilment → courier flow."""

from decimal import Decimal

import pytest
from sqlalchemy import select

from app.modules.inventory.models import InventoryLevel
from app.modules.orders.models import CustomerBlocklist
from app.modules.promotions.models import Coupon
from tests.factories import headers_for, make_catalog, make_locations, make_staff

PHONE = "01712345678"
HOOK = {"Authorization": "Bearer change-me-webhook-secret"}


async def _stock(db, variant_id: int) -> tuple[int, int]:
    row = (
        await db.execute(
            select(InventoryLevel.on_hand, InventoryLevel.reserved).where(
                InventoryLevel.variant_id == variant_id
            )
        )
    ).one()
    return row.on_hand, row.reserved


def _order_body(area_id: int, variant_id: int, qty: int = 1, method: str = "cod") -> dict:
    return {
        "customer": {"name": "Test Buyer", "phone": PHONE},
        "address": {"area_id": area_id, "address_line": "House 1, Road 2"},
        "payment_method": method,
        "buy_now": {"variant_id": variant_id, "qty": qty},
    }


async def _setup(db, stock: int = 10, price: str = "650"):
    return await make_locations(db), await make_catalog(db, stock=stock, price=price)


async def test_cart_add_and_out_of_stock(client, db):
    _, cat = await _setup(db)
    r = await client.post("/api/v1/cart")
    token = r.json()["data"]["token"]
    h = {"X-Cart-Token": token}
    r = await client.post("/api/v1/cart/items", json={"variant_id": cat["variant"].id, "qty": 2}, headers=h)
    assert r.status_code == 200
    assert r.json()["data"]["items"][0]["qty"] == 2
    r = await client.post("/api/v1/cart/items", json={"variant_id": cat["oos_variant"].id}, headers=h)
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "OUT_OF_STOCK"


async def test_quote_fees_by_zone_and_free_threshold(client, db):
    loc, cat = await _setup(db)
    vid = cat["variant"].id
    inside = (
        await client.post(
            "/api/v1/checkout/quote",
            json={"area_id": loc["inside_area"], "buy_now": {"variant_id": vid, "qty": 1}},
        )
    ).json()["data"]
    outside = (
        await client.post(
            "/api/v1/checkout/quote",
            json={"area_id": loc["outside_area"], "buy_now": {"variant_id": vid, "qty": 1}},
        )
    ).json()["data"]
    free = (
        await client.post(
            "/api/v1/checkout/quote",
            json={"area_id": loc["inside_area"], "buy_now": {"variant_id": vid, "qty": 5}},
        )
    ).json()["data"]
    assert Decimal(inside["shipping_fee"]) == 70
    assert Decimal(outside["shipping_fee"]) == 130
    assert Decimal(free["shipping_fee"]) == 0
    assert free["requires_otp"] is True


async def test_cod_order_reserves_stock_and_is_idempotent(client, db):
    loc, cat = await _setup(db)
    vid = cat["variant"].id
    h = {"Idempotency-Key": "abc-123"}
    r1 = await client.post("/api/v1/orders", json=_order_body(loc["inside_area"], vid, 2), headers=h)
    assert r1.status_code == 201, r1.text
    order = r1.json()["data"]["order"]
    assert order["code"].startswith("SC")
    assert Decimal(order["grand_total"]) == Decimal("1370")
    r2 = await client.post("/api/v1/orders", json=_order_body(loc["inside_area"], vid, 2), headers=h)
    assert r2.json()["data"]["order"]["code"] == order["code"]
    assert await _stock(db, vid) == (10, 2)

    tr = await client.get("/api/v1/orders/track", params={"code": order["code"], "phone": PHONE})
    assert tr.status_code == 200
    assert tr.json()["data"]["status"] == "pending"
    bad = await client.get("/api/v1/orders/track", params={"code": order["code"], "phone": "01799999999"})
    assert bad.status_code == 404


@pytest.mark.parametrize(
    "change",
    [
        pytest.param({"coupon_code": "SAVE50"}, id="coupon"),
        pytest.param({"note": "Call before delivery"}, id="note"),
        pytest.param({"customer": {"name": "Another Buyer", "phone": PHONE}}, id="name"),
        pytest.param({"customer": {"name": "Test Buyer", "phone": "01812345678"}}, id="phone"),
        pytest.param({"payment_method": "bkash"}, id="payment method"),
    ],
)
async def test_same_key_for_another_order_is_refused(client, db, change):
    loc, cat = await _setup(db)
    vid = cat["variant"].id
    body = _order_body(loc["inside_area"], vid)
    h = {"Idempotency-Key": "retry-1"}
    code = (await client.post("/api/v1/orders", json=body, headers=h)).json()["data"]["order"]["code"]

    again = await client.post("/api/v1/orders", json={**body, **change}, headers=h)

    assert again.status_code == 409, again.text
    error = again.json()["error"]
    assert error["code"] == "ORDER_ALREADY_PLACED"
    assert code in error["message"]
    assert error["details"] == {
        "order_code": code,
        "status": "pending",
        "payment_method": "cod",
        "payment_status": "unpaid",
        "items": [{"variant_id": vid, "qty": 1}],
    }
    assert await _stock(db, vid) == (10, 1)


async def test_same_key_for_other_items_or_another_address_is_refused(client, db):
    loc, cat = await _setup(db)
    vid, inside = cat["variant"].id, loc["inside_area"]
    h = {"Idempotency-Key": "retry-2"}
    await client.post("/api/v1/orders", json=_order_body(inside, vid), headers=h)

    more_items = await client.post("/api/v1/orders", json=_order_body(inside, vid, 2), headers=h)
    elsewhere = await client.post("/api/v1/orders", json=_order_body(loc["outside_area"], vid), headers=h)

    assert [r.status_code for r in (more_items, elsewhere)] == [409, 409]


@pytest.mark.parametrize("sent", ["SAVE50", " save50", "", None])
async def test_retry_from_the_bag_returns_the_order_with_its_coupon(client, db, sent):
    """The first request empties the bag, so the retry can only be recognised by its key."""
    loc, cat = await _setup(db)
    db.add(Coupon(code="SAVE50", type="fixed", value=Decimal("50")))
    await db.commit()
    token = (await client.post("/api/v1/cart")).json()["data"]["token"]
    h = {"X-Cart-Token": token, "Idempotency-Key": "retry-3"}
    await client.post("/api/v1/cart/items", json={"variant_id": cat["variant"].id, "qty": 1}, headers=h)
    await client.post("/api/v1/cart/coupon", json={"code": "SAVE50"}, headers=h)
    body = {**_order_body(loc["inside_area"], cat["variant"].id), "coupon_code": sent}
    del body["buy_now"]

    first = await client.post("/api/v1/orders", json=body, headers=h)
    again = await client.post("/api/v1/orders", json=body, headers=h)

    assert first.status_code == 201, first.text
    assert again.status_code == 201, again.text
    assert again.json()["data"]["order"]["code"] == first.json()["data"]["order"]["code"]
    assert again.json()["data"]["order"]["grand_total"] == "670.00"


async def test_same_key_with_the_coupon_taken_away_is_refused(client, db):
    """Named items never use the coupon of the bag, so an order without it is another order."""
    loc, cat = await _setup(db)
    db.add(Coupon(code="SAVE50", type="fixed", value=Decimal("50")))
    await db.commit()
    body = _order_body(loc["inside_area"], cat["variant"].id)
    h = {"Idempotency-Key": "retry-4"}

    first = await client.post("/api/v1/orders", json={**body, "coupon_code": "SAVE50"}, headers=h)
    again = await client.post("/api/v1/orders", json=body, headers=h)

    assert first.status_code == 201, first.text
    assert again.status_code == 409, again.text
    assert again.json()["error"]["code"] == "ORDER_ALREADY_PLACED"


async def test_large_cod_order_requires_otp(client, db):
    loc, cat = await _setup(db)
    r = await client.post("/api/v1/orders", json=_order_body(loc["inside_area"], cat["variant"].id, 5))
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "OTP_REQUIRED"


async def test_blocklisted_phone_rejected(client, db):
    loc, cat = await _setup(db)
    db.add(CustomerBlocklist(phone="+8801712345678", reason="fake orders"))
    await db.commit()
    r = await client.post("/api/v1/orders", json=_order_body(loc["inside_area"], cat["variant"].id))
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "CUSTOMER_BLOCKED"


async def test_status_transitions_apply_stock_effects(client, db):
    loc, cat = await _setup(db)
    vid = cat["variant"].id
    staff = headers_for(await make_staff(db, super_admin=True))
    code = (await client.post("/api/v1/orders", json=_order_body(loc["inside_area"], vid, 2))).json()["data"][
        "order"
    ]["code"]
    for to in ("confirmed", "processing", "shipped"):
        r = await client.post(f"/api/v1/admin/orders/{code}/status", json={"to": to}, headers=staff)
        assert r.status_code == 200, r.text
    assert await _stock(db, vid) == (8, 0)

    code2 = (await client.post("/api/v1/orders", json=_order_body(loc["inside_area"], vid, 3))).json()[
        "data"
    ]["order"]["code"]
    assert await _stock(db, vid) == (8, 3)
    r = await client.post(f"/api/v1/admin/orders/{code2}/status", json={"to": "cancelled"}, headers=staff)
    assert r.status_code == 200
    assert await _stock(db, vid) == (8, 0)
    bad = await client.post(f"/api/v1/admin/orders/{code2}/status", json={"to": "shipped"}, headers=staff)
    assert bad.status_code in (400, 409)


async def test_prepaid_fake_payment_confirms_order(client, db):
    loc, cat = await _setup(db)
    r = await client.post(
        "/api/v1/orders", json=_order_body(loc["inside_area"], cat["variant"].id, 1, "bkash")
    )
    assert r.status_code == 201, r.text
    data = r.json()["data"]
    url = data["payment_action"]["url"]
    ref = url.split("/fake/")[1].split("/")[0]
    done = await client.get(f"/api/v1/payments/fake/{ref}/complete")
    assert done.status_code in (302, 303, 307)
    tr = (
        await client.get("/api/v1/orders/track", params={"code": data["order"]["code"], "phone": PHONE})
    ).json()["data"]
    assert tr["payment_status"] == "paid"
    assert tr["status"] == "confirmed"


async def test_courier_booking_webhook_and_remittance(client, db):
    loc, cat = await _setup(db)
    vid = cat["variant"].id
    staff = headers_for(await make_staff(db, super_admin=True))
    code = (await client.post("/api/v1/orders", json=_order_body(loc["inside_area"], vid, 1))).json()["data"][
        "order"
    ]["code"]
    await client.post(f"/api/v1/admin/orders/{code}/status", json={"to": "confirmed"}, headers=staff)

    r = await client.post(
        f"/api/v1/admin/orders/{code}/shipments", json={"courier": "steadfast"}, headers=staff
    )
    assert r.status_code == 201, r.text
    cons = r.json()["data"]["consignment_id"]
    dup = await client.post(
        f"/api/v1/admin/orders/{code}/shipments", json={"courier": "steadfast"}, headers=staff
    )
    assert dup.status_code == 409

    unsigned = await client.post(
        "/api/v1/webhooks/couriers/steadfast", json={"consignment_id": cons, "status": "delivered"}
    )
    assert unsigned.status_code == 401
    r = await client.post(
        "/api/v1/webhooks/couriers/steadfast",
        headers=HOOK,
        json={"notification_type": "delivery_status", "consignment_id": cons, "status": "delivered"},
    )
    assert r.status_code == 200, r.text
    tr = (await client.get("/api/v1/orders/track", params={"code": code, "phone": PHONE})).json()["data"]
    assert tr["status"] == "delivered"
    assert await _stock(db, vid) == (9, 0)

    r = await client.post(
        "/api/v1/admin/shipments/remittances",
        headers=staff,
        json={
            "items": [{"consignment_id": cons, "amount": "720"}, {"consignment_id": "nope", "amount": "1"}]
        },
    )
    assert r.json()["data"]["matched"] == [cons]
    assert r.json()["data"]["unknown"] == ["nope"]
    tr = (await client.get("/api/v1/orders/track", params={"code": code, "phone": PHONE})).json()["data"]
    assert tr["payment_status"] == "paid"


async def test_shipping_requires_permission(client, db):
    staff = headers_for(await make_staff(db, permissions=["orders.read"]))
    r = await client.get("/api/v1/admin/shipments", headers=staff)
    assert r.status_code == 403
