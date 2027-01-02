"""Parcels go to all of Bangladesh: every district has its listed areas and one for everywhere else in it."""

import re
import unicodedata

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cache
from app.modules.locations.caching import invalidate_location_cache
from app.modules.locations.models import Area, District, Division, ShippingZone
from app.modules.orders.models import Order
from app.seed import seed_base_data
from tests.factories import make_catalog

OTHER = "Other area"
NOT_IN_OLDER_SHOPS = (
    "Faridpur", "Gopalganj", "Madaripur", "Rajbari", "Shariatpur",
    "Brahmanbaria", "Chandpur", "Lakshmipur", "Magura", "Narail",
)  # fmt: skip


async def _other_areas(db: AsyncSession) -> dict[str, str]:
    """The zone that each district's catch-all area is charged by."""
    rows = await db.execute(
        select(District.name_en, ShippingZone.code)
        .join(Area, Area.district_id == District.id)
        .join(ShippingZone, ShippingZone.id == Area.shipping_zone_id)
        .where(Area.name_en == OTHER)
    )
    return {district: zone for district, zone in rows}


async def _counts(db: AsyncSession) -> list[int]:
    return [
        (await db.execute(select(func.count()).select_from(model))).scalar_one()
        for model in (Division, District, Area)
    ]


async def _area(db: AsyncSession, district: str, name: str) -> Area:
    stmt = select(Area).join(District, District.id == Area.district_id)
    return (await db.execute(stmt.where(District.name_en == district, Area.name_en == name))).scalar_one()


async def _names(db: AsyncSession) -> dict[str, str]:
    """Every place by its English name. A district named like its division has the same Bangla name."""
    found: dict[str, str] = {}
    for model in (Division, District, Area):
        rows = await db.execute(select(model.name_en, model.name_bn))
        found |= {name_en: name_bn for name_en, name_bn in rows}
    return found


def _is_bangla(name: str) -> bool:
    return not re.search("[A-Za-z]", name) and name == unicodedata.normalize("NFC", name)


async def test_a_new_shop_delivers_to_all_64_districts(db: AsyncSession) -> None:
    await seed_base_data(db)

    zones = await _other_areas(db)

    assert len(zones) == 64
    assert {zones[name] for name in ("Dhaka", "Gazipur", "Narayanganj")} == {"inside_dhaka"}
    assert {zones[name] for name in ("Sylhet", "Chattogram", *NOT_IN_OLDER_SHOPS)} == {"outside_dhaka"}


async def test_an_older_shop_gets_the_missing_places_once(db: AsyncSession) -> None:
    await seed_base_data(db)
    await db.execute(delete(Area).where(Area.name_en == OTHER))
    await db.execute(delete(District).where(District.name_en.in_(NOT_IN_OLDER_SHOPS)))
    assert await _counts(db) == [8, 54, 10]
    mirpur = (await _area(db, "Dhaka", "Mirpur")).id

    await seed_base_data(db)
    await seed_base_data(db)

    assert await _counts(db) == [8, 64, 74]
    assert (await _area(db, "Dhaka", "Mirpur")).id == mirpur


async def test_places_the_shop_changed_stay_as_they_are(db: AsyncSession) -> None:
    await seed_base_data(db)
    suburbs = select(ShippingZone.id).where(ShippingZone.code == "suburban_dhaka")
    gazipur = await _area(db, "Gazipur", OTHER)
    gazipur.shipping_zone_id = (await db.execute(suburbs)).scalar_one()
    await db.flush()
    before = await _counts(db)

    await seed_base_data(db)

    assert (await _other_areas(db))["Gazipur"] == "suburban_dhaka"
    assert await _counts(db) == before


async def test_every_place_of_a_new_shop_has_a_bangla_name(db: AsyncSession) -> None:
    await seed_base_data(db)

    names = await _names(db)

    assert [name for name, bangla in names.items() if not _is_bangla(bangla)] == []
    some = ("Chattogram", "Cox's Bazar", "Mymensingh", "Old Dhaka", OTHER)
    assert [names[name] for name in some] == [
        "চট্টগ্রাম", "কক্সবাজার", "ময়মনসিংহ", "পুরান ঢাকা", "অন্য এলাকা",
    ]


async def test_an_older_shop_gets_the_bangla_names_and_keeps_its_own(db: AsyncSession) -> None:
    await seed_base_data(db)
    dhaka = await _area(db, "Dhaka", "Mirpur")
    own = {"Mirpur": "মিরপুর ১–১৪", "Lake City": "Lake City"}
    db.add(
        Area(
            district_id=dhaka.district_id,
            name_en="Lake City",
            name_bn="Lake City",
            shipping_zone_id=dhaka.shipping_zone_id,
        )
    )
    await db.flush()
    for model in (Division, District, Area):  # older versions saved the English name twice
        await db.execute(update(model).values(name_bn=model.name_en))
    await db.execute(update(Area).where(Area.name_en == "Mirpur").values(name_bn=own["Mirpur"]))

    await seed_base_data(db)

    names = await _names(db)
    assert {name: names[name] for name in own} == own
    assert [name for name in names.keys() - own if not _is_bangla(names[name])] == []


async def test_new_names_show_once_the_saved_lists_are_cleared(client: AsyncClient, db: AsyncSession) -> None:
    async def shown() -> set[str]:
        res = await client.get("/api/v1/locations/divisions")
        return {division["name_bn"] for division in res.json()["data"]}

    await seed_base_data(db)
    await db.commit()
    before = await shown()
    await db.execute(update(Division).values(name_bn="নতুন নাম"))
    await db.commit()
    assert await shown() == before, "the list is saved for an hour"

    await invalidate_location_cache()

    assert await shown() == {"নতুন নাম"}


async def test_clearing_the_lists_never_stops_the_start_of_the_shop(monkeypatch: pytest.MonkeyPatch) -> None:
    async def unreachable(prefix: str) -> None:
        raise ConnectionError(f"no Redis to clear {prefix}")

    monkeypatch.setattr(cache, "delete_prefix", unreachable)

    await invalidate_location_cache()


async def test_an_order_can_go_to_an_area_that_is_not_listed(client: AsyncClient, db: AsyncSession) -> None:
    variant = (await make_catalog(db))["variant"]
    await seed_base_data(db)
    sylhet, dhaka = await _area(db, "Sylhet", OTHER), await _area(db, "Dhaka", OTHER)
    sylhet_id, dhaka_district = sylhet.id, dhaka.district_id
    await db.commit()

    listed = await client.get("/api/v1/locations/areas", params={"district": dhaka_district})
    placed = await client.post(
        "/api/v1/orders",
        json={
            "customer": {"name": "Test Buyer", "phone": "01712345678"},
            "address": {"area_id": sylhet_id, "address_line": "House 1, Zindabazar"},
            "payment_method": "cod",
            "buy_now": {"variant_id": variant.id, "qty": 1},
        },
    )

    names = [area["name_en"] for area in listed.json()["data"]]
    assert names == [*sorted(names[:-1]), OTHER], "the catch-all comes after the listed areas"
    assert placed.status_code == 201, placed.text
    order = (await db.execute(select(Order))).scalar_one()
    assert order.address_text == "House 1, Zindabazar, Sylhet, Sylhet"
    assert order.shipping_fee == 130
