"""Reviews (verified purchases only) and product Q&A with moderation."""

from decimal import Decimal

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import Product, ProductQuestion
from app.modules.reviews.service import display_name
from tests.factories import headers_for, make_catalog, make_customer, make_locations, make_staff
from tests.factories_extra import make_named_staff, make_order

API = "/api/v1"
SLUG = "soft-push-up-bra"


async def _setup(db: AsyncSession, status: str = "delivered") -> dict:
    loc = await make_locations(db)
    cat = await make_catalog(db)
    customer = await make_customer(db)
    order = await make_order(db, locations=loc, variant=cat["variant"], user_id=customer.id, status=status)
    return {"customer": customer, "order": order, "product": cat["product"], "loc": loc, "cat": cat}


def test_display_name_masks_last_name() -> None:
    assert display_name("Nusrat Jahan") == "Nusrat J."
    assert display_name("Rina") == "Rina"
    assert display_name(None) == "Customer"
    assert display_name("   ") == "Customer"


async def test_review_requires_delivered_order(client: AsyncClient, db: AsyncSession) -> None:
    ctx = await _setup(db, status="shipped")
    res = await client.post(
        f"{API}/products/{SLUG}/reviews", json={"rating": 5}, headers=headers_for(ctx["customer"])
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "NOT_VERIFIED_PURCHASE"


async def test_review_requires_login_and_valid_rating(client: AsyncClient, db: AsyncSession) -> None:
    ctx = await _setup(db)
    assert (await client.post(f"{API}/products/{SLUG}/reviews", json={"rating": 5})).status_code == 401
    h = headers_for(ctx["customer"])
    assert (
        await client.post(f"{API}/products/{SLUG}/reviews", json={"rating": 6}, headers=h)
    ).status_code == 422
    bad_img = {"rating": 4, "image_urls": ["javascript:alert(1)"]}
    assert (await client.post(f"{API}/products/{SLUG}/reviews", json=bad_img, headers=h)).status_code == 422
    missing = await client.post(f"{API}/products/nope/reviews", json={"rating": 5}, headers=h)
    assert missing.status_code == 404


async def test_verified_review_is_pending_and_one_per_order_item(
    client: AsyncClient, db: AsyncSession
) -> None:
    ctx = await _setup(db)
    h = headers_for(ctx["customer"])
    body = {"rating": 4, "title": "Comfy", "body": "Fits well"}
    res = await client.post(f"{API}/products/{SLUG}/reviews", json=body, headers=h)
    assert res.status_code == 201, res.text
    data = res.json()["data"]
    assert data["status"] == "pending" and data["is_verified_purchase"] is True
    assert data["order_item_id"] == ctx["order"].items[0].id
    dup = await client.post(f"{API}/products/{SLUG}/reviews", json=body, headers=h)
    assert dup.status_code == 409 and dup.json()["error"]["code"] == "ALREADY_REVIEWED"
    explicit = {**body, "order_item_id": ctx["order"].items[0].id}
    assert (await client.post(f"{API}/products/{SLUG}/reviews", json=explicit, headers=h)).status_code == 409
    foreign = {**body, "order_item_id": 9999}
    assert (await client.post(f"{API}/products/{SLUG}/reviews", json=foreign, headers=h)).status_code == 403
    assert (await client.get(f"{API}/products/{SLUG}/reviews")).json()["meta"]["total"] == 0


async def test_other_customer_cannot_review_someone_elses_purchase(
    client: AsyncClient, db: AsyncSession
) -> None:
    await _setup(db)
    stranger = await make_customer(db, phone="+8801722222222")
    res = await client.post(
        f"{API}/products/{SLUG}/reviews", json={"rating": 1}, headers=headers_for(stranger)
    )
    assert res.status_code == 403


async def test_moderation_publishes_and_recomputes_rating(client: AsyncClient, db: AsyncSession) -> None:
    ctx = await _setup(db)
    second = await make_order(
        db, locations=ctx["loc"], variant=ctx["cat"]["variant"], user_id=ctx["customer"].id
    )
    h = headers_for(ctx["customer"])
    await client.post(f"{API}/products/{SLUG}/reviews", json={"rating": 5}, headers=h)
    await client.post(
        f"{API}/products/{SLUG}/reviews", json={"rating": 2, "order_item_id": second.items[0].id}, headers=h
    )
    mod = headers_for(await make_staff(db, ["reviews.moderate"]))
    pending = (await client.get(f"{API}/admin/reviews", params={"status": "pending"}, headers=mod)).json()
    assert pending["meta"]["total"] == 2
    ids = [r["id"] for r in pending["data"]]
    for review_id in ids:
        res = await client.patch(
            f"{API}/admin/reviews/{review_id}", json={"status": "published", "reply": "Thanks!"}, headers=mod
        )
        assert res.status_code == 200 and res.json()["data"]["reply"] == "Thanks!"
    product = await db.get(Product, ctx["product"].id)
    await db.refresh(product)
    assert product.review_count == 2 and product.avg_rating == Decimal("3.5")

    public = (await client.get(f"{API}/products/{SLUG}/reviews")).json()
    assert public["meta"]["total"] == 2
    assert public["meta"]["facets"]["5"] == 1 and public["meta"]["facets"]["2"] == 1
    assert public["meta"]["facets"]["avg"] == 3.5
    assert public["data"][0]["author_name"] == "Customer"

    await client.patch(f"{API}/admin/reviews/{ids[0]}", json={"status": "rejected"}, headers=mod)
    await db.refresh(product)
    assert product.review_count == 1
    by_rating = await client.get(f"{API}/admin/reviews", params={"rating": 5}, headers=mod)
    assert by_rating.json()["meta"]["total"] == 1


async def test_admin_reviews_permissions_and_missing(client: AsyncClient, db: AsyncSession) -> None:
    assert (await client.get(f"{API}/admin/reviews")).status_code == 401
    h = headers_for(await make_named_staff(db, "orders_reader", ["orders.read"]))
    assert (await client.get(f"{API}/admin/reviews", headers=h)).status_code == 403
    mod = headers_for(await make_staff(db, super_admin=True))
    assert (
        await client.patch(f"{API}/admin/reviews/999", json={"status": "published"}, headers=mod)
    ).status_code == 404
    bad = await client.patch(f"{API}/admin/reviews/1", json={"status": "weird"}, headers=mod)
    assert bad.status_code == 422


async def test_empty_reviews_have_zero_facets(client: AsyncClient, db: AsyncSession) -> None:
    await make_catalog(db)
    res = (await client.get(f"{API}/products/{SLUG}/reviews")).json()
    assert res["meta"]["facets"] == {"1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "avg": 0.0, "total": 0}


# --- Questions ---
async def test_guest_question_requires_name_and_goes_to_moderation(
    client: AsyncClient, db: AsyncSession
) -> None:
    await make_catalog(db)
    res = await client.post(f"{API}/products/{SLUG}/questions", json={"question": "Is it padded?"})
    assert res.status_code == 400 and res.json()["error"]["code"] == "NAME_REQUIRED"
    res = await client.post(
        f"{API}/products/{SLUG}/questions", json={"question": "Is it padded?", "guest_name": "Mim Akter"}
    )
    assert res.status_code == 201 and res.json()["data"]["author_name"] == "Mim A."
    assert (await client.get(f"{API}/products/{SLUG}/questions")).json()["meta"]["total"] == 0
    short = await client.post(f"{API}/products/{SLUG}/questions", json={"question": "?", "guest_name": "Mim"})
    assert short.status_code == 422


async def test_logged_in_question_answer_and_publish(client: AsyncClient, db: AsyncSession) -> None:
    await make_catalog(db)
    customer = await make_customer(db)
    res = await client.post(
        f"{API}/products/{SLUG}/questions",
        json={"question": "Machine washable?"},
        headers=headers_for(customer),
    )
    qid = res.json()["data"]["id"]
    mod = headers_for(await make_staff(db, ["reviews.moderate"]))
    no_answer = await client.patch(f"{API}/admin/questions/{qid}", json={"status": "published"}, headers=mod)
    assert no_answer.json()["error"]["code"] == "ANSWER_REQUIRED"
    listing = await client.get(f"{API}/admin/questions", params={"status": "pending"}, headers=mod)
    assert listing.json()["data"][0]["product_name"] == "Soft Push Up Bra"
    done = await client.patch(
        f"{API}/admin/questions/{qid}",
        json={"answer": "Yes, gentle cycle.", "status": "published"},
        headers=mod,
    )
    assert done.status_code == 200 and done.json()["data"]["status"] == "published"
    public = (await client.get(f"{API}/products/{SLUG}/questions")).json()
    assert public["data"][0]["answer"] == "Yes, gentle cycle."
    assert (
        await client.patch(f"{API}/admin/questions/999", json={"answer": "x"}, headers=mod)
    ).status_code == 404


async def test_questions_hidden_for_inactive_product(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db)
    product = await db.get(Product, cat["product"].id)
    product.status = "archived"
    db.add(ProductQuestion(product_id=product.id, question="Old?", status="published", answer="Yes"))
    await db.commit()
    assert (await client.get(f"{API}/products/{SLUG}/questions")).status_code == 404
    assert (await client.get(f"{API}/products/{SLUG}/reviews")).status_code == 404
