"""The one-time clean-up: copied content leaves the website, the shop's own content and every order stay."""

import json
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, func, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.brand import STORE_CONTACTS, STORE_WHATSAPP, WHATSAPP_KEY
from app.core.db import Base
from app.modules.catalog.models import Brand, Category, Product, ProductImage, ProductVariant
from app.modules.content.models import BlogPost, Faq, ImportedItem, Page, Setting
from app.modules.content.starter import FAQS, PAGES, POSTS, WEB_HOME
from app.modules.inventory.models import InventoryLevel, StockMovement
from app.modules.locations.models import Area
from app.modules.notifications.models import NotificationTemplate
from app.modules.promotions.models import Banner, HomeSection
from app.modules.users.models import AuditLog
from app.modules.users.permissions import PERMISSIONS
from scripts.import_scraped import import_scraped_data
from scripts.refresh_store import main
from tests.factories import headers_for
from tests.factories_extra import make_named_staff
from tests.test_import_safety import write_scrape

API = "/api/v1"
PHONE = "01712345678"
OWN_PHOTO = "/media/products/mine.webp"
OWN_TEXT = "<p>We chose this bra for its soft band, which keeps its shape wash after wash.</p>"
THEIR_EMAIL = "help@othershop.test"
THEIR_POLICY = (
    "<p>We keep a closed box delivery policy, so that every parcel reaches you exactly as we packed it. "
    f"If something is wrong, write to {THEIR_EMAIL} within one day of delivery and we will reply soon.</p>"
)
THEIR_ANSWER = "<p>Simply browse our website, select the product you want and complete the checkout.</p>"
THEIR_POST = "<p>Many people prefer designer blouses with backless gowns in the modern fashion era.</p>"
DELIVERED = ("confirmed", "processing", "shipped", "delivered")
ORDER_TABLES = (
    "orders", "order_items", "order_status_history", "payments", "refunds", "shipments", "shipment_events",
    "return_requests", "return_items", "coupon_redemptions",
)


def _write(data_dir: Path, name: str, rows: list[dict[str, Any]]) -> None:
    (data_dir / f"{name}.json").write_text(json.dumps(rows), encoding="utf-8")


@pytest.fixture
async def data_dir(db: AsyncSession, tmp_path: Path) -> Path:
    """The live shop as the old importer left it: copied content is public, stock and sales are made up."""
    folder = write_scrape(tmp_path)
    products = json.loads((folder / "products.json").read_text(encoding="utf-8"))
    _write(folder, "products", [{**products[0], "compare_at_price": 900}])
    _write(folder, "pages", [
        {"slug": "return-policy", "title_en": "Return Policy", "content_en": THEIR_POLICY},
        {"slug": "their-offers", "title_en": "Their offers", "content_en": THEIR_ANSWER},
    ])
    _write(folder, "faqs", [{"question_en": "How do I place an order?", "answer_en": THEIR_ANSWER}])
    _write(folder, "blogs", [
        {"slug": "their-post", "title": "Their post", "content_html": THEIR_POST,
         "cover_url": "/media/scraped/blog/cover.webp"},
    ])
    await import_scraped_data(db, data_dir=folder, publish=True)
    # The version that loaded the live shop kept the link text as a name and did not remember copied texts.
    await db.execute(update(Category).where(Category.slug == "panty").values(name_en="See More"))
    await db.execute(update(HomeSection).where(HomeSection.title_en == "Panty").values(title_en="See More"))
    await db.execute(delete(ImportedItem).where(ImportedItem.kind == "text"))
    await db.commit()
    return folder


async def _one(db: AsyncSession, column: Any, *where: Any) -> Any:
    return (await db.execute(select(column).where(*where))).scalar_one()


async def _rows(db: AsyncSession, table: str) -> list[str]:
    return sorted((await db.execute(text(f'SELECT t::text FROM "{table}" t'))).scalars())


async def _snapshot(db: AsyncSession, tables: tuple[str, ...]) -> dict[str, list[str]]:
    await db.rollback()  # see what other sessions have committed
    return {table: await _rows(db, table) for table in tables}


def _all_tables() -> tuple[str, ...]:
    return tuple(t.name for t in Base.metadata.sorted_tables)


async def _own_product(db: AsyncSession, **fields: Any) -> Product:
    category_id = await _one(db, Category.id, Category.slug == "padded-bra")
    values = {"slug": "my-bra", "name_en": "My Bra", "description_html": OWN_TEXT, "status": "active"}
    photo = fields.pop("photo", OWN_PHOTO)
    product = Product(
        **{**values, **fields},
        primary_category_id=category_id,
        images=[ProductImage(url=photo, sort_order=0)],
        variants=[ProductVariant(sku=f"MINE-{fields.get('slug', 1)}", price=Decimal("700"))],
    )
    db.add(product)
    await db.commit()
    return product


async def _place_order(client: AsyncClient, db: AsyncSession, qty: int = 2) -> str:
    variant_id = await _one(db, ProductVariant.id, ProductVariant.sku.like("SC-%"))
    area_id = (await db.execute(select(Area.id).order_by(Area.id).limit(1))).scalar_one()
    res = await client.post(
        f"{API}/orders",
        json={
            "customer": {"name": "Test Buyer", "phone": PHONE},
            "address": {"area_id": area_id, "address_line": "House 1, Road 2"},
            "payment_method": "cod",
            "buy_now": {"variant_id": variant_id, "qty": qty},
        },
    )
    assert res.status_code == 201, res.text
    return res.json()["data"]["order"]["code"]


async def _move(client: AsyncClient, staff: dict[str, str], code: str, *steps: str) -> None:
    for step in steps:
        res = await client.post(f"{API}/admin/orders/{code}/status", json={"to": step}, headers=staff)
        assert res.status_code == 200, (step, res.text)


@pytest.fixture
async def staff(db: AsyncSession) -> dict[str, str]:
    return headers_for(await make_named_staff(db, "owner", list(PERMISSIONS)))


# --- Preview ---
async def test_preview_reports_the_changes_but_makes_none(
    db: AsyncSession, data_dir: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    before = await _snapshot(db, _all_tables())

    await main(data_dir=data_dir)

    assert await _snapshot(db, _all_tables()) == before
    out = capsys.readouterr().out
    assert "PREVIEW" in out and "Nothing was changed" in out
    assert "return-policy" in out and "Panty" in out


async def test_missing_catalog_file_stops_the_command(db: AsyncSession, tmp_path: Path) -> None:
    with pytest.raises(SystemExit, match="Nothing was changed"):
        await main(apply=True, data_dir=tmp_path)


# --- Orders ---
async def test_existing_orders_are_identical_before_and_after(
    client: AsyncClient, db: AsyncSession, data_dir: Path, staff: dict[str, str]
) -> None:
    for steps in ((), ("confirmed", "processing"), DELIVERED, ("cancelled",), (*DELIVERED, "returned")):
        await _move(client, staff, await _place_order(client, db), *steps)
    before = await _snapshot(db, ORDER_TABLES)

    await main(apply=True, data_dir=data_dir)

    assert await _snapshot(db, ORDER_TABLES) == before


async def test_open_orders_can_still_be_shipped_or_cancelled(
    client: AsyncClient, db: AsyncSession, data_dir: Path, staff: dict[str, str]
) -> None:
    shipped, cancelled = await _place_order(client, db), await _place_order(client, db)

    await main(apply=True, data_dir=data_dir)

    await _move(client, staff, shipped, *DELIVERED)
    await _move(client, staff, cancelled, "cancelled")


async def test_nothing_is_saved_if_an_order_would_change(
    db: AsyncSession, client: AsyncClient, data_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from scripts import refresh_store

    await _place_order(client, db)
    before = await _snapshot(db, _all_tables())

    async def _breaks_an_order(session: AsyncSession, *_: Any) -> list[Any]:
        await session.execute(text("UPDATE orders SET admin_note = 'oops'"))
        return []

    monkeypatch.setattr(refresh_store, "clean_catalog", _breaks_an_order)
    with pytest.raises(SystemExit, match="Nothing was changed"):
        await main(apply=True, data_dir=data_dir)

    assert await _snapshot(db, _all_tables()) == before


# --- Products, stock and sales ---
async def test_copied_products_leave_the_shop_and_own_products_stay(
    client: AsyncClient, db: AsyncSession, data_dir: Path
) -> None:
    await _own_product(db)
    await _own_product(db, slug="own-photo-their-text", description_html=(
        await _one(db, Product.description_html, Product.slug == "bra-a")
    ))
    await _own_product(db, slug="their-photo-own-text", photo="/media/scraped/products/a.webp")
    products, variants = (
        await _one(db, func.count(Product.id)),
        await _one(db, func.count(ProductVariant.id)),
    )

    await main(apply=True, data_dir=data_dir)

    listed = (await client.get(f"{API}/products")).json()["data"]
    assert [p["slug"] for p in listed] == ["my-bra"]
    assert (await client.get(f"{API}/products/bra-a")).status_code == 404
    assert await _one(db, func.count(Product.id)) == products, "products are hidden, never deleted"
    assert await _one(db, func.count(ProductVariant.id)) == variants


async def test_copied_products_cannot_be_published_again_unchanged(
    client: AsyncClient, db: AsyncSession, data_dir: Path, staff: dict[str, str]
) -> None:
    product_id = await _one(db, Product.id)
    await main(apply=True, data_dir=data_dir)
    await db.execute(update(ProductImage).values(url=OWN_PHOTO))
    await db.commit()

    res = await client.patch(f"{API}/admin/products/{product_id}", json={"status": "active"}, headers=staff)

    assert (res.status_code, res.json()["error"]["code"]) == (409, "COPIED_CONTENT")


async def test_made_up_stock_is_removed_except_what_open_orders_need(
    client: AsyncClient, db: AsyncSession, data_dir: Path
) -> None:
    await _place_order(client, db, qty=2)

    await main(apply=True, data_dir=data_dir)

    level = (await db.execute(select(InventoryLevel.on_hand, InventoryLevel.reserved))).one()
    assert tuple(level) == (2, 2)
    movement = (await db.execute(select(StockMovement.type, StockMovement.qty_delta))).one()
    assert tuple(movement) == ("count_correction", -18)


async def test_stock_counted_by_staff_is_kept(
    client: AsyncClient, db: AsyncSession, data_dir: Path, staff: dict[str, str]
) -> None:
    variant_id = await _one(db, ProductVariant.id)
    counted = {"variant_id": variant_id, "qty_delta": -13, "type": "count_correction", "reason": "Counted"}
    res = await client.post(f"{API}/admin/inventory/adjustments", json=counted, headers=staff)
    assert res.status_code in (200, 201), res.text

    await main(apply=True, data_dir=data_dir)

    assert await _one(db, InventoryLevel.on_hand) == 7


async def test_sold_numbers_come_from_delivered_orders(
    client: AsyncClient, db: AsyncSession, data_dir: Path, staff: dict[str, str]
) -> None:
    assert await _one(db, Product.sold_count) == 200, "the importer made this up"
    code = await _place_order(client, db, qty=2)
    await _move(client, staff, code, *DELIVERED)
    await _place_order(client, db)

    await main(apply=True, data_dir=data_dir)

    assert await _one(db, Product.sold_count) == 2


@pytest.mark.parametrize(("price", "kept"), [(Decimal("500"), None), (Decimal("650"), Decimal("900"))])
async def test_copied_discounts_are_removed_unless_staff_changed_the_price(
    db: AsyncSession, data_dir: Path, price: Decimal, kept: Decimal | None
) -> None:
    await db.execute(update(ProductVariant).values(price=price))
    await db.commit()

    await main(apply=True, data_dir=data_dir)

    row = (await db.execute(select(ProductVariant.price, ProductVariant.compare_at_price))).one()
    assert tuple(row) == (price, kept)


# --- Pictures and names ---
async def test_copied_pictures_and_link_text_names_are_replaced(db: AsyncSession, data_dir: Path) -> None:
    await db.execute(update(Category).where(Category.slug == "padded-bra").values(image_url=OWN_PHOTO))
    db.add(Banner(title="My offer", image_desktop=OWN_PHOTO, is_active=True))
    await db.commit()

    await main(apply=True, data_dir=data_dir)

    categories = {c.slug: (c.name_en, c.image_url) for c in (await db.execute(select(Category))).scalars()}
    assert categories == {"padded-bra": ("Padded Bra", OWN_PHOTO), "panty": ("Panty", None)}
    banners = {b.title: b.is_active for b in (await db.execute(select(Banner))).scalars()}
    assert banners == {"Their ad": False, "My offer": True}
    brand = (await db.execute(select(Brand))).scalar_one()
    assert (brand.logo_url, brand.is_active) == (None, False)


async def test_brand_stays_listed_while_one_of_its_products_is_on_sale(
    db: AsyncSession, data_dir: Path
) -> None:
    await _own_product(db, brand_id=await _one(db, Brand.id))

    await main(apply=True, data_dir=data_dir)

    brand = (await db.execute(select(Brand))).scalar_one()
    assert (brand.logo_url, brand.is_active) == (None, True)


# --- Pages, FAQs and blog ---
async def test_copied_pages_get_original_text_and_missing_pages_are_added(
    client: AsyncClient, db: AsyncSession, data_dir: Path
) -> None:
    await main(apply=True, data_dir=data_dir)

    for page in PAGES:
        shown = (await client.get(f"{API}/pages/{page.slug}")).json()["data"]
        assert (shown["title_en"], shown["title_bn"]) == (page.title_en, page.title_bn)
        assert THEIR_EMAIL not in shown["content_en"] and shown["content_bn"]
    assert (await client.get(f"{API}/pages/their-offers")).status_code == 404, "no original text for it"


async def test_a_copied_page_with_changed_contacts_is_replaced_and_its_text_is_kept_in_the_audit_log(
    db: AsyncSession, data_dir: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    edited = THEIR_POLICY.replace(THEIR_EMAIL, "me@myshop.test")
    await db.execute(update(Page).where(Page.slug == "return-policy").values(content_en=edited))
    await db.commit()

    await main(apply=True, data_dir=data_dir)

    assert "within one day" not in await _one(db, Page.content_en, Page.slug == "return-policy")
    page_id = str(await _one(db, Page.id, Page.slug == "return-policy"))
    entry = (await db.execute(select(AuditLog).where(
        AuditLog.entity_type == "pages", AuditLog.entity_id == page_id
    ))).scalar_one()
    assert entry.before["content_en"] == edited
    assert "return-policy" in capsys.readouterr().out


async def test_pages_faqs_and_posts_written_by_the_shop_are_kept(db: AsyncSession, data_dir: Path) -> None:
    own_policy = "<p>Call us before you send anything back. We answer every day until nine at night.</p>"
    await db.execute(update(Page).where(Page.slug == "return-policy").values(content_en=own_policy))
    db.add(Faq(question_en="Do you gift wrap?", answer_en="<p>Yes, for free. Write it in the note.</p>"))
    db.add(BlogPost(slug="my-post", title="My post", content_html=OWN_TEXT, status="published"))
    await db.commit()

    await main(apply=True, data_dir=data_dir)

    assert await _one(db, Page.content_en, Page.slug == "return-policy") == own_policy
    assert await _one(db, func.count(Faq.id), Faq.question_en == "Do you gift wrap?") == 1
    assert await _one(db, BlogPost.status, BlogPost.slug == "my-post") == "published"


async def test_copied_faqs_and_posts_are_replaced_by_original_ones(
    client: AsyncClient, db: AsyncSession, data_dir: Path
) -> None:
    await main(apply=True, data_dir=data_dir)

    groups = (await client.get(f"{API}/faqs")).json()["data"]
    questions = [item["question_en"] for group in groups for item in group["items"]]
    assert sorted(questions) == sorted(faq.question_en for faq in FAQS)
    assert THEIR_ANSWER not in json.dumps(groups)
    posts = (await client.get(f"{API}/blog/posts")).json()["data"]
    assert {p["slug"] for p in posts} == {post.slug for post in POSTS}
    assert await _one(db, BlogPost.status, BlogPost.slug == "their-post") == "draft"


# --- Home page, settings and messages ---
async def test_website_gets_the_new_home_page_and_the_app_keeps_the_old_one(
    client: AsyncClient, db: AsyncSession, data_dir: Path
) -> None:
    db.add(HomeSection(type="product_grid", title_en="Eid picks", config={"tag": "eid"}, sort_order=50))
    await db.commit()
    old = [s["title_en"] for s in (await client.get(f"{API}/home?platform=app")).json()["data"]["sections"]]

    await main(apply=True, data_dir=data_dir)

    web = (await client.get(f"{API}/home")).json()["data"]["sections"]
    assert [s["title_en"] for s in web] == [
        *(title_en for _, title_en, _, _ in WEB_HOME), "Eid picks",
    ]
    assert all(s["title_bn"] for s in web[:-1])
    app = [s["title_en"] for s in (await client.get(f"{API}/home?platform=app")).json()["data"]["sections"]]
    assert app == ["Panty" if title == "See More" else title for title in old]


async def test_made_up_contacts_become_the_real_ones_and_saved_ones_are_kept(
    client: AsyncClient, db: AsyncSession, data_dir: Path
) -> None:
    old = {"name_en": "SheCozy", "name_bn": "শিকোজি", "phone": "+8801700000000", "email": "me@myshop.test"}
    await db.execute(update(Setting).where(Setting.key == "store").values(value=old, is_public=False))
    await db.commit()

    await main(apply=True, data_dir=data_dir)

    shown = (await client.get(f"{API}/settings/public")).json()["data"]["store"]
    assert (shown["phone"], shown["email"]) == (STORE_CONTACTS["phone"], "me@myshop.test")
    assert shown["address"] == STORE_CONTACTS["address"]


async def test_an_empty_whatsapp_number_is_filled_in_once(
    client: AsyncClient, db: AsyncSession, data_dir: Path
) -> None:
    async def shown() -> str:
        return (await client.get(f"{API}/settings/public")).json()["data"]["whatsapp_number"]

    async def save(number: str) -> None:
        await db.execute(update(Setting).where(Setting.key == WHATSAPP_KEY).values(value=number))
        await db.commit()

    await save("")
    await main(apply=True, data_dir=data_dir)
    assert await shown() == STORE_WHATSAPP

    await save("")  # cleared in admin afterwards: the button stays hidden
    await main(apply=True, data_dir=data_dir)
    assert await _one(db, Setting.value, Setting.key == WHATSAPP_KEY) == ""


async def test_a_saved_whatsapp_number_is_kept(db: AsyncSession, data_dir: Path) -> None:
    await db.execute(update(Setting).where(Setting.key == WHATSAPP_KEY).values(value="+8801811111111"))
    await db.commit()

    await main(apply=True, data_dir=data_dir)

    assert await _one(db, Setting.value, Setting.key == WHATSAPP_KEY) == "+8801811111111"


async def test_copied_faqs_are_rewritten_in_place(db: AsyncSession, data_dir: Path) -> None:
    copied = await _one(db, Faq.id, Faq.answer_en == THEIR_ANSWER)

    await main(apply=True, data_dir=data_dir)

    assert await _one(db, Faq.question_en, Faq.id == copied) == FAQS[0].question_en
    assert await _one(db, func.count(Faq.id)) == len(FAQS)
    kept = await _one(db, AuditLog.before, AuditLog.entity_type == "faqs", AuditLog.entity_id == str(copied))
    assert kept["answer_en"] == THEIR_ANSWER


async def test_untouched_messages_use_the_saved_shop_name(db: AsyncSession, data_dir: Path) -> None:
    template = NotificationTemplate
    for code, body in {
        "order_confirmed": "SheCozy: Order {code} is confirmed and being prepared.",
        "order_shipped": "SheCozy: my own wording {code}",
    }.items():
        is_sms = (template.code == code, template.channel == "sms")
        await db.execute(update(template).where(*is_sms).values(body=body))
    await db.commit()

    await main(apply=True, data_dir=data_dir)

    sms = await db.execute(select(template.code, template.body).where(template.channel == "sms"))
    bodies = {code: body for code, body in sms}
    assert bodies["order_confirmed"].startswith("{store}: Order {code} is confirmed")
    assert bodies["order_shipped"] == "SheCozy: my own wording {code}"


# --- Running it again ---
async def test_a_second_run_changes_nothing_and_does_not_bring_back_deleted_texts(
    db: AsyncSession, data_dir: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    await main(apply=True, data_dir=data_dir)
    await db.execute(delete(Faq).where(Faq.question_en == FAQS[0].question_en))
    await db.execute(delete(Page).where(Page.slug == "size-guide"))
    await db.commit()
    before = await _snapshot(db, _all_tables())
    capsys.readouterr()

    await main(apply=True, data_dir=data_dir)

    assert await _snapshot(db, _all_tables()) == before
    assert "Nothing left to change" in capsys.readouterr().out


async def test_a_copied_page_that_staff_have_hidden_stays_hidden(db: AsyncSession, data_dir: Path) -> None:
    await db.execute(update(Page).where(Page.slug == "return-policy").values(is_active=False))
    await db.commit()

    await main(apply=True, data_dir=data_dir)

    text, is_active = (
        await db.execute(select(Page.content_en, Page.is_active).where(Page.slug == "return-policy"))
    ).one()
    assert THEIR_POLICY not in text
    assert is_active is False


async def test_a_category_grid_that_staff_have_retitled_stays_on_the_website(
    db: AsyncSession, data_dir: Path
) -> None:
    grid = HomeSection.title_en == "See More"
    await db.execute(update(HomeSection).where(grid).values(title_en="Eid specials"))
    await db.commit()

    await main(apply=True, data_dir=data_dir)

    assert await _one(db, HomeSection.platform, HomeSection.title_en == "Eid specials") == "both"


async def test_a_category_grid_without_a_title_does_not_stop_the_clean_up(
    db: AsyncSession, data_dir: Path
) -> None:
    grid = HomeSection.title_en == "See More"
    await db.execute(update(HomeSection).where(grid).values(title_en=None))
    await db.commit()

    await main(apply=True, data_dir=data_dir)

    # Staff left the title out, so it is their own section and stays on the website.
    assert await _one(db, HomeSection.platform, HomeSection.title_en.is_(None)) == "both"
