"""Every shop has the two things shoppers choose by, even one that never loaded a catalog."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.choices import COLOR_HEX, ensure_attributes
from app.modules.catalog.models import Attribute
from app.seed import seed_base_data
from tests.factories import make_catalog


async def _attributes(db: AsyncSession) -> list[tuple[str, str, str]]:
    rows = await db.execute(
        select(Attribute.code, Attribute.name_en, Attribute.display).order_by(Attribute.sort_order)
    )
    return [tuple(row) for row in rows]


async def test_a_new_shop_can_give_its_products_sizes_and_colours(db: AsyncSession) -> None:
    await seed_base_data(db)
    await seed_base_data(db)

    assert await _attributes(db) == [("size", "Size", "button"), ("color", "Color", "swatch")]


async def test_a_shop_that_has_them_keeps_its_own(db: AsyncSession) -> None:
    await make_catalog(db)
    before = await _attributes(db)

    found = await ensure_attributes(db)

    assert await _attributes(db) == before
    assert {value.value for value in found["size"].values} == {"34", "36"}


def test_colour_codes_are_complete() -> None:
    assert all(len(code) == 7 and code.startswith("#") for code in COLOR_HEX.values())
    assert all(name == name.lower().strip() for name in COLOR_HEX), "names are looked up in lower case"
