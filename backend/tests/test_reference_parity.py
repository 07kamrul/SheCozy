"""Tests for live brashopbd.com parity additions.

Covers view_count, multi-item 1-Click orders, blog search and admin filters.
"""

from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import ProductQuestion
from app.modules.content.models import BlogCategory, BlogPost
from app.modules.users.models import AuditLog
from tests.factories import headers_for, make_catalog, make_locations, make_staff

API = "/api/v1"


async def test_product_detail_increments_view_count_and_returns_active_viewers(
    client: AsyncClient, db: AsyncSession
) -> None:
    data = await make_catalog(db)
    slug = data["product"].slug

    first = (await client.get(f"{API}/products/{slug}")).json()["data"]
    second = (await client.get(f"{API}/products/{slug}")).json()["data"]

    assert first["view_count"] == 1
    assert second["view_count"] == 2
    assert second["active_viewers"] >= 1


async def test_one_click_order_supports_multi_item_quote_and_direct_order(
    client: AsyncClient, db: AsyncSession
) -> None:
    locs = await make_locations(db)
    cat = await make_catalog(db, stock=10, price="500")
    variant_id = cat["variant"].id

    quote_res = await client.post(
        f"{API}/checkout/quote",
        json={
            "area_id": locs["inside_area"],
            "payment_method": "cod",
            "phone": "01711223344",
            "items": [{"variant_id": variant_id, "qty": 2}],
        },
    )
    assert quote_res.status_code == 200
    q = quote_res.json()["data"]
    assert q["subtotal"] == "1000.00"
    assert q["shipping_fee"] == "70.00"
    assert q["grand_total"] == "1070.00"

    order_res = await client.post(
        f"{API}/orders",
        headers={"Idempotency-Key": "one-click-test-1"},
        json={
            "customer": {"name": "Sumaiya Akter", "phone": "01711223344"},
            "address": {"area_id": locs["inside_area"], "address_line": "House 10, Uttara, Dhaka"},
            "payment_method": "cod",
            "items": [{"variant_id": variant_id, "qty": 2}],
        },
    )
    assert order_res.status_code == 201
    order = order_res.json()["data"]["order"]
    assert order["grand_total"] == "1070.00"
    assert len(order["items"]) == 1
    assert order["items"][0]["qty"] == 2


async def test_blog_posts_supports_search_query_and_category(
    client: AsyncClient, db: AsyncSession
) -> None:
    cat = BlogCategory(slug="care-hygiene", name="Care & Hygiene")
    db.add(cat)
    await db.flush()
    db.add_all(
        [
            BlogPost(
                slug="bra-washing-guide",
                title="How to Wash Padded Bras",
                excerpt="Gentle hand wash tips",
                content_html="<p>Wash gently</p>",
                status="published",
                category_id=cat.id,
                published_at=datetime.now(UTC),
            ),
            BlogPost(
                slug="nightwear-fabrics",
                title="Best Cotton Nightwear Fabrics",
                excerpt="Breathable summer picks",
                content_html="<p>Cotton</p>",
                status="published",
                published_at=datetime.now(UTC),
            ),
        ]
    )
    await db.commit()

    res = (await client.get(f"{API}/blog/posts", params={"q": "padded"})).json()
    assert res["meta"]["total"] == 1
    assert res["data"][0]["slug"] == "bra-washing-guide"

    cat_res = (await client.get(f"{API}/blog/posts", params={"category": "care-hygiene"})).json()
    assert cat_res["meta"]["total"] == 1
    assert cat_res["data"][0]["slug"] == "bra-washing-guide"


async def test_admin_questions_unanswered_filter(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db)
    staff = await make_staff(db, ["reviews.moderate"])
    db.add_all(
        [
            ProductQuestion(
                product_id=cat["product"].id, guest_name="A", question="True to size?", status="pending"
            ),
            ProductQuestion(
                product_id=cat["product"].id,
                guest_name="B",
                question="Is it padded?",
                answer="Yes, lightly padded.",
                status="published",
            ),
        ]
    )
    await db.commit()

    unanswered = (
        await client.get(f"{API}/admin/questions", headers=headers_for(staff), params={"unanswered": "true"})
    ).json()
    answered = (
        await client.get(f"{API}/admin/questions", headers=headers_for(staff), params={"unanswered": "false"})
    ).json()

    assert unanswered["meta"]["total"] == 1
    assert unanswered["data"][0]["question"] == "True to size?"
    assert answered["meta"]["total"] == 1
    assert answered["data"][0]["question"] == "Is it padded?"


async def test_admin_audit_logs_date_range_filter(client: AsyncClient, db: AsyncSession) -> None:
    staff = await make_staff(db, ["audit.read"])
    today = datetime.now(UTC)
    old = today - timedelta(days=10)
    db.add_all(
        [
            AuditLog(action="old.event", entity_type="orders", entity_id="1", created_at=old),
            AuditLog(action="new.event", entity_type="orders", entity_id="2", created_at=today),
        ]
    )
    await db.commit()

    res = (
        await client.get(
            f"{API}/admin/audit-logs",
            headers=headers_for(staff),
            params={"date_from": today.date().isoformat(), "date_to": today.date().isoformat()},
        )
    ).json()

    assert [row["action"] for row in res["data"]] == ["new.event"]
