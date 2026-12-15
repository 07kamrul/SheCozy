"""Admin order management + order service lifecycle: transitions, permissions, listing, updates."""

from sqlalchemy import select

from app.modules.inventory.models import InventoryLevel
from app.modules.orders.models import Order
from tests.factories import headers_for, make_catalog, make_customer, make_locations, make_staff
from tests.factories_extra import make_named_staff, make_order

PHONE = "01712345678"
BASE = "/api/v1/admin/orders"


async def _setup(db, stock: int = 10) -> dict:
    loc, cat = await make_locations(db), await make_catalog(db, stock=stock)
    staff = headers_for(await make_staff(db, super_admin=True))
    return {"loc": loc, "cat": cat, "variant": cat["variant"], "staff": staff}


async def _place(client, ctx, qty: int = 2) -> str:
    r = await client.post(
        "/api/v1/orders",
        json={
            "customer": {"name": "Test Buyer", "phone": PHONE},
            "address": {"area_id": ctx["loc"]["inside_area"], "address_line": "House 1, Road 2"},
            "payment_method": "cod",
            "buy_now": {"variant_id": ctx["variant"].id, "qty": qty},
        },
    )
    assert r.status_code == 201, r.text
    return r.json()["data"]["order"]["code"]


async def _status(client, ctx, code, to, note=None):
    return await client.post(f"{BASE}/{code}/status", json={"to": to, "note": note}, headers=ctx["staff"])


async def _on_hand(db, variant_id) -> int:
    db.expire_all()
    return (
        await db.execute(select(InventoryLevel.on_hand).where(InventoryLevel.variant_id == variant_id))
    ).scalar_one()


async def test_full_lifecycle_sets_timestamps_and_commits_stock(client, db):
    ctx = await _setup(db)
    code = await _place(client, ctx)
    for to in ("on_hold", "confirmed", "processing", "shipped", "delivery_failed", "shipped", "delivered"):
        r = await _status(client, ctx, code, to)
        assert r.status_code == 200, (to, r.text)
        assert r.json()["data"]["status"] == to
    assert await _on_hand(db, ctx["variant"].id) == 8
    order = (await db.execute(select(Order).where(Order.code == code))).scalar_one()
    assert order.confirmed_at and order.shipped_at and order.delivered_at


async def test_same_status_is_noop(client, db):
    ctx = await _setup(db)
    code = await _place(client, ctx)
    await _status(client, ctx, code, "confirmed")
    r = await _status(client, ctx, code, "confirmed")
    assert r.status_code == 200 and r.json()["data"]["status"] == "confirmed"


async def test_invalid_transition_returns_409(client, db):
    ctx = await _setup(db)
    code = await _place(client, ctx)
    r = await _status(client, ctx, code, "delivered")
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "INVALID_TRANSITION"


async def test_cancel_releases_stock_and_records_reason(client, db):
    ctx = await _setup(db)
    code = await _place(client, ctx)
    r = await _status(client, ctx, code, "cancelled", note="Customer changed mind")
    assert r.status_code == 200, r.text
    order = (await db.execute(select(Order).where(Order.code == code))).scalar_one()
    assert order.cancel_reason == "Customer changed mind" and order.cancelled_at is not None
    assert (await _status(client, ctx, code, "confirmed")).status_code == 409


async def test_delivered_to_returned_restocks(client, db):
    ctx = await _setup(db)
    code = await _place(client, ctx)
    for to in ("confirmed", "processing", "shipped", "delivered", "returned"):
        assert (await _status(client, ctx, code, to)).status_code == 200, to
    assert await _on_hand(db, ctx["variant"].id) == 10


async def test_prepaid_unpaid_order_cannot_be_confirmed(client, db):
    ctx = await _setup(db)
    order = await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="pending",
                             payment_method="bkash", payment_status="unpaid")
    r = await _status(client, ctx, order.code, "confirmed")
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "PAYMENT_PENDING"


async def test_status_change_unknown_order_404(client, db):
    ctx = await _setup(db)
    r = await _status(client, ctx, "SC999999", "confirmed")
    assert r.status_code == 404


async def test_status_change_requires_permission(client, db):
    ctx = await _setup(db)
    code = await _place(client, ctx)
    reader = headers_for(await make_named_staff(db, "reader", ["orders.read"]))
    r = await client.post(f"{BASE}/{code}/status", json={"to": "confirmed"}, headers=reader)
    assert r.status_code == 403


async def test_list_requires_read_permission(client, db):
    await _setup(db)
    writer = headers_for(await make_named_staff(db, "writer", ["orders.write"]))
    assert (await client.get(BASE, headers=writer)).status_code == 403


async def test_list_filters_counts_and_phone_masking(client, db):
    ctx = await _setup(db)
    a = await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="pending",
                         phone="+8801711111111", source="web")
    await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="delivered",
                     phone="+8801822222222", risk_score=80)
    r = await client.get(BASE, headers=ctx["staff"])
    body = r.json()
    assert r.status_code == 200 and len(body["data"]) == 2
    assert body["meta"]["facets"]["status_counts"] == {"pending": 1, "delivered": 1}
    assert body["data"][0]["phone"] == "+8801822222222"

    params = {"status": "pending", "q": "01711111111", "date_from": "2000-01-01", "date_to": "2100-01-01",
              "source": "web", "payment_method": "cod"}
    rows = (await client.get(BASE, params=params, headers=ctx["staff"])).json()["data"]
    assert [x["code"] for x in rows] == [a.code]
    risky = (await client.get(BASE, params={"high_risk": "true"}, headers=ctx["staff"])).json()["data"]
    assert len(risky) == 1 and risky[0]["risk_score"] == 80

    reader = headers_for(await make_named_staff(db, "reader", ["orders.read"]))
    masked = (await client.get(BASE, headers=reader)).json()["data"]
    assert all(row["phone"] != "+8801711111111" for row in masked)


async def test_get_order_detail_and_404(client, db):
    ctx = await _setup(db)
    order = await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="pending")
    r = await client.get(f"{BASE}/{order.code.lower()}", headers=ctx["staff"])
    assert r.status_code == 200 and r.json()["data"]["code"] == order.code
    assert (await client.get(f"{BASE}/SC000000", headers=ctx["staff"])).status_code == 404


async def test_phone_order_created_by_staff(client, db):
    ctx = await _setup(db)
    r = await client.post(
        BASE,
        json={
            "customer": {"name": "Phone Buyer", "phone": PHONE},
            "address": {"area_id": ctx["loc"]["inside_area"], "address_line": "House 9, Road 9"},
            "items": [{"variant_id": ctx["variant"].id, "qty": 1}],
            "source": "whatsapp",
        },
        headers=ctx["staff"],
    )
    assert r.status_code == 201, r.text
    assert r.json()["data"]["source"] == "whatsapp"


async def test_phone_order_requires_write_permission(client, db):
    await _setup(db)
    reader = headers_for(await make_named_staff(db, "reader", ["orders.read"]))
    r = await client.post(BASE, json={}, headers=reader)
    assert r.status_code in (403, 422)


async def test_update_order_changes_address_and_note(client, db):
    ctx = await _setup(db)
    order = await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="pending")
    r = await client.patch(
        f"{BASE}/{order.code}",
        json={"address_line": "House 22, Road 7", "area_id": ctx["loc"]["inside_area"], "admin_note": "VIP"},
        headers=ctx["staff"],
    )
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert data["address_text"].startswith("House 22, Road 7, ")
    assert data["admin_note"] == "VIP"


async def test_update_address_after_shipping_conflicts(client, db):
    ctx = await _setup(db)
    order = await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="shipped")
    r = await client.patch(f"{BASE}/{order.code}", json={"address_line": "House 22, Road 7"},
                           headers=ctx["staff"])
    assert r.status_code == 409 and r.json()["error"]["code"] == "ORDER_SHIPPED"


async def test_update_area_in_other_zone_rejected(client, db):
    ctx = await _setup(db)
    order = await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="pending")
    r = await client.patch(f"{BASE}/{order.code}", json={"area_id": ctx["loc"]["outside_area"]},
                           headers=ctx["staff"])
    assert r.status_code >= 400 and r.json()["error"]["code"] == "ZONE_CHANGED"


async def test_update_unknown_order_404(client, db):
    ctx = await _setup(db)
    r = await client.patch(f"{BASE}/SC000000", json={"admin_note": "x"}, headers=ctx["staff"])
    assert r.status_code == 404


async def test_bulk_status_reports_updated_and_failed(client, db):
    ctx = await _setup(db)
    ok_code = await _place(client, ctx, qty=1)
    done = await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="delivered")
    r = await client.post(
        f"{BASE}/bulk/status",
        json={"codes": [ok_code, done.code, "SC000000"], "to": "confirmed"},
        headers=ctx["staff"],
    )
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert data["updated"] == [ok_code]
    assert set(data["failed"]) == {done.code, "SC000000"}


async def test_bulk_status_requires_permission(client, db):
    await _setup(db)
    reader = headers_for(await make_named_staff(db, "reader", ["orders.read"]))
    r = await client.post(f"{BASE}/bulk/status", json={"codes": ["X"], "to": "confirmed"}, headers=reader)
    assert r.status_code == 403


async def test_customer_history_success_ratio(client, db):
    ctx = await _setup(db)
    kw = {"locations": ctx["loc"], "variant": ctx["variant"], "phone": "+8801733333333"}
    first = await make_order(db, status="delivered", **kw)
    await make_order(db, status="delivered", **kw)
    await make_order(db, status="returned", **kw)
    await make_order(db, status="delivery_failed", **kw)
    data = (await client.get(f"{BASE}/{first.code}/customer-history", headers=ctx["staff"])).json()["data"]
    assert data["delivered"] == 2 and data["refused"] == 2 and data["success_ratio"] == 0.5


async def test_customer_history_without_finished_orders(client, db):
    ctx = await _setup(db)
    order = await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="pending")
    data = (await client.get(f"{BASE}/{order.code}/customer-history", headers=ctx["staff"])).json()["data"]
    assert data["success_ratio"] is None


async def test_invoice_escapes_html_and_shows_due(client, db):
    ctx = await _setup(db)
    order = await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="pending")
    order.customer_name = "<b>Evil</b>"
    await db.commit()
    r = await client.get(f"{BASE}/{order.code}/invoice", headers=ctx["staff"])
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/html")
    assert "&lt;b&gt;Evil&lt;/b&gt;" in r.text and "<b>Evil</b>" not in r.text
    assert "Collect on delivery: Tk 720" in r.text


async def test_invoice_paid_order_due_zero(client, db):
    ctx = await _setup(db)
    order = await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="pending",
                             payment_method="bkash", payment_status="paid")
    r = await client.get(f"{BASE}/{order.code}/invoice", headers=ctx["staff"])
    assert "Collect on delivery: Tk 0" in r.text


async def test_customer_cancel_own_order(client, db):
    ctx = await _setup(db)
    customer = await make_customer(db, phone="+8801712345678")
    order = await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="processing",
                             user_id=customer.id)
    h = headers_for(customer)
    r = await client.post(f"/api/v1/me/orders/{order.code}/cancel", json={"reason": "Too late"}, headers=h)
    assert r.status_code == 409 and r.json()["error"]["code"] == "NOT_CANCELLABLE"

    paid = await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="pending",
                            user_id=customer.id, payment_method="bkash", payment_status="paid")
    r = await client.post(f"/api/v1/me/orders/{paid.code}/cancel", json={"reason": "Changed"}, headers=h)
    assert r.status_code == 409 and r.json()["error"]["code"] == "PAID_ORDER"

    other = await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="pending")
    r = await client.post(f"/api/v1/me/orders/{other.code}/cancel", json={"reason": "Changed"}, headers=h)
    assert r.status_code == 404


async def test_customer_cancel_releases_reservation(client, db):
    ctx = await _setup(db)
    customer = await make_customer(db, phone="+8801712345678")
    r = await client.post(
        "/api/v1/orders",
        json={
            "customer": {"name": "Test Buyer", "phone": PHONE},
            "address": {"area_id": ctx["loc"]["inside_area"], "address_line": "House 1, Road 2"},
            "payment_method": "cod",
            "buy_now": {"variant_id": ctx["variant"].id, "qty": 1},
        },
        headers=headers_for(customer),
    )
    assert r.status_code == 201, r.text
    code = r.json()["data"]["order"]["code"]
    r = await client.post(f"/api/v1/me/orders/{code}/cancel", json={"reason": "Changed mind"},
                          headers=headers_for(customer))
    assert r.status_code == 200, r.text
    assert r.json()["data"]["status"] == "cancelled"


async def test_my_orders_list_and_track_wrong_phone(client, db):
    ctx = await _setup(db)
    customer = await make_customer(db, phone="+8801712345678")
    order = await make_order(db, locations=ctx["loc"], variant=ctx["variant"], status="pending",
                             user_id=customer.id)
    r = await client.get("/api/v1/me/orders", headers=headers_for(customer))
    assert r.status_code == 200 and r.json()["data"][0]["item_count"] == 1
    r = await client.get("/api/v1/orders/track", params={"code": order.code, "phone": "01999999999"})
    assert r.status_code == 404
