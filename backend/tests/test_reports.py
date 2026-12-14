"""Reports & dashboard: aggregates, finance P&L, CSV export, date validation and permissions."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import ProductQuestion, Review
from app.modules.content.models import Expense
from app.modules.orders.models import Payment, Refund, ReturnItem, ReturnRequest, Shipment
from app.modules.promotions.models import Coupon, CouponRedemption
from app.modules.reports.common import Period, csv_lines, today_local
from tests.factories import headers_for, make_catalog, make_customer, make_locations, make_staff
from tests.factories_extra import make_named_staff, make_order

API = "/api/v1"
PHONE_A, PHONE_B, PHONE_C = "+8801711111111", "+8801822222222", "+8801933333333"


async def _seed(db: AsyncSession) -> dict:
    loc = await make_locations(db)
    cat = await make_catalog(db)
    v = cat["variant"]
    customer = await make_customer(db, phone="+8801644444444")
    o1 = await make_order(
        db, locations=loc, variant=v, qty=2, discount=Decimal("100"), phone=PHONE_A, coupon_code="EID100"
    )
    o2 = await make_order(
        db, locations=loc, variant=v, phone=PHONE_B, payment_method="bkash", payment_status="paid"
    )
    o3 = await make_order(db, locations=loc, variant=v, status="returned", phone=PHONE_A)
    await make_order(db, locations=loc, variant=v, status="cancelled", phone=PHONE_C)
    await make_order(db, locations=loc, variant=v, status="pending", phone=PHONE_C, risk_score=70)
    await make_order(
        db, locations=loc, variant=v, phone=PHONE_B, created_at=datetime.now(UTC) - timedelta(days=45)
    )
    coupon = Coupon(code="EID100", type="fixed", value=Decimal("100"))
    rr = ReturnRequest(code="RT1", order_id=o3.id, type="return", reason="wrong_size", status="requested")
    db.add_all(
        [
            Shipment(
                order_id=o1.id,
                courier="steadfast",
                status="delivered",
                delivery_charge=Decimal("70"),
                cod_fee=Decimal("12.70"),
            ),
            Shipment(order_id=o2.id, courier="steadfast", status="delivered", delivery_charge=Decimal("70")),
            Shipment(order_id=o3.id, courier="pathao", status="returned", delivery_charge=Decimal("130")),
            Payment(order_id=o2.id, method="bkash", amount=Decimal("720"), status="succeeded"),
            Payment(order_id=o1.id, method="cod", amount=Decimal("1270"), status="pending"),
            Refund(order_id=o3.id, amount=Decimal("100"), method="bkash", status="completed"),
            Expense(category="ads", amount=Decimal("500"), spent_on=today_local()),
            Expense(category="packaging", amount=Decimal("200"), spent_on=today_local()),
            Expense(category="rent", amount=Decimal("9000"), spent_on=today_local() - timedelta(days=90)),
            coupon,
            rr,
            Review(product_id=cat["product"].id, user_id=customer.id, rating=5, status="pending"),
            ProductQuestion(product_id=cat["product"].id, guest_name="Mim", question="Padded?"),
        ]
    )
    await db.flush()
    db.add_all(
        [
            CouponRedemption(
                coupon_id=coupon.id, order_id=o1.id, phone=PHONE_A, discount_amount=Decimal("100")
            ),
            ReturnItem(return_request_id=rr.id, order_item_id=o3.items[0].id, qty=1),
        ]
    )
    await db.commit()
    return {"cat": cat}


@pytest.fixture
async def reporter(db: AsyncSession) -> dict[str, str]:
    return headers_for(await make_named_staff(db, "reporter", ["reports.read"]))


def test_period_previous_and_bounds() -> None:
    p = Period(today_local() - timedelta(days=6), today_local())
    assert p.days == 7
    assert p.previous().date_to == p.date_from - timedelta(days=1) and p.previous().days == 7
    assert p.end - p.start == timedelta(days=7)


def test_csv_neutralizes_formula_injection() -> None:
    text = "".join(csv_lines([{"name": "=HYPERLINK(1)", "n": 5, "x": None}], ["name", "n", "x"]))
    assert text.splitlines()[1] == "'=HYPERLINK(1),5,"


async def test_sales_report_totals_and_breakdowns(
    client: AsyncClient, db: AsyncSession, reporter: dict
) -> None:
    await _seed(db)
    data = (await client.get(f"{API}/admin/reports/sales", headers=reporter)).json()["data"]
    totals = data["totals"]
    assert totals["orders"] == 4 and totals["booked_total"] == "3430.00"
    assert totals["revenue"] == "1990.00" and totals["delivered_orders"] == 2
    assert totals["discounts"] == "100.00" and totals["shipping"] == "280.00" and totals["aov"] == "857.50"
    assert {b["key"]: b["orders"] for b in data["by_payment_method"]} == {"cod": 3, "bkash": 1}
    monthly = (
        await client.get(f"{API}/admin/reports/sales", params={"group_by": "month"}, headers=reporter)
    ).json()["data"]
    assert monthly["rows"][0]["period"] == today_local().replace(day=1).isoformat()


async def test_sales_report_csv_export(client: AsyncClient, db: AsyncSession, reporter: dict) -> None:
    await _seed(db)
    res = await client.get(f"{API}/admin/reports/sales", params={"format": "csv"}, headers=reporter)
    assert res.status_code == 200 and res.headers["content-type"].startswith("text/csv")
    assert "attachment" in res.headers["content-disposition"]
    lines = res.text.strip().splitlines()
    assert lines[0].startswith("period,orders,booked_total,revenue")
    assert len(lines) == 2


async def test_products_report_units_revenue_and_returns(
    client: AsyncClient, db: AsyncSession, reporter: dict
) -> None:
    await _seed(db)
    row = (await client.get(f"{API}/admin/reports/products", headers=reporter)).json()["data"]["rows"][0]
    assert row["units"] == 5 and row["booked_sales"] == "3250.00" and row["revenue"] == "1950.00"
    assert row["returned_units"] == 1 and row["return_rate"] == 20.0
    csv_res = await client.get(f"{API}/admin/reports/products", params={"format": "csv"}, headers=reporter)
    assert csv_res.text.splitlines()[0].startswith("product_id,product_name,units")


async def test_inventory_report_stock_value_and_cover_days(
    client: AsyncClient, db: AsyncSession, reporter: dict
) -> None:
    await _seed(db)
    data = (await client.get(f"{API}/admin/reports/inventory", headers=reporter)).json()["data"]
    rows = {r["sku"]: r for r in data["rows"]}
    main = rows["SC-PU-34-BLK"]
    assert main["stock_value"] == "3000.00" and main["sold_30d"] == 5 and main["cover_days"] == 60.0
    assert rows["SC-PU-36-BLK"]["is_low_stock"] is True and rows["SC-PU-36-BLK"]["cover_days"] is None
    assert data["totals"]["stock_value"] == "3000.00"
    assert data["totals"]["low_stock"] == 1 and data["totals"]["out_of_stock"] == 1
    csv_res = await client.get(f"{API}/admin/reports/inventory", params={"format": "csv"}, headers=reporter)
    assert len(csv_res.text.strip().splitlines()) == 3


async def test_customers_report_new_vs_returning_and_masking(
    client: AsyncClient, db: AsyncSession, reporter: dict
) -> None:
    await _seed(db)
    data = (await client.get(f"{API}/admin/reports/customers", headers=reporter)).json()["data"]
    assert data["customers"] == 3 and data["new_customers"] == 2 and data["returning_customers"] == 1
    assert data["repeat_rate"] == 66.7 and data["new_accounts"] == 1
    top = data["top_customers"]
    assert top[0]["revenue"] == "1270.00" and top[0]["phone"] == "017******11"
    full = headers_for(await make_staff(db, super_admin=True))
    top_full = (await client.get(f"{API}/admin/reports/customers", headers=full)).json()["data"][
        "top_customers"
    ]
    assert top_full[0]["phone"] == PHONE_A
    csv_res = await client.get(f"{API}/admin/reports/customers", params={"format": "csv"}, headers=reporter)
    assert csv_res.text.splitlines()[0] == "phone,name,orders,revenue"


async def test_couriers_and_coupons_reports(client: AsyncClient, db: AsyncSession, reporter: dict) -> None:
    await _seed(db)
    couriers = (await client.get(f"{API}/admin/reports/couriers", headers=reporter)).json()["data"]["rows"]
    by_name = {c["courier"]: c for c in couriers}
    assert by_name["steadfast"]["shipments"] == 2 and by_name["steadfast"]["delivered_pct"] == 100.0
    assert by_name["pathao"]["returned_pct"] == 100.0 and by_name["pathao"]["delivery_charges"] == "130.00"
    coupons = (await client.get(f"{API}/admin/reports/coupons", headers=reporter)).json()["data"]
    assert coupons["rows"] == [
        {"code": "EID100", "redemptions": 1, "discount_total": "100.00", "order_total": "1270.00"}
    ]
    assert coupons["total_discount"] == "100.00"
    for name in ("couriers", "coupons"):
        res = await client.get(f"{API}/admin/reports/{name}", params={"format": "csv"}, headers=reporter)
        assert res.headers["content-type"].startswith("text/csv")


async def test_finance_report_profit_and_loss(client: AsyncClient, db: AsyncSession) -> None:
    await _seed(db)
    h = headers_for(await make_named_staff(db, "accountant_x", ["reports.finance"]))
    d = (await client.get(f"{API}/admin/reports/finance", headers=h)).json()["data"]
    assert (
        d["gross_sales"] == "1950.00" and d["discounts"] == "100.00" and d["shipping_collected"] == "140.00"
    )
    assert d["net_sales"] == "1990.00" and d["cogs"] == "900.00" and d["gross_profit"] == "1090.00"
    assert d["logistics_cost"] == "282.70" and d["gateway_fees"] == "12.96" and d["refunds"] == "100.00"
    assert d["expenses"] == [
        {"category": "ads", "amount": "500.00"},
        {"category": "packaging", "amount": "200.00"},
    ]
    assert d["expenses_total"] == "700.00" and d["operating_profit"] == "-5.66"
    assert d["cod_receivable"] == "1990.00"
    res = await client.get(f"{API}/admin/reports/finance", params={"format": "csv"}, headers=h)
    lines = res.text.strip().splitlines()
    assert lines[0] == "metric,amount" and "operating_profit,-5.66" in lines


async def test_finance_requires_finance_permission(
    client: AsyncClient, db: AsyncSession, reporter: dict
) -> None:
    assert (await client.get(f"{API}/admin/reports/finance", headers=reporter)).status_code == 403


async def test_reports_permissions_and_auth(client: AsyncClient, db: AsyncSession) -> None:
    assert (await client.get(f"{API}/admin/reports/sales")).status_code == 401
    h = headers_for(await make_staff(db, ["orders.read"]))
    for name in ("sales", "products", "inventory", "customers", "couriers", "coupons"):
        assert (await client.get(f"{API}/admin/reports/{name}", headers=h)).status_code == 403
    assert (await client.get(f"{API}/admin/dashboard/summary", headers=h)).status_code == 403


async def test_report_date_validation(client: AsyncClient, reporter: dict) -> None:
    res = await client.get(
        f"{API}/admin/reports/sales",
        params={"date_from": "2026-02-10", "date_to": "2026-02-01"},
        headers=reporter,
    )
    assert res.status_code == 400 and res.json()["error"]["code"] == "INVALID_DATE_RANGE"
    res = await client.get(
        f"{API}/admin/reports/sales",
        params={"date_from": "2024-01-01", "date_to": "2026-01-01"},
        headers=reporter,
    )
    assert res.json()["error"]["code"] == "INVALID_DATE_RANGE"
    assert (
        await client.get(f"{API}/admin/reports/sales", params={"date_from": "nope"}, headers=reporter)
    ).status_code == 422
    assert (
        await client.get(f"{API}/admin/reports/sales", params={"group_by": "year"}, headers=reporter)
    ).status_code == 422
    empty = await client.get(
        f"{API}/admin/reports/sales",
        params={"date_from": "2026-01-01", "date_to": "2026-01-31"},
        headers=reporter,
    )
    assert empty.json()["data"]["totals"]["orders"] == 0


async def test_dashboard_summary_kpis_and_alerts(client: AsyncClient, db: AsyncSession) -> None:
    await _seed(db)
    h = headers_for(await make_named_staff(db, "ops", ["dashboard.read"]))
    d = (await client.get(f"{API}/admin/dashboard/summary", params={"range": "30d"}, headers=h)).json()[
        "data"
    ]
    k = d["kpis"]
    assert k["revenue"]["value"] == "1990.00" and k["revenue"]["previous"] == "720.00"
    assert k["revenue"]["change_pct"] == 176.4
    assert k["orders"]["value"] == 4 and k["aov"]["value"] == "857.50"
    assert k["delivered_rate"]["value"] == 66.7 and k["refusal_rate"]["value"] == 33.3
    assert k["new_customers"]["value"] == 1 and k["pending_confirmation"]["value"] == 1
    assert len(d["sales_series"]) == 30 and d["sales_series"][-1]["revenue"] == "1990.00"
    assert d["orders_by_status"] == {"delivered": 2, "returned": 1, "cancelled": 1, "pending": 1}
    assert d["top_products"][0]["units"] == 5
    assert d["alerts"] == {
        "pending_confirmation": 1,
        "low_stock_count": 1,
        "pending_returns": 1,
        "unanswered_questions": 1,
        "reviews_to_moderate": 1,
        "high_risk_orders": 1,
    }


async def test_dashboard_today_range_and_validation(client: AsyncClient, db: AsyncSession) -> None:
    h = headers_for(await make_staff(db, super_admin=True))
    d = (await client.get(f"{API}/admin/dashboard/summary", params={"range": "today"}, headers=h)).json()[
        "data"
    ]
    assert d["period"]["date_from"] == d["period"]["date_to"] == today_local().isoformat()
    assert d["kpis"]["revenue"]["change_pct"] is None and len(d["sales_series"]) == 1
    assert (
        await client.get(f"{API}/admin/dashboard/summary", params={"range": "1y"}, headers=h)
    ).status_code == 422
