"""The shop's name and contacts come from the "store" setting, with defaults in app/core/brand.py."""

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.brand import (
    DEFAULT_STORE,
    STORE_ADDRESS_BN,
    STORE_CONTACTS,
    STORE_DOMAIN,
    STORE_KEY,
    STORE_NAME,
    STORE_WHATSAPP,
    WHATSAPP_KEY,
)
from app.modules.content.models import Setting
from app.modules.content.store_profile import MAX_NAME_LENGTH, store_name, store_profile
from app.modules.notifications.models import Notification
from app.modules.notifications.providers import SENT_MESSAGES
from app.modules.notifications.service import DEFAULT_INAPP, DEFAULT_SMS, notify_user, send_sms
from app.seed import seed_public_settings
from scripts.scrape_brashopbd import rebrand_text
from tests.factories import headers_for, make_catalog, make_customer, make_locations, make_staff
from tests.factories_extra import make_order

API = "/api/v1"


async def _save_store(db: AsyncSession, value: object) -> None:
    db.add(Setting(key=STORE_KEY, value=value, is_public=True))
    await db.commit()


async def test_store_profile_uses_the_defaults_until_an_admin_saves_one(db: AsyncSession) -> None:
    assert await store_profile(db) == DEFAULT_STORE
    assert await store_name(db) == STORE_NAME


@pytest.mark.parametrize("broken", ["Rosalie", ["Rosalie"], None, {"name_en": 5}, {"name_en": "  "}])
async def test_store_profile_ignores_values_it_cannot_use(db: AsyncSession, broken: object) -> None:
    await _save_store(db, broken)

    assert await store_name(db) == STORE_NAME


async def test_store_profile_prefers_the_saved_values(db: AsyncSession) -> None:
    await _save_store(db, {"name_en": " Rosalie ", "phone": "+8801811111111", "unknown": "x"})

    profile = await store_profile(db)

    assert profile["name_en"] == "Rosalie"
    assert profile["phone"] == "+8801811111111"
    assert profile["name_bn"] == DEFAULT_STORE["name_bn"]
    assert "unknown" not in profile


async def test_text_messages_and_notifications_carry_the_saved_store_name(db: AsyncSession) -> None:
    # Arrange
    await _save_store(db, {"name_en": "Rosalie"})
    customer = await make_customer(db)

    # Act
    await send_sms("+8801711111111", "order_confirmed", {"code": "SC-1"})
    await notify_user(customer.id, "a_type_without_a_template", {})

    # Assert
    assert [m["body"] for m in SENT_MESSAGES] == ["Rosalie: Order SC-1 is confirmed and being prepared."]
    saved = (await db.execute(select(Notification))).scalars().one()
    assert (saved.title, saved.data) == ("Rosalie", {})


def test_default_message_texts_do_not_type_the_name_in() -> None:
    texts = [*DEFAULT_SMS.values(), *(part for pair in DEFAULT_INAPP.values() for part in pair)]

    assert [t for t in texts if STORE_NAME in t] == []
    assert all("{store}" in body for body in DEFAULT_SMS.values())


async def test_product_search_title_carries_the_saved_store_name(
    client: AsyncClient, db: AsyncSession
) -> None:
    await _save_store(db, {"name_en": "Rosalie"})
    await make_catalog(db)

    data = (await client.get(f"{API}/products/soft-push-up-bra")).json()["data"]

    assert data["seo_title"] == "Soft Push Up Bra | Rosalie"


async def test_new_shops_start_with_a_public_name_and_the_real_contacts(db: AsyncSession) -> None:
    await seed_public_settings(db)
    await db.commit()

    store = await db.get(Setting, STORE_KEY)
    whatsapp = await db.get(Setting, WHATSAPP_KEY)

    assert store is not None and store.is_public
    assert store.value["name_en"] == STORE_NAME
    assert {field: store.value[field] for field in STORE_CONTACTS} == STORE_CONTACTS
    assert all(STORE_CONTACTS.values())
    assert store.value["address_bn"] == STORE_ADDRESS_BN
    assert whatsapp is not None and whatsapp.is_public and whatsapp.value == STORE_WHATSAPP


@pytest.mark.parametrize(
    ("saved", "expected"),
    [
        ({"address": STORE_CONTACTS["address"]}, STORE_ADDRESS_BN),
        ({"address": STORE_CONTACTS["address"], "address_bn": ""}, ""),
        ({"address": "House 4, Road 7, Mirpur, Dhaka"}, None),
        ({"name_en": "Rosalie"}, None),
    ],
)
async def test_an_older_shop_gets_only_the_usual_address_in_bangla(
    db: AsyncSession, saved: dict[str, str], expected: str | None
) -> None:
    await _save_store(db, saved)

    await seed_public_settings(db)

    store = await db.get(Setting, STORE_KEY)
    assert store is not None and store.value == {
        **saved,
        **({} if expected is None else {"address_bn": expected}),
    }


async def test_the_seed_survives_a_store_profile_that_is_broken(db: AsyncSession) -> None:
    await _save_store(db, ["Rosalie"])

    await seed_public_settings(db)

    store = await db.get(Setting, STORE_KEY)
    assert store is not None and store.value == ["Rosalie"]


async def test_a_contact_cleared_in_admin_stays_cleared(db: AsyncSession) -> None:
    await _save_store(db, {"name_en": "Rosalie", "phone": ""})
    await seed_public_settings(db)

    assert (await store_profile(db))["phone"] == ""


@pytest.mark.parametrize(
    ("source", "expected"),
    [
        ("Mail brashopbd20@gmail.com", f"Mail care@{STORE_DOMAIN}"),
        ("Mail BraShopBD@gmail.com", f"Mail care@{STORE_DOMAIN}"),
        ("WhatsApp +8801920-964827", "WhatsApp +880 1700-000000"),
        ("WhatsApp 01920964827", "WhatsApp +880 1700-000000"),
        ("Call +8809638-078908", "Call +880 1700-000000"),
        ("Buy at https://brashopbd.com/shop", f"Buy at https://{STORE_DOMAIN}/shop"),
        ("BraShop BD and Bra Shop", f"{STORE_NAME} and {STORE_NAME}"),
    ],
)
def test_rebranding_removes_every_contact_of_the_source_shop(source: str, expected: str) -> None:
    assert rebrand_text(source) == expected


async def test_the_packing_slip_names_the_shop_and_its_contacts(
    client: AsyncClient, db: AsyncSession
) -> None:
    # Arrange
    locations, catalog = await make_locations(db), await make_catalog(db)
    order = await make_order(db, locations=locations, variant=catalog["variant"], status="pending")
    staff = await make_staff(db, ["orders.read"])
    await _save_store(db, {"name_en": "Rosa & Lie", "phone": "+8801811111111"})

    # Act
    slip = (await client.get(f"{API}/admin/orders/{order.code}/invoice", headers=headers_for(staff))).text

    # Assert
    assert "Questions? Rosa &amp; Lie, +8801811111111</p>" in slip
    assert "API" not in slip


async def test_a_very_long_store_name_is_shortened_in_messages(db: AsyncSession) -> None:
    await _save_store(db, {"name_en": "Soft\nand  cosy " + "x" * 500})

    name = await store_name(db)

    assert name.startswith("Soft and cosy x")
    assert len(name) == MAX_NAME_LENGTH
