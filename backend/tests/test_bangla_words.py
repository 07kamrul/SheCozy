"""What the API names for a shopper comes with its Bangla words, from the bag to a return."""

from datetime import UTC, datetime

import pytest
from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import AttributeValue, Category, Product, ProductVariant
from app.modules.inventory.models import InventoryLevel
from app.modules.notifications.models import Notification
from app.modules.notifications.service import DEFAULT_INAPP, INAPP_BN, RETURN_UPDATES_BN, notify_user
from app.modules.orders.models import Order
from app.modules.orders.returns_service import RETURN_STATUS_FLOW
from app.modules.promotions.models import Coupon
from app.modules.users.models import User
from tests.factories import headers_for, make_catalog, make_customer, make_locations

API = "/api/v1"
PHONE = "+8801712345678"
NAME_BN = "নরম পুশ আপ ব্রা"


@pytest.fixture
async def shop(db: AsyncSession) -> dict:
    """A bra in sizes 34 and 36, whose name and colour have Bangla words, and a customer."""
    locations, catalog = await make_locations(db), await make_catalog(db)
    await db.execute(update(Product).values(name_bn=NAME_BN))
    await db.execute(update(AttributeValue).where(AttributeValue.value == "black").values(label_bn="কালো"))
    await db.commit()
    return {
        "area": locations["inside_area"],
        "variant": catalog["variant"].id,
        "customer": headers_for(await make_customer(db, phone=PHONE)),
    }


async def _bag_with(client: AsyncClient, variant_id: int, qty: int = 1) -> dict[str, str]:
    """The headers of a new bag that holds a variant."""
    added = await client.post(f"{API}/cart/items", json={"variant_id": variant_id, "qty": qty})
    return {"X-Cart-Token": added.json()["data"]["token"]}


async def _bag(client: AsyncClient, bag: dict[str, str]) -> dict:
    return (await client.get(f"{API}/cart", headers=bag)).json()["data"]


async def _order(client: AsyncClient, shop: dict) -> dict:
    body = {
        "customer": {"name": "Test Buyer", "phone": PHONE},
        "address": {"area_id": shop["area"], "address_line": "House 1, Road 2"},
        "payment_method": "cod",
        "items": [{"variant_id": shop["variant"], "qty": 1}],
    }
    placed = await client.post(f"{API}/orders", json=body, headers=shop["customer"])
    assert placed.status_code == 201, placed.text
    return placed.json()["data"]["order"]


async def _rename_everything(db: AsyncSession) -> None:
    await db.execute(update(Product).values(name_en="Lace Nighty", name_bn="লেস নাইটি"))
    await db.execute(update(AttributeValue).where(AttributeValue.value == "black").values(label_en="Ink"))
    await db.commit()


# ---------- the bag ----------
async def test_the_bag_names_its_products_and_their_options(client: AsyncClient, shop: dict) -> None:
    bag = await _bag(client, await _bag_with(client, shop["variant"]))

    line = bag["items"][0]
    other = line["sibling_variants"][1]
    assert (line["product_name_bn"], line["variant_label_bn"]) == (NAME_BN, "34 / কালো")
    assert (other["label_bn"], other["size"], other["size_bn"], other["color_bn"]) == (
        "36 / কালো",
        "36",
        None,
        "কালো",
    )


async def test_a_product_without_a_bangla_name_has_none(
    client: AsyncClient, db: AsyncSession, shop: dict
) -> None:
    await db.execute(update(Product).values(name_bn=None))
    await db.commit()

    line = (await _bag(client, await _bag_with(client, shop["variant"])))["items"][0]

    assert (line["product_name"], line["product_name_bn"]) == ("Soft Push Up Bra", None)


@pytest.mark.parametrize(
    ("left", "is_active", "warning", "warning_bn"),
    [
        (5, True, None, None),
        (1, True, "Only 1 left", "স্টকে আর মাত্র ১টি আছে"),
        (0, True, "Out of stock", "স্টকে নেই"),
        (5, False, "This item is no longer available", "পণ্যটি এখন আর পাওয়া যাচ্ছে না"),
    ],
)
async def test_the_bag_warns_in_both_languages(
    client: AsyncClient,
    db: AsyncSession,
    shop: dict,
    left: int,
    is_active: bool,
    warning: str | None,
    warning_bn: str | None,
) -> None:
    bag = await _bag_with(client, shop["variant"], qty=3)
    await db.execute(update(InventoryLevel).values(on_hand=left))
    await db.execute(update(ProductVariant).values(is_active=is_active))
    await db.commit()

    line = (await _bag(client, bag))["items"][0]

    assert (line["warning"], line["warning_bn"]) == (warning, warning_bn)


async def test_a_coupon_that_no_longer_works_says_why_in_both_languages(
    client: AsyncClient, db: AsyncSession, shop: dict
) -> None:
    db.add(Coupon(code="EID", type="fixed", value=50))
    await db.commit()
    bag = await _bag_with(client, shop["variant"])
    await client.post(f"{API}/cart/coupon", json={"code": "EID"}, headers=bag)
    await db.execute(update(Coupon).values(ends_at=datetime(2026, 1, 1, tzinfo=UTC)))
    await db.commit()

    in_bag = await _bag(client, bag)
    quote = await client.post(f"{API}/checkout/quote", json={"area_id": shop["area"]}, headers=bag)

    for answer in (in_bag, quote.json()["data"]):
        assert answer["coupon_error"] == "This coupon has expired"
        assert answer["coupon_error_bn"] == "এই কুপনের মেয়াদ শেষ।"


async def test_a_bag_without_a_coupon_has_no_coupon_error(client: AsyncClient, shop: dict) -> None:
    bag = await _bag_with(client, shop["variant"])

    quote = await client.post(f"{API}/checkout/quote", json={"area_id": shop["area"]}, headers=bag)

    assert (await _bag(client, bag))["coupon_error_bn"] is None
    assert quote.json()["data"]["coupon_error_bn"] is None


# ---------- orders ----------
async def test_an_order_names_its_products_and_its_area(client: AsyncClient, shop: dict) -> None:
    placed = await _order(client, shop)
    mine = await client.get(f"{API}/me/orders/{placed['code']}", headers=shop["customer"])
    cancelled = await client.post(
        f"{API}/me/orders/{placed['code']}/cancel",
        json={"reason": "Changed my mind"},
        headers=shop["customer"],
    )

    for order in (placed, mine.json()["data"], cancelled.json()["data"]):
        item = order["items"][0]
        assert (item["product_name"], item["product_name_bn"]) == ("Soft Push Up Bra", NAME_BN)
        assert (item["variant_label"], item["variant_label_bn"]) == ("34 / Black", "34 / কালো")
        assert order["address_text"] == "House 1, Road 2, Mirpur, Dhaka, Dhaka"
        assert order["address_text_bn"] == "House 1, Road 2, মিরপুর, ঢাকা, ঢাকা"


async def test_tracking_names_the_products_and_the_district(client: AsyncClient, shop: dict) -> None:
    placed = await _order(client, shop)

    tracked = await client.get(f"{API}/orders/track", params={"code": placed["code"], "phone": PHONE})

    parcel = tracked.json()["data"]
    assert parcel["items"][0]["product_name_bn"] == NAME_BN
    assert parcel["address_hint"].startswith("Dhaka · ")
    assert parcel["address_hint_bn"] == parcel["address_hint"].replace("Dhaka", "ঢাকা")


async def test_an_order_never_shows_the_new_name_of_a_product_for_what_was_bought(
    client: AsyncClient, db: AsyncSession, shop: dict
) -> None:
    placed = await _order(client, shop)
    await _rename_everything(db)
    await db.execute(update(Order).values(address_text="House 1, Road 2, Old Town"))
    await db.commit()

    mine = await client.get(f"{API}/me/orders/{placed['code']}", headers=shop["customer"])

    order = mine.json()["data"]
    item = order["items"][0]
    assert (item["product_name"], item["product_name_bn"]) == ("Soft Push Up Bra", None)
    assert (item["variant_label"], item["variant_label_bn"]) == ("34 / Black", None)
    assert (order["address_text"], order["address_text_bn"]) == ("House 1, Road 2, Old Town", None)


async def test_a_return_names_the_items_that_come_back(
    client: AsyncClient, db: AsyncSession, shop: dict
) -> None:
    placed = await _order(client, shop)
    await db.execute(update(Order).values(status="delivered", delivered_at=datetime.now(UTC)))
    await db.commit()
    lines = [{"order_item_id": placed["items"][0]["id"], "qty": 1}]
    body = {"type": "return", "reason": "wrong_size", "lines": lines}

    asked = await client.post(
        f"{API}/me/orders/{placed['code']}/returns", json=body, headers=shop["customer"]
    )
    listed = await client.get(f"{API}/me/returns", headers=shop["customer"])

    for request in (asked.json()["data"], listed.json()["data"][0]):
        item = request["items"][0]
        assert (item["product_name_bn"], item["variant_label_bn"]) == (NAME_BN, "34 / কালো")


# ---------- notifications ----------
async def _newest_notification(client: AsyncClient, shop: dict) -> dict:
    return (await client.get(f"{API}/me/notifications", headers=shop["customer"])).json()["data"][0]


@pytest.mark.parametrize(
    ("event", "title_bn", "body_bn"),
    [
        ("order_placed", "অর্ডার পেয়েছি", "আপনার অর্ডার SC100001 নেওয়া হয়েছে।"),
        ("order_confirmed", "অর্ডার নিশ্চিত হয়েছে", "আপনার অর্ডার SC100001 নিশ্চিত করা হয়েছে।"),
        ("order_shipped", "অর্ডার পাঠানো হয়েছে", "আপনার অর্ডার SC100001 ডেলিভারির পথে আছে।"),
        (
            "order_delivered",
            "অর্ডার ডেলিভারি হয়েছে",
            "আপনার অর্ডার SC100001 ডেলিভারি হয়েছে। কেমন লাগল, আমাদের জানান!",
        ),
        ("order_cancelled", "অর্ডার বাতিল হয়েছে", "আপনার অর্ডার SC100001 বাতিল করা হয়েছে।"),
    ],
)
async def test_notifications_on_an_order_come_in_both_languages(
    client: AsyncClient, db: AsyncSession, shop: dict, event: str, title_bn: str, body_bn: str
) -> None:
    customer = (await db.execute(select(User).where(User.phone == PHONE))).scalar_one()

    await notify_user(customer.id, event, {"code": "SC100001", "total": "720"})

    told = await _newest_notification(client, shop)
    assert "SC100001" in told["body"]
    assert (told["title_bn"], told["body_bn"]) == (title_bn, body_bn)


@pytest.mark.parametrize("status", ["approved", "rejected", "received", "refunded", "completed"])
async def test_every_step_of_a_return_is_told_in_bangla(
    client: AsyncClient, db: AsyncSession, shop: dict, status: str
) -> None:
    customer = (await db.execute(select(User).where(User.phone == PHONE))).scalar_one()

    await notify_user(customer.id, "return_update", {"code": "SCR100001", "status": status})

    told = await _newest_notification(client, shop)
    assert told["body"] == f"Request SCR100001 is now {status}."
    assert told["title_bn"] == "রিটার্ন বা এক্সচেঞ্জের খবর"
    assert told["body_bn"].startswith("আপনার অনুরোধ SCR100001")
    assert status not in told["body_bn"]


def test_every_notification_of_the_shop_has_bangla_words() -> None:
    assert INAPP_BN.keys() | {"return_update"} == DEFAULT_INAPP.keys()
    assert RETURN_UPDATES_BN.keys() == {step for steps in RETURN_STATUS_FLOW.values() for step in steps}


async def test_a_message_from_staff_is_shown_as_they_wrote_it(
    client: AsyncClient, db: AsyncSession, shop: dict
) -> None:
    customer = (await db.execute(select(User).where(User.phone == PHONE))).scalar_one()
    db.add(Notification(user_id=customer.id, type="broadcast", title="Eid Mubarak", body="Shop is closed"))
    await db.commit()

    told = await _newest_notification(client, shop)

    assert (told["title"], told["title_bn"], told["body_bn"]) == ("Eid Mubarak", None, None)


# ---------- the product ----------
async def test_the_options_of_a_product_have_bangla_labels(client: AsyncClient, shop: dict) -> None:
    product = (await client.get(f"{API}/products/soft-push-up-bra")).json()["data"]

    assert [(v["label"], v["label_bn"]) for v in product["variants"]] == [
        ("34 / Black", "34 / কালো"),
        ("36 / Black", "36 / কালো"),
    ]


async def test_filters_have_bangla_labels(client: AsyncClient, shop: dict) -> None:
    facets = (await client.get(f"{API}/products")).json()["meta"]["facets"]

    assert [(v["label"], v["label_bn"]) for v in facets["attributes"]["color"]] == [("Black", "কালো")]
    assert [(v["label"], v["label_bn"]) for v in facets["attributes"]["size"]] == [("34", None), ("36", None)]


async def test_suggested_categories_have_bangla_names(
    client: AsyncClient, db: AsyncSession, shop: dict
) -> None:
    category = (await db.execute(select(Category))).scalar_one()
    category.name_bn = "পুশ আপ ব্রা"
    await db.commit()

    found = (await client.get(f"{API}/search/suggest", params={"q": "push"})).json()["data"]

    assert found["categories"] == [{"slug": "push-up-bra", "name": "Push Up Bra", "name_bn": "পুশ আপ ব্রা"}]
