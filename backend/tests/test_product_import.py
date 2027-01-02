"""Uploading many products at once: check first, then create all of them or none."""

import asyncio
import csv
import io
from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.copied_content import remember_copied_texts
from app.modules.catalog.models import (
    AttributeValue,
    Brand,
    Category,
    Product,
    ProductImage,
    ProductVariant,
)
from app.modules.inventory.models import InventoryLevel, StockMovement
from tests.factories import headers_for, make_catalog
from tests.factories_extra import make_named_staff

API = "/api/v1"
IMPORT = f"{API}/admin/products/import"
HEADER = "name,name_bn,category,brand,description,size,colour,price,old_price,stock,cost_price,sku,photos"
OWN_TEXT = "Soft band that keeps its shape.\nLight cups <b>for summer</b>."
COPIED_TEXT = "Many people prefer this wonderful copied bra because it is so very comfortable."
LACE_BRA = (
    f'Lace Bra,লেইস ব্রা,Push Up Bra,,"{OWN_TEXT}",34,Black,650,800,5,300,LACE-34,"front, BACK.JPG"',
    "Lace Bra,,,,,36,Wine,690,,2,,,wine.jpg",
)
PHOTOS = {
    "front.jpg": "/media/products/1.webp",
    "back.jpg": "/media/products/2.webp",
    "wine.jpg": "/media/products/3.webp",
}
Staff = dict[str, str]


@pytest.fixture
async def shop(db: AsyncSession) -> dict[str, Any]:
    """Category "Push Up Bra", sizes 34 and 36, colour Black and one product called "Soft Push Up Bra"."""
    return await make_catalog(db)


@pytest.fixture
async def staff(db: AsyncSession, shop: dict[str, Any]) -> Staff:
    rights = ["products.read", "products.write", "catalog.write"]
    return headers_for(await make_named_staff(db, "owner", rights))


def _sheet(*rows: str, header: str = HEADER) -> str:
    return "\n".join((header, *rows))


async def _send(client: AsyncClient, staff: Staff, text: str, **options: Any) -> Response:
    return await client.post(IMPORT, json={"csv": text, **options}, headers=staff)


async def _check(client: AsyncClient, staff: Staff, *rows: str, **options: Any) -> dict[str, Any]:
    res = await _send(client, staff, _sheet(*rows), **options)
    assert res.status_code == 200, res.text
    return res.json()["data"]


async def _save(client: AsyncClient, staff: Staff, *rows: str, **options: Any) -> dict[str, Any]:
    return await _check(client, staff, *rows, **{"dry_run": False, **options})


def _messages(problems: list[dict[str, Any]]) -> list[tuple[int, str]]:
    return [(problem["row"], problem["message"]) for problem in problems]


async def _count(db: AsyncSession, model: Any) -> int:
    return (await db.execute(select(func.count()).select_from(model))).scalar_one()


async def _product(db: AsyncSession, name: str) -> Product:
    return (await db.execute(select(Product).where(Product.name_en == name))).scalar_one()


# --- Checking ---
async def test_the_check_shows_the_products_and_saves_nothing(
    client: AsyncClient, db: AsyncSession, staff: Staff
) -> None:
    before = [await _count(db, model) for model in (Product, ProductVariant, AttributeValue, StockMovement)]

    found = await _check(client, staff, *LACE_BRA, photos=dict.fromkeys(PHOTOS))

    assert (found["errors"], found["is_saved"]) == ([], False)
    assert (found["new_sizes"], found["new_colors"]) == ([], ["Wine"])
    [product] = found["products"]
    assert (product["row"], product["id"], product["name"]) == (2, None, "Lace Bra")
    assert product["category"] == "Push Up Bra"
    assert product["photos"] == ["front.jpg", "back.jpg", "wine.jpg"], "the names of the chosen files"
    assert product["variants"] == [
        {"size": "34", "color": "Black", "price": "650", "compare_at_price": "800", "stock": 5},
        {"size": "36", "color": "Wine", "price": "690", "compare_at_price": None, "stock": 2},
    ]
    after = [await _count(db, model) for model in (Product, ProductVariant, AttributeValue, StockMovement)]
    assert after == before


async def test_a_file_that_cannot_be_read_is_an_answer_not_a_failure(
    client: AsyncClient, staff: Staff
) -> None:
    res = await _send(client, staff, "name,price\nLace Bra,650")

    assert res.status_code == 200
    found = res.json()["data"]
    assert found["products"] == [] and "missing" in found["errors"][0]["message"]


# --- Saving ---
async def test_saves_products_with_sizes_colours_stock_and_photos(
    client: AsyncClient, db: AsyncSession, staff: Staff
) -> None:
    saved = await _save(client, staff, *LACE_BRA, photos=PHOTOS)

    assert (saved["errors"], saved["is_saved"]) == ([], True)
    product = await _product(db, "Lace Bra")
    assert saved["products"][0]["id"] == product.id
    assert (product.status, product.slug, product.name_bn) == ("draft", "lace-bra", "লেইস ব্রা")
    assert product.description_html == (
        "<p>Soft band that keeps its shape.</p><p>Light cups &lt;b&gt;for summer&lt;/b&gt;.</p>"
    )
    assert [c.name_en for c in product.categories] == ["Push Up Bra"]
    first, second = product.variants
    assert (first.sku, first.label, first.price) == ("LACE-34", "34 / Black", Decimal("650"))
    assert (first.compare_at_price, first.cost_price) == (Decimal("800"), Decimal("300"))
    assert (second.label, second.price, second.compare_at_price) == ("36 / Wine", Decimal("690"), None)
    colors = {value.label_en: value for v in product.variants for value in v.values}
    assert [(i.url, i.color_value_id) for i in product.images] == [
        (PHOTOS["front.jpg"], colors["Black"].id),
        (PHOTOS["back.jpg"], colors["Black"].id),
        (PHOTOS["wine.jpg"], colors["Wine"].id),
    ]
    assert all(image.alt == "Lace Bra" for image in product.images)


async def test_saves_the_description_in_bangla(client: AsyncClient, db: AsyncSession, staff: Staff) -> None:
    header = "name,category,price,stock,description_bn"
    saved = (await _send(client, staff, _sheet("Lace Bra,Push Up Bra,650,5,নরম <b>লেইস</b>", header=header),
                         dry_run=False)).json()["data"]

    assert saved["errors"] == []
    assert (await _product(db, "Lace Bra")).description_html_bn == "<p>নরম &lt;b&gt;লেইস&lt;/b&gt;</p>"


async def test_the_stock_is_in_the_stock_history(client: AsyncClient, db: AsyncSession, staff: Staff) -> None:
    await _save(client, staff, *LACE_BRA, photos=PHOTOS)

    ids = [variant.id for variant in (await _product(db, "Lace Bra")).variants]
    levels = select(InventoryLevel.on_hand).where(InventoryLevel.variant_id.in_(ids))
    assert sorted((await db.execute(levels)).scalars()) == [2, 5]
    history = select(StockMovement.type, StockMovement.qty_delta).where(StockMovement.variant_id.in_(ids))
    assert sorted(tuple(row) for row in await db.execute(history)) == [("opening", 2), ("opening", 5)]


@pytest.mark.parametrize(("publish", "status"), [(True, 200), (False, 404)])
async def test_products_go_on_sale_only_when_asked(
    client: AsyncClient, staff: Staff, publish: bool, status: int
) -> None:
    await _save(client, staff, *LACE_BRA, photos=PHOTOS, publish=publish)

    assert (await client.get(f"{API}/products/lace-bra")).status_code == status


async def test_nothing_is_saved_when_one_row_is_wrong(
    client: AsyncClient, db: AsyncSession, staff: Staff
) -> None:
    before = await _count(db, Product)

    saved = await _save(client, staff, *LACE_BRA, "Silk Nighty,,Push Up Bra,,,,,free,,5,,,", photos=PHOTOS)

    assert _messages(saved["errors"]) == [(4, 'The price "free" is not a number.')]
    assert saved["is_saved"] is False
    assert await _count(db, Product) == before


async def test_uploading_the_same_list_twice_does_not_double_the_products(
    client: AsyncClient, db: AsyncSession, staff: Staff
) -> None:
    await _save(client, staff, *LACE_BRA, photos=PHOTOS)
    before = await _count(db, Product)

    again = await _save(client, staff, *LACE_BRA, photos=PHOTOS)

    assert (2, 'The shop has a product called "Lace Bra" already.') in _messages(again["errors"])
    assert await _count(db, Product) == before


async def test_the_same_list_sent_twice_at_the_same_moment_is_saved_once(
    client: AsyncClient, db: AsyncSession, staff: Staff
) -> None:
    before = await _count(db, Product)

    both = await asyncio.gather(*(_save(client, staff, *LACE_BRA, photos=PHOTOS) for _ in range(2)))

    assert sorted(answer["is_saved"] for answer in both) == [False, True]
    [refused] = [answer for answer in both if not answer["is_saved"]]
    assert (2, 'The shop has a product called "Lace Bra" already.') in _messages(refused["errors"])
    assert await _count(db, Product) == before + 1


async def test_two_lists_sent_at_the_same_moment_add_their_new_colour_once(
    client: AsyncClient, db: AsyncSession, staff: Staff
) -> None:
    lists = [f"{name} Bra,,Push Up Bra,,,34,Wine,500,,3,,," for name in ("Satin", "Cotton")]

    both = await asyncio.gather(*(_save(client, staff, row) for row in lists))

    assert [answer["is_saved"] for answer in both] == [True, True]
    wine = select(func.count()).select_from(AttributeValue).where(AttributeValue.value == "Wine")
    assert (await db.execute(wine)).scalar_one() == 1


# --- Categories, brands, sizes and colours ---
@pytest.mark.parametrize("typed", ["push up  bra", "PUSH-UP-BRA", "পুশ আপ ব্রা"])
async def test_a_category_can_be_typed_in_several_ways(
    client: AsyncClient, db: AsyncSession, staff: Staff, shop: dict[str, Any], typed: str
) -> None:
    shop["category"].name_bn = "পুশ আপ ব্রা"
    await db.commit()

    found = await _check(client, staff, f"Lace Bra,,{typed},,,,,650,,5,,,")

    assert found["errors"] == [] and found["products"][0]["category"] == "Push Up Bra"


async def test_an_unknown_category_or_brand_is_explained(
    client: AsyncClient, db: AsyncSession, staff: Staff
) -> None:
    db.add(Brand(slug="own-label", name="Own Label"))
    await db.commit()

    found = await _check(
        client, staff,
        "Lace Bra,,Pushup Bra,own label,,,,650,,5,,,",
        "Silk Nighty,,Gowns,Nobody,,,,650,,5,,,",
    )

    assert _messages(found["errors"]) == [
        (2, 'There is no category "Pushup Bra". Did you mean "Push Up Bra"?'),
        (3, 'There is no category "Gowns". Add it under Categories first.'),
        (3, 'There is no brand "Nobody". Add it under Brands first, or leave it empty.'),
    ]


async def test_new_sizes_and_colours_are_added_and_known_ones_reused(
    client: AsyncClient, db: AsyncSession, staff: Staff
) -> None:
    rows = ('Lace Bra,,Push Up Bra,,,"34, 40DD",black; Sky  Blue,650,,1,,,',)
    found = await _check(client, staff, *rows)
    assert (found["new_sizes"], found["new_colors"]) == (["40DD"], ["Sky Blue"])

    await _save(client, staff, *rows)

    values = await db.execute(select(AttributeValue.value, AttributeValue.color_hex))
    assert sorted(tuple(row) for row in values) == [
        ("34", None), ("36", None), ("40DD", None), ("Sky Blue", "#64B5F6"), ("black", "#000000"),
    ]
    variants = (await _product(db, "Lace Bra")).variants
    assert [variant.label for variant in variants] == [
        "34 / Black", "34 / Sky Blue", "40DD / Black", "40DD / Sky Blue",
    ]
    assert variants[-1].label_bn == "40DD / আকাশি"


@pytest.mark.parametrize("rows", [
    ("Lace Bra,,Push Up Bra,,,34,Black,650,,5,,,", "Lace Bra,,,,,34,কালো,700,,3,,,"),
    ('Lace Bra,,Push Up Bra,,,34,"Black, কালো",650,,5,,,',),
])
async def test_two_names_for_one_colour_do_not_make_the_same_variant_twice(
    client: AsyncClient, db: AsyncSession, staff: Staff, rows: tuple[str, ...]
) -> None:
    black = AttributeValue.label_en == "Black"
    await db.execute(update(AttributeValue).where(black).values(label_bn="কালো"))
    await db.commit()
    before = await _count(db, Product)

    saved = await _save(client, staff, *rows)

    message = '"34 / কালো" is the same as "34 / Black" in row 2. Put its stock in one row.'
    assert _messages(saved["errors"]) == [(len(rows) + 1, message)]
    assert await _count(db, Product) == before


async def test_new_sizes_are_added_in_the_order_of_the_list(
    client: AsyncClient, db: AsyncSession, staff: Staff
) -> None:
    rows = [
        f"Lace Bra,,Push Up Bra,,,{size},{color},650,,1,,,"
        for color in ("Black", "Nude") for size in ("40DD", "42DD", "44DD")
    ]

    saved = await _save(client, staff, *rows)

    assert saved["new_sizes"] == ["40DD", "42DD", "44DD"]
    added = select(AttributeValue.value).where(AttributeValue.value.like("%DD")).order_by(AttributeValue.id)
    assert (await db.execute(added)).scalars().all() == ["40DD", "42DD", "44DD"], "shoppers see this order"


async def test_only_staff_who_may_change_the_catalog_can_add_sizes(
    client: AsyncClient, db: AsyncSession
) -> None:
    await make_catalog(db)
    staff = headers_for(await make_named_staff(db, "helper", ["products.write"]))

    found = await _check(client, staff, "Lace Bra,,Push Up Bra,,,40DD,Black,650,,5,,,")

    assert _messages(found["errors"]) == [
        (2, 'The size "40DD" is new, and you may not add sizes. Ask the shop owner.')
    ]


async def test_works_in_a_new_shop_without_any_sizes(client: AsyncClient, db: AsyncSession) -> None:
    db.add(Category(slug="bras", name_en="Bras"))
    await db.commit()
    staff = headers_for(await make_named_staff(db, "owner", ["products.write", "catalog.write"]))

    saved = await _save(client, staff, "Lace Bra,,Bras,,,34,Black,650,,5,,,", publish=True)

    assert saved["is_saved"]
    shown = (await client.get(f"{API}/products/lace-bra")).json()["data"]
    assert [(a["code"], a["display"], a["values"][0]["label_en"]) for a in shown["attributes"]] == [
        ("size", "button", "34"), ("color", "swatch", "Black"),
    ]
    assert shown["variants"][0]["available"] == 5


# --- SKUs ---
async def test_a_sku_that_is_in_use_is_refused(client: AsyncClient, staff: Staff) -> None:
    found = await _check(client, staff, "Lace Bra,,Push Up Bra,,,34,Black,650,,5,,sc-pu-34-blk,")

    assert _messages(found["errors"]) == [(2, 'The SKU "sc-pu-34-blk" is used by another product.')]


async def test_similar_colours_get_their_own_sku(client: AsyncClient, db: AsyncSession, staff: Staff) -> None:
    saved = await _save(client, staff, 'Lace Bra,,Push Up Bra,,,34,"Light Pink, Light Purple",650,,5,,,')

    assert saved["is_saved"]
    skus = [variant.sku for variant in (await _product(db, "Lace Bra")).variants]
    assert len(set(skus)) == 2 and all(sku.startswith("SC-") for sku in skus)


# --- Photos ---
async def test_photos_that_do_not_fit_the_list_are_explained(client: AsyncClient, staff: Staff) -> None:
    found = await _check(
        client, staff,
        'Lace Bra,,Push Up Bra,,,,,650,,5,,,"missing.jpg, side"',
        "Silk Nighty,,Push Up Bra,,,,,650,,5,,,",
        photos=dict.fromkeys(["side.jpg", "side.png", "extra.jpg"]),
    )

    assert _messages(found["errors"]) == [
        (2, 'The photo "missing.jpg" was not chosen.'),
        (2, 'There are 2 photos called "side". Write the full file name.'),
    ]
    assert _messages(found["notices"]) == [
        (1, "3 chosen photos are not in the list: extra.jpg, side.jpg, side.png."),
        (3, '"Silk Nighty" has no photo. The shop shows a placeholder until you add one.'),
    ]


@pytest.mark.parametrize("url", [
    None, "https://elsewhere.test/a.jpg", "/media/../secret", "/media/scraped/products/a.webp",
])
async def test_only_photos_uploaded_to_this_shop_can_be_used(
    client: AsyncClient, db: AsyncSession, staff: Staff, url: str | None
) -> None:
    row = "Lace Bra,,Push Up Bra,,,,,650,,5,,,front.jpg"
    saved = await _save(client, staff, row, photos={"front.jpg": url})

    assert _messages(saved["errors"]) == [(2, 'The photo "front.jpg" was not uploaded. Try again.')]
    assert await _count(db, ProductImage) == 0


# --- Copied content ---
async def test_a_description_copied_from_another_shop_is_refused(
    client: AsyncClient, db: AsyncSession, staff: Staff
) -> None:
    await remember_copied_texts(db, [f"<div><p>{COPIED_TEXT}</p></div>"])
    await db.commit()

    found = await _check(client, staff, f"Lace Bra,,Push Up Bra,,{COPIED_TEXT},,,650,,5,,,")

    assert _messages(found["errors"]) == [
        (2, "This description was copied from another shop. Write your own, or leave it empty.")
    ]


async def test_a_copied_draft_with_the_same_name_is_not_in_the_way(
    client: AsyncClient, db: AsyncSession, staff: Staff, shop: dict[str, Any]
) -> None:
    db.add(Product(
        slug="lace-bra", name_en="Lace Bra", primary_category_id=shop["category"].id, status="draft",
        images=[ProductImage(url="/media/scraped/products/a.webp")],
    ))
    await db.commit()

    saved = await _save(client, staff, *LACE_BRA, photos=PHOTOS)

    assert saved["is_saved"]
    slugs = select(Product.slug).where(Product.name_en == "Lace Bra").order_by(Product.id)
    assert (await db.execute(slugs)).scalars().all() == ["lace-bra", "lace-bra-2"]


# --- Template and rights ---
async def test_the_template_opens_in_excel_and_passes_the_check(client: AsyncClient, staff: Staff) -> None:
    res = await client.get(f"{IMPORT}/template", headers=staff)

    assert res.status_code == 200 and res.headers["content-type"].startswith("text/csv")
    assert "attachment" in res.headers["content-disposition"]
    text = res.content.decode("utf-8")
    assert text.startswith("\ufeff"), "Excel needs this mark to read Bangla"
    rows = list(csv.DictReader(io.StringIO(text.removeprefix("\ufeff"))))
    assert {row["category"] for row in rows} <= {"Push Up Bra", ""}, "a category that this shop has"
    names = [name.strip() for row in rows for name in row["photos"].split(",") if name.strip()]
    found = (await _send(client, staff, text, photos=dict.fromkeys(names))).json()["data"]
    assert found["errors"] == [] and len(found["products"]) >= 2


async def test_uploading_needs_the_right_to_write_products(client: AsyncClient, db: AsyncSession) -> None:
    reader = headers_for(await make_named_staff(db, "reader", ["products.read"]))

    assert (await _send(client, reader, _sheet(*LACE_BRA))).status_code == 403
    assert (await client.get(f"{IMPORT}/template", headers=reader)).status_code == 403
    assert (await client.post(IMPORT, json={"csv": ""})).status_code == 401


async def test_huge_requests_are_refused(client: AsyncClient, staff: Staff) -> None:
    too_many = {f"{number}.jpg": None for number in range(2001)}

    assert (await _send(client, staff, "x" * 2_000_001)).status_code == 422
    assert (await _send(client, staff, "name", photos=too_many)).status_code == 422
