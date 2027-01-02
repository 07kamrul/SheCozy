"""Content module: CMS pages, FAQs, blog, settings, newsletter, contact, expenses and affiliates."""

from datetime import date
from decimal import Decimal

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.tasks import drain
from app.modules.content.affiliates import CODE_ALPHABET, new_affiliate_code
from app.modules.content.models import BlogCategory, BlogPost, Faq, NewsletterSubscriber, Page, Setting
from app.modules.notifications.providers import SENT_MESSAGES
from app.modules.users.models import AuditLog, User
from tests.factories import headers_for, make_catalog, make_customer, make_locations, make_staff
from tests.factories_extra import make_named_staff, make_order

API = "/api/v1"


# --- Public pages / FAQs ---
async def test_public_page_returns_active_page_and_404_for_inactive(
    client: AsyncClient, db: AsyncSession
) -> None:
    db.add_all(
        [
            Page(slug="about", title_en="About", content_en="<p>Hi</p>"),
            Page(slug="hidden", title_en="Hidden", is_active=False),
        ]
    )
    await db.commit()
    res = await client.get(f"{API}/pages/about")
    assert res.status_code == 200
    assert res.json()["data"]["title_en"] == "About"
    assert (await client.get(f"{API}/pages/hidden")).status_code == 404
    assert (await client.get(f"{API}/pages/missing")).json()["error"]["code"] == "NOT_FOUND"


async def test_faqs_are_grouped_and_ordered(client: AsyncClient, db: AsyncSession) -> None:
    db.add_all(
        [
            Faq(group="Delivery", question_en="How long?", answer_en="2 days", sort_order=2),
            Faq(group="Delivery", question_en="Cost?", answer_en="70", sort_order=1),
            Faq(group="Returns", question_en="Policy?", answer_en="72h"),
        ]
    )
    await db.commit()
    data = (await client.get(f"{API}/faqs")).json()["data"]
    assert [g["group"] for g in data] == ["Delivery", "Returns"]
    assert [i["question_en"] for i in data[0]["items"]] == ["Cost?", "How long?"]


# --- Blog ---
async def _seed_blog(db: AsyncSession) -> BlogCategory:
    cat = BlogCategory(slug="tips", name="Tips")
    other = BlogCategory(slug="news", name="News")
    db.add_all([cat, other])
    await db.flush()
    db.add_all(
        [
            BlogPost(slug="fit-guide", title="Fit guide", status="published", category_id=cat.id),
            BlogPost(slug="launch", title="Launch", status="published", category_id=other.id),
            BlogPost(slug="draft-post", title="Draft", status="draft", category_id=cat.id),
        ]
    )
    await db.commit()
    return cat


async def test_blog_lists_only_published_posts_and_filters_by_category(
    client: AsyncClient, db: AsyncSession
) -> None:
    await _seed_blog(db)
    res = (await client.get(f"{API}/blog/posts")).json()
    assert res["meta"]["total"] == 2
    filtered = (await client.get(f"{API}/blog/posts", params={"category": "tips"})).json()
    assert [p["slug"] for p in filtered["data"]] == ["fit-guide"]
    assert (await client.get(f"{API}/blog/posts/fit-guide")).status_code == 200
    assert (await client.get(f"{API}/blog/posts/draft-post")).status_code == 404
    cats = (await client.get(f"{API}/blog/categories")).json()["data"]
    assert {c["slug"] for c in cats} == {"tips", "news"}


async def test_admin_blog_post_sanitizes_html_autoslugs_and_stamps_published_at(
    client: AsyncClient, db: AsyncSession
) -> None:
    editor = await make_staff(db, ["content.read", "content.write"])
    h = headers_for(editor)
    body = {"title": "Best Bra Fit Tips!", "content_html": "<p>Hi</p><script>alert(1)</script>"}
    res = await client.post(f"{API}/admin/blog/posts", json=body, headers=h)
    assert res.status_code == 201, res.text
    post = res.json()["data"]
    assert post["slug"] == "best-bra-fit-tips"
    assert "<script>" not in post["content_html"]
    assert post["published_at"] is None and post["author_id"] == editor.id

    upd = await client.patch(f"{API}/admin/blog/posts/{post['id']}", json={"status": "published"}, headers=h)
    assert upd.json()["data"]["published_at"] is not None
    first_published = upd.json()["data"]["published_at"]
    again = await client.patch(f"{API}/admin/blog/posts/{post['id']}", json={"title": "Renamed"}, headers=h)
    assert again.json()["data"]["published_at"] == first_published

    dup = await client.post(f"{API}/admin/blog/posts", json=body, headers=h)
    assert dup.status_code == 409
    listing = await client.get(
        f"{API}/admin/blog/posts", params={"status": "published", "q": "Renamed"}, headers=h
    )
    assert listing.json()["meta"]["total"] == 1
    assert (await client.get(f"{API}/admin/blog/posts/{post['id']}", headers=h)).status_code == 200
    assert (await client.delete(f"{API}/admin/blog/posts/{post['id']}", headers=h)).status_code == 200
    assert (await client.get(f"{API}/admin/blog/posts/{post['id']}", headers=h)).status_code == 404


async def test_a_blog_post_is_shown_and_found_in_both_languages(
    client: AsyncClient, db: AsyncSession
) -> None:
    h = headers_for(await make_staff(db, ["content.read", "content.write"]))
    body = {
        "title": "How to wash lace",
        "excerpt": "Cool water only.",
        "content_html": "<p>Gently.</p>",
        "title_bn": "লেস ধোয়ার নিয়ম",
        "excerpt_bn": "শুধু ঠান্ডা পানি।",
        "content_html_bn": "<p>আলতো করে।</p><script>alert(1)</script>",
        "status": "published",
    }
    post = (await client.post(f"{API}/admin/blog/posts", json=body, headers=h)).json()["data"]
    await client.post(f"{API}/admin/blog/posts", json={"title": "Other", "status": "published"}, headers=h)

    async def found(words: str) -> list[dict]:
        return (await client.get(f"{API}/blog/posts", params={"q": words})).json()["data"]

    shown = (await client.get(f"{API}/blog/posts/{post['slug']}")).json()["data"]
    assert post["slug"] == "how-to-wash-lace"
    assert (shown["title_bn"], shown["excerpt_bn"]) == ("লেস ধোয়ার নিয়ম", "শুধু ঠান্ডা পানি।")
    assert shown["content_html_bn"] == "<p>আলতো করে।</p>", "cleaned like the English text"
    titles = [(body["title"], body["title_bn"])]
    for words in ("lace", "cool", "ধোয়ার", "ঠান্ডা"):
        assert [(p["title"], p["title_bn"]) for p in await found(words)] == titles, words
    listed = await client.get(f"{API}/admin/blog/posts", params={"q": "ধোয়ার"}, headers=h)
    assert [p["id"] for p in listed.json()["data"]] == [post["id"]]


async def test_the_bangla_text_of_a_blog_post_can_be_added_later(
    client: AsyncClient, db: AsyncSession
) -> None:
    h = headers_for(await make_staff(db, ["content.read", "content.write"]))
    created = await client.post(f"{API}/admin/blog/posts", json={"title": "Fit guide"}, headers=h)
    post = created.json()["data"]
    assert (post["title_bn"], post["excerpt_bn"], post["content_html_bn"]) == (None, None, None)

    changed = await client.patch(
        f"{API}/admin/blog/posts/{post['id']}",
        json={"title_bn": "ফিটিং গাইড", "content_html_bn": "<p onclick='x()'>ফিতা নিন।</p>"},
        headers=h,
    )

    saved = changed.json()["data"]
    assert (saved["title"], saved["title_bn"]) == ("Fit guide", "ফিটিং গাইড")
    assert saved["content_html_bn"] == "<p>ফিতা নিন।</p>"


async def test_admin_blog_requires_permissions(client: AsyncClient, db: AsyncSession) -> None:
    assert (await client.get(f"{API}/admin/blog/posts")).status_code == 401
    reader = await make_staff(db, ["content.read"])
    res = await client.post(f"{API}/admin/blog/posts", json={"title": "Hello"}, headers=headers_for(reader))
    assert res.status_code == 403
    customer = await make_customer(db)
    assert (await client.get(f"{API}/admin/blog/posts", headers=headers_for(customer))).status_code == 403


async def test_admin_pages_crud_sanitizes_content(client: AsyncClient, db: AsyncSession) -> None:
    h = headers_for(await make_staff(db, super_admin=True))
    body = {"slug": "privacy", "title_en": "Privacy", "content_en": "<p>ok</p><img src=x onerror=alert(1)>"}
    res = await client.post(f"{API}/admin/pages", json=body, headers=h)
    assert res.status_code == 201
    assert "onerror" not in res.json()["data"]["content_en"]
    bad = await client.post(f"{API}/admin/pages", json={"slug": "Bad Slug", "title_en": "x"}, headers=h)
    assert bad.status_code == 422


# --- Settings ---
async def test_public_settings_and_app_config(client: AsyncClient, db: AsyncSession) -> None:
    db.add_all(
        [
            Setting(key="brand", value={"name": "SheCozy"}, is_public=True),
            Setting(key="secret_thing", value="hidden", is_public=False),
            Setting(
                key="app_config",
                value={
                    "min_supported_version": "1.2.0",
                    "maintenance": True,
                    "feature_flags": {"image_search": True},
                },
            ),
        ]
    )
    await db.commit()
    public = (await client.get(f"{API}/settings/public")).json()["data"]
    assert public == {"brand": {"name": "SheCozy"}}
    cfg = (await client.get(f"{API}/app/config")).json()["data"]
    assert cfg["min_supported_version"] == "1.2.0" and cfg["maintenance"] is True
    assert cfg["feature_flags"] == {"image_search": True}


async def test_app_config_defaults_when_missing(client: AsyncClient) -> None:
    cfg = (await client.get(f"{API}/app/config")).json()["data"]
    assert cfg["maintenance"] is False and cfg["min_supported_version"] == "1.0.0"


async def test_admin_settings_get_put_and_permissions(client: AsyncClient, db: AsyncSession) -> None:
    reader = await make_staff(db, ["settings.read"])
    writer = await make_named_staff(db, "settings_writer", ["settings.read", "settings.write"])
    assert (await client.get(f"{API}/admin/settings/brand", headers=headers_for(reader))).status_code == 404
    denied = await client.put(f"{API}/admin/settings/brand", json={"value": 1}, headers=headers_for(reader))
    assert denied.status_code == 403
    res = await client.put(
        f"{API}/admin/settings/brand",
        json={"value": {"name": "SC"}, "is_public": True},
        headers=headers_for(writer),
    )
    assert res.status_code == 200 and res.json()["data"]["is_public"] is True
    res = await client.put(
        f"{API}/admin/settings/brand", json={"value": {"name": "SheCozy"}}, headers=headers_for(writer)
    )
    assert res.json()["data"] == {"key": "brand", "value": {"name": "SheCozy"}, "is_public": True}
    got = await client.get(f"{API}/admin/settings/brand", headers=headers_for(reader))
    assert got.json()["data"]["value"] == {"name": "SheCozy"}
    listing = await client.get(f"{API}/admin/settings", headers=headers_for(reader))
    assert len(listing.json()["data"]) == 1
    audits = (await db.execute(select(AuditLog).where(AuditLog.entity_type == "settings"))).scalars().all()
    assert len(audits) == 2


async def test_admin_settings_rejects_invalid_key_and_app_config(
    client: AsyncClient, db: AsyncSession
) -> None:
    h = headers_for(await make_staff(db, super_admin=True))
    assert (
        await client.put(f"{API}/admin/settings/Bad-Key!", json={"value": 1}, headers=h)
    ).status_code == 422
    res = await client.put(f"{API}/admin/settings/app_config", json={"value": "nope"}, headers=h)
    assert res.json()["error"]["code"] == "INVALID_SETTING"
    res = await client.put(
        f"{API}/admin/settings/app_config", json={"value": {"maintenance": "maybe"}}, headers=h
    )
    assert res.status_code == 400


# --- Newsletter ---
async def test_newsletter_is_idempotent_and_exports_csv(client: AsyncClient, db: AsyncSession) -> None:
    for email in ("Rina@Example.com", "rina@example.com", "mim@example.com"):
        assert (await client.post(f"{API}/newsletter", json={"email": email})).status_code == 200
    count = len((await db.execute(select(NewsletterSubscriber))).scalars().all())
    assert count == 2
    assert (await client.post(f"{API}/newsletter", json={"email": "not-an-email"})).status_code == 422
    h = headers_for(await make_staff(db, ["marketing.read"]))
    res = await client.get(f"{API}/admin/newsletter/export", headers=h)
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/csv")
    lines = res.text.strip().splitlines()
    assert lines[0] == "email,subscribed_at" and len(lines) == 3


async def test_newsletter_export_requires_permission(client: AsyncClient, db: AsyncSession) -> None:
    h = headers_for(await make_staff(db, ["content.read"]))
    assert (await client.get(f"{API}/admin/newsletter/export", headers=h)).status_code == 403


# --- Contact ---
async def test_contact_enqueues_support_email(client: AsyncClient, db: AsyncSession) -> None:
    db.add(Setting(key="support_email", value="help@shecozy.test"))
    await db.commit()
    body = {"name": "Rina", "phone": "01712345678", "message": "Where is my order?"}
    res = await client.post(f"{API}/contact", json=body)
    assert res.status_code == 202
    await drain()
    sent = [m for m in SENT_MESSAGES if m.get("to") == "help@shecozy.test"]
    assert sent and "Where is my order?" in sent[0]["body"]


async def test_contact_recipient_setting_wins_over_support_email(
    client: AsyncClient, db: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "contact_recipient", "owner@shecozy.test")
    db.add(Setting(key="support_email", value="help@shecozy.test"))
    await db.commit()
    body = {"name": "Rina", "phone": "01712345678", "message": "Where is my order?"}
    assert (await client.post(f"{API}/contact", json=body)).status_code == 202
    await drain()
    assert [m["to"] for m in SENT_MESSAGES] == ["owner@shecozy.test"]


async def test_contact_validates_phone_and_rate_limits_per_phone(client: AsyncClient) -> None:
    bad = await client.post(
        f"{API}/contact", json={"name": "Rina", "phone": "0123456789", "message": "Hello there"}
    )
    assert bad.json()["error"]["code"] == "INVALID_PHONE"
    body = {"name": "Rina", "phone": "01712345678", "message": "Hello there"}
    for _ in range(3):
        assert (await client.post(f"{API}/contact", json=body)).status_code == 202
    assert (await client.post(f"{API}/contact", json=body)).status_code == 429
    assert (await client.post(f"{API}/contact", json={"name": "R", "phone": "x"})).status_code == 422


# --- Expenses ---
async def test_expenses_crud_permissions(client: AsyncClient, db: AsyncSession) -> None:
    accountant = await make_staff(db, ["reports.finance", "finance.write"])
    viewer = await make_named_staff(db, "report_viewer", ["reports.read"])
    body = {"category": "ads", "amount": "1500.50", "spent_on": str(date.today()), "note": "FB ads"}
    res = await client.post(f"{API}/admin/expenses", json=body, headers=headers_for(accountant))
    assert res.status_code == 201 and res.json()["data"]["amount"] == "1500.50"
    assert (await client.get(f"{API}/admin/expenses", headers=headers_for(viewer))).status_code == 403
    bad = await client.post(
        f"{API}/admin/expenses", json={**body, "category": "party"}, headers=headers_for(accountant)
    )
    assert bad.status_code == 422
    neg = await client.post(
        f"{API}/admin/expenses", json={**body, "amount": "-5"}, headers=headers_for(accountant)
    )
    assert neg.status_code == 422


# --- Affiliates ---
async def test_affiliate_apply_approve_and_stats(client: AsyncClient, db: AsyncSession) -> None:
    customer = await make_customer(db)
    ch = headers_for(customer)
    assert (await client.get(f"{API}/me/affiliate", headers=ch)).json()["data"]["status"] == "none"
    body = {
        "full_address": "House 1, Mirpur, Dhaka",
        "channel_description": "Facebook page with 20k followers",
    }
    res = await client.post(f"{API}/me/affiliate/apply", json=body, headers=ch)
    assert res.status_code == 201 and res.json()["data"]["status"] == "pending"
    assert (await client.post(f"{API}/me/affiliate/apply", json=body, headers=ch)).status_code == 409

    marketer = await make_staff(db, ["marketing.read", "marketing.write"])
    mh = headers_for(marketer)
    listing = (await client.get(f"{API}/admin/affiliates", params={"status": "pending"}, headers=mh)).json()
    app_id = listing["data"][0]["id"]
    approved = await client.post(
        f"{API}/admin/affiliates/{app_id}/approve", json={"commission_percent": "10"}, headers=mh
    )
    code = approved.json()["data"]["affiliate_code"]
    assert code.startswith("SCAF") and len(code) == 10
    assert (await client.post(f"{API}/admin/affiliates/{app_id}/approve", headers=mh)).status_code == 409

    loc = await make_locations(db)
    cat = await make_catalog(db)
    await make_order(db, locations=loc, variant=cat["variant"], affiliate_user_id=customer.id)
    await make_order(
        db, locations=loc, variant=cat["variant"], affiliate_user_id=customer.id, status="pending"
    )
    mine = (await client.get(f"{API}/me/affiliate", headers=ch)).json()["data"]
    assert mine["status"] == "approved" and mine["affiliate_code"] == code
    assert mine["stats"]["delivered_orders"] == 1
    assert Decimal(mine["stats"]["commission"]) == Decimal("72.00")


async def test_affiliate_reject_allows_reapply_and_requires_auth(
    client: AsyncClient, db: AsyncSession
) -> None:
    body = {"full_address": "House 1, Mirpur, Dhaka", "channel_description": "Instagram reels creator"}
    assert (await client.post(f"{API}/me/affiliate/apply", json=body)).status_code == 401
    customer = await make_customer(db)
    ch = headers_for(customer)
    await client.post(f"{API}/me/affiliate/apply", json=body, headers=ch)
    mh = headers_for(await make_staff(db, super_admin=True))
    app_id = (await client.get(f"{API}/admin/affiliates", headers=mh)).json()["data"][0]["id"]
    rejected = await client.post(f"{API}/admin/affiliates/{app_id}/reject", headers=mh)
    assert rejected.json()["data"]["status"] == "rejected"
    assert (await client.get(f"{API}/me/affiliate", headers=ch)).json()["data"]["affiliate_code"] is None
    again = await client.post(f"{API}/me/affiliate/apply", json=body, headers=ch)
    assert again.json()["data"]["status"] == "pending"
    assert (await client.post(f"{API}/admin/affiliates/999/approve", headers=mh)).status_code == 404
    short = await client.post(f"{API}/me/affiliate/apply", json={"full_address": "x"}, headers=ch)
    assert short.status_code == 422


async def test_admin_affiliates_requires_marketing_permission(client: AsyncClient, db: AsyncSession) -> None:
    h = headers_for(await make_staff(db, ["content.read"]))
    assert (await client.get(f"{API}/admin/affiliates", headers=h)).status_code == 403


async def test_affiliate_code_is_unique_when_generated(db: AsyncSession) -> None:
    codes = {new_affiliate_code() for _ in range(200)}
    assert len(codes) == 200
    assert all(c.startswith("SCAF") and len(c) == 10 and set(c[4:]) <= set(CODE_ALPHABET) for c in codes)
    assert (await db.execute(select(User))).first() is None


async def test_admin_storefront_address_comes_from_the_settings_and_is_for_staff(
    client: AsyncClient, db: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "storefront_url", "https://shop.example/")
    assert (await client.get(f"{API}/admin/storefront")).status_code == 401
    staff = await make_staff(db, [])

    res = await client.get(f"{API}/admin/storefront", headers=headers_for(staff))

    assert res.json()["data"] == {"url": "https://shop.example"}
