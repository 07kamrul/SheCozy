"""Public endpoints served from the response cache: headers, and that every admin edit shows up at once."""

import gzip
import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.response_cache import response_cache
from app.core.tasks import drain
from app.modules.catalog.caching import seconds_until_schedule_change
from app.modules.catalog.models import Attribute, Brand, Product, ProductVariant, Review, SizeChart
from app.modules.content.models import BlogPost, Faq, Page
from app.modules.promotions.models import Banner, Campaign, CampaignProduct
from tests.factories import headers_for, make_catalog, make_customer, make_locations, make_staff

API = "/api/v1"
SLUG = "soft-push-up-bra"


async def _data(client: AsyncClient, path: str) -> Any:
    response = await client.get(f"{API}{path}")
    assert response.status_code == 200, response.text
    return response.json()["data"]


async def _admin(db: AsyncSession) -> dict[str, str]:
    return headers_for(await make_staff(db, super_admin=True))


# ---------- HTTP behaviour ----------
@pytest.mark.parametrize("path", [
    "/categories", "/categories/push-up-bra", "/brands", "/products", f"/products/{SLUG}",
    f"/products/{SLUG}/related", "/home", "/faqs", "/blog/posts", "/blog/categories", "/settings/public",
    "/app/config",
])
async def test_public_reads_hit_the_cache_with_the_same_body(
    client: AsyncClient, db: AsyncSession, path: str
) -> None:
    await make_catalog(db)

    first = await client.get(f"{API}{path}")
    second = await client.get(f"{API}{path}")

    assert (first.headers["x-cache"], second.headers["x-cache"]) == ("miss", "hit")
    live = {"view_count", "active_viewers"}
    bodies = [r.json() for r in (first, second)]
    for body in bodies:
        assert body["success"] is True and set(body) == {"success", "data", "error", "meta"}
        if isinstance(body["data"], dict):
            body["data"] = {k: v for k, v in body["data"].items() if k not in live}
    assert bodies[0] == bodies[1]


async def test_etag_revalidation_returns_empty_304(client: AsyncClient, db: AsyncSession) -> None:
    await make_catalog(db)
    first = await client.get(f"{API}/products")

    again = await client.get(f"{API}/products", headers={"If-None-Match": first.headers["etag"]})

    assert again.status_code == 304
    assert again.content == b""
    assert again.headers["etag"] == first.headers["etag"]
    assert first.headers["cache-control"] == "public, no-cache"


async def test_etag_changes_after_an_edit(client: AsyncClient, db: AsyncSession) -> None:
    catalog, admin = await make_catalog(db), await _admin(db)
    etag = (await client.get(f"{API}/products")).headers["etag"]

    await client.patch(f"{API}/admin/products/{catalog['product'].id}", headers=admin,
                       json={"name_en": "Renamed"})

    assert (await client.get(f"{API}/products", headers={"If-None-Match": etag})).status_code == 200


@pytest.mark.parametrize("path", ["/products", f"/products/{SLUG}"])
async def test_large_bodies_are_gzipped_only_when_accepted(
    client: AsyncClient, db: AsyncSession, path: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.core.cached_response.GZIP_MIN_BYTES", 100)
    await make_catalog(db)

    async with client.stream("GET", f"{API}{path}", headers={"Accept-Encoding": "gzip"}) as zipped:
        raw = b"".join([chunk async for chunk in zipped.aiter_raw()])
    plain = await client.get(f"{API}{path}", headers={"Accept-Encoding": "gzip;q=0, identity"})

    assert zipped.headers["content-encoding"] == "gzip"
    assert "content-encoding" not in plain.headers
    assert json.loads(gzip.decompress(raw))["success"] is True
    assert "Accept-Encoding" in zipped.headers["vary"] and "Accept-Encoding" in plain.headers["vary"]


async def test_unknown_query_parameters_share_one_entry(client: AsyncClient, db: AsyncSession) -> None:
    await make_catalog(db)
    await client.get(f"{API}/products")

    tracked = await client.get(f"{API}/products", params={"utm_source": "facebook"})
    filtered = await client.get(f"{API}/products", params={"in_stock": "true"})

    assert tracked.headers["x-cache"] == "hit"
    assert filtered.headers["x-cache"] == "miss"


async def test_missing_product_is_not_cached(client: AsyncClient, db: AsyncSession) -> None:
    assert (await client.get(f"{API}/products/{SLUG}")).status_code == 404
    await make_catalog(db)

    assert (await client.get(f"{API}/products/{SLUG}")).status_code == 200


async def test_private_and_admin_reads_never_use_the_cache(client: AsyncClient, db: AsyncSession) -> None:
    await make_catalog(db)
    admin, customer = await _admin(db), headers_for(await make_customer(db))

    for path, headers in (("/admin/products", admin), ("/admin/brands", admin), ("/me/wishlist", customer),
                          ("/cart", customer)):
        response = await client.get(f"{API}{path}", headers=headers)
        assert response.status_code == 200, path
        assert "x-cache" not in response.headers, path


# ---------- live counters ----------
async def test_views_are_counted_exactly_without_touching_updated_at(
    client: AsyncClient, db: AsyncSession
) -> None:
    await make_catalog(db)
    before = (await db.execute(select(Product.updated_at))).scalar_one()

    seen = [(await _data(client, f"/products/{SLUG}"))["view_count"] for _ in range(5)]
    await drain()

    views, updated_at = (await db.execute(select(Product.view_count, Product.updated_at))).one()
    assert seen == [1, 2, 3, 4, 5]
    assert views == 5
    assert updated_at == before


# ---------- admin edits: catalog ----------
async def test_product_edits_show_immediately(client: AsyncClient, db: AsyncSession) -> None:
    product, admin = (await make_catalog(db))["product"], await _admin(db)
    await _data(client, f"/products/{SLUG}")
    await _data(client, "/products")

    await client.patch(f"{API}/admin/products/{product.id}", headers=admin, json={"name_en": "New Name"})
    assert (await _data(client, f"/products/{SLUG}"))["name_en"] == "New Name"
    assert (await _data(client, "/products"))[0]["name_en"] == "New Name"

    await client.post(f"{API}/admin/products/bulk-status", headers=admin,
                      json={"product_ids": [product.id], "status": "draft"})
    assert await _data(client, "/products") == []
    assert (await client.get(f"{API}/products/{SLUG}")).status_code == 404


async def test_variant_edits_show_immediately(client: AsyncClient, db: AsyncSession) -> None:
    catalog, admin = await make_catalog(db, price="650"), await _admin(db)
    assert (await _data(client, f"/products/{SLUG}"))["price_min"] == "650.00"

    await client.patch(f"{API}/admin/variants/{catalog['variant'].id}", headers=admin, json={"price": "500"})
    assert (await _data(client, f"/products/{SLUG}"))["price_min"] == "500.00"

    res = await client.post(f"{API}/admin/products/{catalog['product'].id}/variants", headers=admin,
                            json={"sku": "CHEAP", "price": "400"})
    assert res.status_code == 201, res.text
    assert (await _data(client, f"/products/{SLUG}"))["price_min"] == "400.00"

    value_id = (await _data(client, f"/products/{SLUG}"))["attributes"][0]["values"][0]["id"]
    res = await client.post(f"{API}/admin/products/{catalog['product'].id}/variants/generate", headers=admin,
                            json={"value_ids_by_attribute": {"size": [value_id]}, "price": "300"})
    assert res.status_code == 200, res.text
    assert (await _data(client, f"/products/{SLUG}"))["price_min"] == "300.00"


async def test_category_brand_attribute_and_size_chart_edits_show_immediately(
    client: AsyncClient, db: AsyncSession
) -> None:
    catalog, admin = await make_catalog(db), await _admin(db)
    brand, chart = Brand(slug="acme", name="Acme"), SizeChart(name="Old chart", content={"tabs": []})
    db.add_all([brand, chart])
    await db.flush()
    await db.execute(update(Product).values(brand_id=brand.id, size_chart_id=chart.id))
    await db.commit()
    size = (await db.execute(select(Attribute).where(Attribute.code == "size"))).scalar_one()
    detail = await _data(client, f"/products/{SLUG}")
    assert (detail["brand"]["name"], detail["size_chart"]["name"]) == ("Acme", "Old chart")
    await _data(client, "/brands")
    await _data(client, "/categories")

    for path, body in ((f"brands/{brand.id}", {"name": "Bravo"}),
                       (f"size-charts/{chart.id}", {"name": "New chart"}),
                       (f"attribute-defs/{size.id}", {"name_en": "Cup"}),
                       (f"categories/{catalog['category'].id}", {"name_en": "Bras"})):
        res = await client.patch(f"{API}/admin/{path}", headers=admin, json=body)
        assert res.status_code == 200, res.text
        # read between edits so each edit has to clear a warm cache by itself
        detail = await _data(client, f"/products/{SLUG}")

    assert (detail["brand"]["name"], detail["size_chart"]["name"]) == ("Bravo", "New chart")
    assert [a["name_en"] for a in detail["attributes"]] == ["Cup", "Color"]
    assert detail["categories"][0]["name_en"] == "Bras"
    assert (await _data(client, "/brands"))[0]["name"] == "Bravo"
    assert (await _data(client, "/categories"))[0]["name_en"] == "Bras"


async def test_published_review_updates_the_cached_rating(client: AsyncClient, db: AsyncSession) -> None:
    product, admin = (await make_catalog(db))["product"], await _admin(db)
    review = Review(product_id=product.id, user_id=(await make_customer(db)).id, rating=4, status="pending")
    db.add(review)
    await db.commit()
    assert (await _data(client, f"/products/{SLUG}"))["review_count"] == 0

    res = await client.patch(f"{API}/admin/reviews/{review.id}", headers=admin, json={"status": "published"})

    assert res.status_code == 200, res.text
    detail = await _data(client, f"/products/{SLUG}")
    assert (detail["review_count"], detail["avg_rating"]) == (1, "4.0")


# ---------- admin edits: promotions ----------
@pytest.mark.parametrize("platform", ["web", "app"])
async def test_banner_and_section_edits_show_on_home_immediately(
    client: AsyncClient, db: AsyncSession, platform: str
) -> None:
    admin, home = await _admin(db), f"/home?platform={platform}"
    assert await _data(client, home) == {"banners": [], "side_banners": [], "sections": []}

    created = await client.post(f"{API}/admin/banners", headers=admin, json={"image_desktop": "/a.webp"})
    banner = created.json()
    assert len((await _data(client, home))["banners"]) == 1

    await client.post(f"{API}/admin/home-sections", headers=admin, json={"type": "flash_deal"})
    assert len((await _data(client, home))["sections"]) == 1

    await client.delete(f"{API}/admin/banners/{banner['data']['id']}", headers=admin)
    assert (await _data(client, home))["banners"] == []


async def test_campaign_discount_shows_immediately_and_is_applied_once(
    client: AsyncClient, db: AsyncSession
) -> None:
    product, admin = (await make_catalog(db, price="1000"))["product"], await _admin(db)
    assert (await _data(client, "/products"))[0]["price"] == "1000.00"
    created = await client.post(f"{API}/admin/campaigns", headers=admin,
                                json={"slug": "flash", "name": "Flash", "product_ids": []})
    campaign_id = created.json()["data"]["id"]
    assert (await _data(client, "/collections/flash"))["products"] == []

    res = await client.post(f"{API}/admin/campaigns/{campaign_id}/products", headers=admin,
                            params={"product_id": product.id, "discount_percent": 20})
    assert res.status_code == 201, res.text

    card = (await _data(client, "/collections/flash"))["products"][0]
    assert (card["price"], card["compare_at_price"], card["discount_percent"]) == ("800.00", "1000.00", 20)
    assert (await _data(client, "/products"))[0]["price"] == "800.00"
    assert (await _data(client, f"/products/{SLUG}"))["price_min"] == "800.00"

    await client.patch(f"{API}/admin/campaigns/{campaign_id}", headers=admin, json={"is_active": False})
    assert (await _data(client, "/products"))[0]["price"] == "1000.00"


async def test_schedule_change_is_the_next_active_start_or_end(db: AsyncSession) -> None:
    now = datetime.now(UTC)
    assert await seconds_until_schedule_change(db) is None
    db.add_all([
        Campaign(slug="running", name="A", starts_at=now - timedelta(hours=1),
                 ends_at=now + timedelta(minutes=30)),
        Campaign(slug="off", name="B", starts_at=now + timedelta(minutes=1), is_active=False),
        Banner(image_desktop="/x.webp", starts_at=now + timedelta(minutes=10)),
    ])
    await db.commit()

    seconds = await seconds_until_schedule_change(db)

    assert seconds is not None and 590 < seconds <= 600


@pytest.mark.parametrize("path", [
    "/products", f"/products/{SLUG}", f"/products/{SLUG}/related", "/collections/flash", "/home",
])
async def test_priced_pages_expire_when_a_deal_ends(
    client: AsyncClient, db: AsyncSession, monkeypatch: pytest.MonkeyPatch, path: str
) -> None:
    product = (await make_catalog(db, price="1000"))["product"]
    ends_at = datetime.now(UTC) + timedelta(seconds=20)
    db.add(Campaign(slug="flash", name="Flash", ends_at=ends_at,
                    products=[CampaignProduct(product_id=product.id, discount_percent=Decimal("50"))]))
    await db.commit()
    clock = response_cache._clock
    await _data(client, path)
    assert (await client.get(f"{API}{path}")).headers["x-cache"] == "hit"

    # 21s later on the cache's clock: inside the normal 60s freshness, but past the end of the deal
    monkeypatch.setattr(response_cache, "_clock", lambda: clock() + 21)

    assert (await client.get(f"{API}{path}")).headers["x-cache"] == "miss"


# ---------- stock ----------
async def _in_stock(client: AsyncClient) -> tuple[bool, bool]:
    detail, cards = await _data(client, f"/products/{SLUG}"), await _data(client, "/products")
    return detail["in_stock"], cards[0]["in_stock"]


async def test_restocking_shows_immediately(client: AsyncClient, db: AsyncSession) -> None:
    catalog, admin = await make_catalog(db, stock=0), await _admin(db)
    assert await _in_stock(client) == (False, False)

    res = await client.post(f"{API}/admin/inventory/adjustments", headers=admin, json={
        "variant_id": catalog["variant"].id, "qty_delta": 5, "type": "adjustment", "reason": "Found stock"})

    assert res.status_code == 201, res.text
    assert await _in_stock(client) == (True, True)


async def test_receiving_a_purchase_order_shows_immediately(client: AsyncClient, db: AsyncSession) -> None:
    catalog, admin = await make_catalog(db, stock=0), await _admin(db)
    supplier = await client.post(f"{API}/admin/suppliers", headers=admin, json={"name": "Dhaka Textiles"})
    po = await client.post(f"{API}/admin/purchase-orders", headers=admin, json={
        "supplier_id": supplier.json()["data"]["id"],
        "items": [{"variant_id": catalog["variant"].id, "qty_ordered": 5, "unit_cost": 300}]})
    assert po.status_code == 201, po.text
    assert await _in_stock(client) == (False, False)

    order = po.json()["data"]
    res = await client.post(f"{API}/admin/purchase-orders/{order['id']}/receive", headers=admin, json={
        "lines": [{"item_id": order["items"][0]["id"], "qty_received": 5}]})

    assert res.status_code == 200, res.text
    assert await _in_stock(client) == (True, True)


async def test_cancelling_an_order_returns_the_last_item_to_the_shop(
    client: AsyncClient, db: AsyncSession
) -> None:
    locations, catalog, admin = await make_locations(db), await make_catalog(db, stock=1), await _admin(db)
    placed = await client.post(f"{API}/orders", headers={"Idempotency-Key": "cache-cancel-1"}, json={
        "customer": {"name": "Sumaiya Akter", "phone": "01711223344"},
        "address": {"area_id": locations["inside_area"], "address_line": "House 10, Uttara, Dhaka"},
        "payment_method": "cod", "items": [{"variant_id": catalog["variant"].id, "qty": 1}]})
    assert placed.status_code == 201, placed.text
    assert await _in_stock(client) == (False, False)

    code = placed.json()["data"]["order"]["code"]
    res = await client.post(f"{API}/admin/orders/{code}/status", headers=admin,
                            json={"to": "cancelled", "note": "Customer asked"})

    assert res.status_code == 200, res.text
    assert await _in_stock(client) == (True, True)


# ---------- admin edits: content ----------
async def test_content_edits_show_immediately(client: AsyncClient, db: AsyncSession) -> None:
    admin = await _admin(db)
    page = Page(slug="about", title_en="About")
    faq = Faq(group="General", question_en="Q one?", answer_en="A")
    post = BlogPost(slug="care", title="Care", status="published", published_at=datetime.now(UTC))
    db.add_all([page, faq, post])
    await db.commit()
    for path in ("/pages/about", "/faqs", "/blog/posts", "/blog/posts/care", "/blog/categories",
                 "/settings/public"):
        await _data(client, path)

    await client.patch(f"{API}/admin/pages/{page.id}", headers=admin, json={"title_en": "About us"})
    assert (await _data(client, "/pages/about"))["title_en"] == "About us"

    await client.patch(f"{API}/admin/faqs/{faq.id}", headers=admin, json={"question_en": "Q two?"})
    assert (await _data(client, "/faqs"))[0]["items"][0]["question_en"] == "Q two?"

    await client.patch(f"{API}/admin/blog/posts/{post.id}", headers=admin, json={"title": "Care guide"})
    assert (await _data(client, "/blog/posts/care"))["title"] == "Care guide"
    assert (await _data(client, "/blog/posts"))[0]["title"] == "Care guide"

    await client.post(f"{API}/admin/blog/posts", headers=admin,
                      json={"title": "Second", "content_html": "<p>x</p>", "status": "published"})
    assert len(await _data(client, "/blog/posts")) == 2

    await client.delete(f"{API}/admin/blog/posts/{post.id}", headers=admin)
    assert [p["title"] for p in await _data(client, "/blog/posts")] == ["Second"]

    await client.post(f"{API}/admin/blog/categories", headers=admin, json={"slug": "tips", "name": "Tips"})
    assert [c["name"] for c in await _data(client, "/blog/categories")] == ["Tips"]

    await client.put(f"{API}/admin/settings/hotline", headers=admin,
                     json={"value": "16xxx", "is_public": True})
    assert (await _data(client, "/settings/public"))["hotline"] == "16xxx"


async def test_importer_clears_catalog_and_content(client: AsyncClient, db: AsyncSession) -> None:
    from scripts.import_scraped import invalidate_storefront_caches

    await make_catalog(db)
    await _data(client, "/products")
    await _data(client, "/faqs")
    await db.execute(update(ProductVariant).values(price=Decimal("99")))
    db.add(Faq(group="General", question_en="New?", answer_en="Yes"))
    await db.commit()

    await invalidate_storefront_caches()

    assert (await _data(client, "/products"))[0]["price"] == "99.00"
    assert len(await _data(client, "/faqs")) == 1
