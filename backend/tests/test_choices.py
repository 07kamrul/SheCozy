"""Every shop has the two things shoppers choose by, even one that never loaded a catalog."""

import re
import unicodedata

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.choices import CHOICES_BN, COLOR_HEX, bangla_choice, ensure_attributes
from app.modules.catalog.models import Attribute, AttributeValue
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


def test_every_known_colour_has_a_bangla_name() -> None:
    assert [name for name in COLOR_HEX if bangla_choice(name) is None] == []
    assert all(name == name.lower().strip() for name in CHOICES_BN), "names are looked up in lower case"
    assert [name for name in CHOICES_BN.values() if re.search("[A-Za-z]", name)] == []
    assert all(name == unicodedata.normalize("NFC", name) for name in CHOICES_BN.values())


@pytest.mark.parametrize(("label", "bangla"), [
    ("Black", "কালো"),
    ("Free Size", "ফ্রি সাইজ"),
    ("  sky   BLUE ", "আকাশি"),
    ("Off-White", "অফ হোয়াইট"),
    ("Light Pink", "হালকা গোলাপি"),
    ("Deep Blue", "গাঢ় নীল"),
    ("dark green", "গাঢ় সবুজ"),
    ("Black-White", "কালো-সাদা"),
    ("Red / Black", "লাল/কালো"),
    ("Pink & Deep Grey", "গোলাপি ও গাঢ় ধূসর"),
    ("Black and White", "কালো ও সাদা"),
])
def test_common_sizes_and_colours_are_named_in_bangla(label: str, bangla: str) -> None:
    assert bangla_choice(label) == bangla


@pytest.mark.parametrize(
    "label", ["34", "XL", "36-38", "Tiger Print", "Light 34", "Black-Tiger", "কালো", "-", ""]
)
def test_a_size_or_colour_nobody_knows_has_no_bangla_name(label: str) -> None:
    assert bangla_choice(label) is None


async def test_a_shop_gets_the_bangla_names_it_lacks_and_keeps_its_own(db: AsyncSession) -> None:
    attributes = await ensure_attributes(db)
    typed = {
        "size": [("34", None), ("Free Size", "")],
        "color": [("Black", None), ("Red", "টুকটুকে লাল"), ("Tiger Print", None)],
    }
    db.add_all(
        AttributeValue(attribute_id=attributes[code].id, value=label, label_en=label, label_bn=bangla)
        for code, labels in typed.items()
        for label, bangla in labels
    )
    await db.flush()

    await seed_base_data(db)

    labels = select(AttributeValue.label_en, AttributeValue.label_bn).order_by(AttributeValue.id)
    assert [tuple(row) for row in await db.execute(labels)] == [
        ("34", None),
        ("Free Size", "ফ্রি সাইজ"),
        ("Black", "কালো"),
        ("Red", "টুকটুকে লাল"),
        ("Tiger Print", None),
    ]


def test_colour_codes_are_complete() -> None:
    assert all(len(code) == 7 and code.startswith("#") for code in COLOR_HEX.values())
    assert all(name == name.lower().strip() for name in COLOR_HEX), "names are looked up in lower case"
