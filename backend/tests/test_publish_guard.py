"""Products that still carry copied photos or text cannot be put on sale from admin."""

import pytest
from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.copied_content import fingerprint, remember_copied_texts
from app.modules.catalog.models import Category, Product, ProductImage
from tests.factories import headers_for, make_staff

API = "/api/v1/admin"
COPIED_PHOTO = "/media/scraped/products/a.webp"
OWN_PHOTO = "/media/products/mine.webp"
COPIED_TEXT = "<div><p>Stay cool and supported all day long with this seamless wireless bra.</p></div>"
OWN_TEXT = "<p>We picked this bra for its soft band. It keeps its shape wash after wash.</p>"


@pytest.fixture
async def staff(db: AsyncSession) -> dict[str, str]:
    return headers_for(await make_staff(db, super_admin=True))


async def _draft(
    db: AsyncSession, slug: str, *, photo: str = OWN_PHOTO, text: str = OWN_TEXT, status: str = "draft"
) -> Product:
    category = (await db.execute(select(Category))).scalars().first()
    if category is None:
        category = Category(slug="padded-bra", name_en="Padded Bra")
        db.add(category)
        await db.flush()
    product = Product(
        slug=slug,
        name_en=slug.title(),
        primary_category_id=category.id,
        status=status,
        description_html=text,
        images=[ProductImage(url=photo, sort_order=0)],
    )
    db.add(product)
    await db.commit()
    return product


async def _status(db: AsyncSession, product: Product) -> str:
    return (await db.execute(select(Product.status).where(Product.id == product.id))).scalar_one()


@pytest.mark.parametrize(
    ("photo", "text", "reason"),
    [(COPIED_PHOTO, OWN_TEXT, "photos"), (OWN_PHOTO, COPIED_TEXT, "text")],
)
async def test_publishing_a_product_with_copied_content_is_refused(
    client: AsyncClient, db: AsyncSession, staff: dict, photo: str, text: str, reason: str
) -> None:
    await remember_copied_texts(db, [COPIED_TEXT])
    product = await _draft(db, "copied-bra", photo=photo, text=text)

    res = await client.patch(f"{API}/products/{product.id}", json={"status": "active"}, headers=staff)

    error = res.json()["error"]
    assert (res.status_code, error["code"]) == (409, "COPIED_CONTENT")
    assert "Copied-Bra" in error["message"] and reason in error["message"]
    assert error["details"]["products"] == [{"id": product.id, "name": "Copied-Bra", "copied": [reason]}]
    assert await _status(db, product) == "draft"


async def test_product_can_be_published_once_photos_and_text_are_replaced(
    client: AsyncClient, db: AsyncSession, staff: dict
) -> None:
    await remember_copied_texts(db, [COPIED_TEXT])
    product = await _draft(db, "copied-bra", photo=COPIED_PHOTO, text=COPIED_TEXT)
    body = {"status": "active", "images": [{"url": OWN_PHOTO}], "description_html": OWN_TEXT}

    res = await client.patch(f"{API}/products/{product.id}", json=body, headers=staff)

    assert res.status_code == 200, res.text
    assert res.json()["data"]["status"] == "active"


async def test_bulk_publish_is_all_or_nothing_and_names_the_copied_products(
    client: AsyncClient, db: AsyncSession, staff: dict
) -> None:
    mine = await _draft(db, "my-bra")
    copied = await _draft(db, "copied-bra", photo=COPIED_PHOTO)

    res = await client.post(
        f"{API}/products/bulk-status",
        headers=staff,
        json={"product_ids": [mine.id, copied.id], "status": "active"},
    )

    assert (res.status_code, res.json()["error"]["code"]) == (409, "COPIED_CONTENT")
    assert "Copied-Bra" in res.json()["error"]["message"]
    assert (await _status(db, mine), await _status(db, copied)) == ("draft", "draft")


async def test_copied_products_can_still_be_unpublished_in_bulk(
    client: AsyncClient, db: AsyncSession, staff: dict
) -> None:
    copied = await _draft(db, "copied-bra", photo=COPIED_PHOTO, status="active")

    res = await client.post(
        f"{API}/products/bulk-status", headers=staff, json={"product_ids": [copied.id], "status": "draft"}
    )

    assert res.json()["data"] == {"updated": 1, "unknown_ids": []}
    assert await _status(db, copied) == "draft"


async def test_copied_product_that_is_already_live_can_still_be_edited(
    client: AsyncClient, db: AsyncSession, staff: dict
) -> None:
    """The clean-up unpublishes these; until then a price or stock fix must not be blocked."""
    copied = await _draft(db, "copied-bra", photo=COPIED_PHOTO, status="active")

    res = await client.patch(
        f"{API}/products/{copied.id}", headers=staff, json={"status": "active", "name_en": "Better Name"}
    )

    assert res.status_code == 200, res.text


async def test_copied_photo_cannot_be_added_to_a_product_on_sale(
    client: AsyncClient, db: AsyncSession, staff: dict
) -> None:
    mine = await _draft(db, "my-bra", status="active")

    res = await client.patch(
        f"{API}/products/{mine.id}", headers=staff, json={"images": [{"url": COPIED_PHOTO}]}
    )

    assert (res.status_code, res.json()["error"]["code"]) == (409, "COPIED_CONTENT")


async def test_new_product_cannot_be_created_live_with_a_copied_photo(
    client: AsyncClient, db: AsyncSession, staff: dict
) -> None:
    category = Category(slug="padded-bra", name_en="Padded Bra")
    db.add(category)
    await db.commit()
    body = {"name_en": "Sneaky", "primary_category_id": category.id, "images": [{"url": COPIED_PHOTO}]}

    live = await client.post(f"{API}/products", json={**body, "status": "active"}, headers=staff)
    draft = await client.post(f"{API}/products", json=body, headers=staff)

    assert (live.status_code, draft.status_code) == (409, 201)
    assert (await db.execute(select(Product.status))).scalars().all() == ["draft"]


async def test_import_remembers_the_text_it_copied(
    db: AsyncSession, client: AsyncClient, staff: dict, tmp_path
) -> None:
    from scripts.import_scraped import import_scraped_data
    from tests.test_import_safety import write_scrape

    await import_scraped_data(db, data_dir=write_scrape(tmp_path), publish=False)
    product_id = (await db.execute(select(Product.id))).scalar_one()
    await db.execute(update(ProductImage).values(url=OWN_PHOTO))
    await db.commit()

    res = await client.patch(f"{API}/products/{product_id}", json={"status": "active"}, headers=staff)

    assert res.json()["error"]["details"]["products"][0]["copied"] == ["text"]


def test_fingerprint_ignores_markup_spacing_and_case() -> None:
    reformatted = "<p>STAY cool and&nbsp;supported all day <b>long</b> with this seamless wireless bra.</p>"

    assert fingerprint(COPIED_TEXT) == fingerprint(reformatted)


@pytest.mark.parametrize("text", [None, "", "<p>Padded bra</p>"])
def test_fingerprint_skips_text_too_short_to_belong_to_anyone(text: str | None) -> None:
    assert fingerprint(text) is None
