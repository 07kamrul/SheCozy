"""Answers what a product list would add to the shop, and adds it when asked."""

import html
from collections.abc import Iterable, Mapping, Sequence
from itertools import chain

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tasks import enqueue
from app.modules.catalog.admin_service import add_product
from app.modules.catalog.caching import invalidate_catalog_cache
from app.modules.catalog.choices import COLOR, COLOR_HEX, SIZE, bangla_choice, ensure_attributes
from app.modules.catalog.models import AttributeValue
from app.modules.catalog.product_import.cells import match_key
from app.modules.catalog.product_import.comparing import (
    CHOICE_NAMES,
    NewChoice,
    Shop,
    forbidden_choices,
    load_shop,
    match_photos,
    misfits,
    new_choices,
    photo_notices,
    photo_problems,
)
from app.modules.catalog.product_import.sheet import Problem, SheetProduct, SheetVariant, read_sheet
from app.modules.catalog.schemas import (
    ImageIn,
    ImportedProductOut,
    ImportedVariantOut,
    ImportProblemOut,
    ProductImportIn,
    ProductImportOut,
    ProductIn,
    VariantIn,
)
from app.modules.users.models import User

ChoiceIds = Mapping[str, Mapping[str, int]]  # "size" and "color" → the id of each value by its name

IMPORT_LOCK_KEY = 7_426_902  # one list is saved at a time; no other lock may use this number


# --- The answer ---
def _label(code: str, typed: str, shop: Shop) -> str | None:
    known = shop.choices[code].get(match_key(typed))
    return known.label_en if known else typed or None


def _variant_out(variant: SheetVariant, shop: Shop) -> ImportedVariantOut:
    return ImportedVariantOut(
        size=_label(SIZE, variant.size, shop),
        color=_label(COLOR, variant.color, shop),
        price=variant.price,
        compare_at_price=variant.old_price,
        stock=variant.stock,
    )


def _product_out(product: SheetProduct, shop: Shop, files: Mapping[str, str]) -> ImportedProductOut:
    category = shop.categories.get(match_key(product.category))
    return ImportedProductOut(
        row=product.row,
        name=product.name,
        category=category.name_en if category else product.category,
        photos=[files[photo.name] for photo in product.photos if photo.name in files],
        variants=[_variant_out(variant, shop) for variant in product.variants],
    )


def _problems_out(problems: Iterable[Problem]) -> list[ImportProblemOut]:
    ordered = sorted(problems, key=lambda problem: problem.row)
    return [ImportProblemOut(row=problem.row, message=problem.message) for problem in ordered]


# --- Saving ---
def _paragraphs(text: str) -> str | None:
    """The shop types plain text. Every line becomes a paragraph."""
    lines = [html.escape(line.strip(), quote=False) for line in text.splitlines() if line.strip()]
    return "".join(f"<p>{line}</p>" for line in lines) or None


async def _choice_ids(db: AsyncSession, new: Sequence[NewChoice], shop: Shop) -> ChoiceIds:
    """Adds the new sizes and colours, then returns the id of every size and colour."""
    attributes = await ensure_attributes(db)
    added = {
        (choice.code, match_key(choice.value)): AttributeValue(
            attribute_id=attributes[choice.code].id,
            value=choice.value,
            label_en=choice.value,
            label_bn=bangla_choice(choice.value),
            color_hex=COLOR_HEX.get(match_key(choice.value)) if choice.code == COLOR else None,
        )
        for choice in new
    }
    db.add_all(added.values())
    await db.flush()
    return {
        code: {
            **{key: value.id for key, value in shop.choices[code].items()},
            **{key: value.id for (kind, key), value in added.items() if kind == code},
        }
        for code in CHOICE_NAMES
    }


def _variant_in(variant: SheetVariant, ids: ChoiceIds) -> VariantIn:
    typed = ((SIZE, variant.size), (COLOR, variant.color))
    return VariantIn(
        sku=variant.sku or None,
        price=variant.price,
        compare_at_price=variant.old_price,
        cost_price=variant.cost_price,
        value_ids=[ids[code][match_key(value)] for code, value in typed if value],
        opening_stock=variant.stock,
    )


def _product_in(
    product: SheetProduct, shop: Shop, ids: ChoiceIds, urls: Mapping[str, str], publish: bool
) -> ProductIn:
    brand = shop.brands.get(match_key(product.brand))
    images = [
        ImageIn(
            url=urls[photo.name],
            alt=product.name,
            color_value_id=ids[COLOR][match_key(photo.color)] if photo.color else None,
        )
        for photo in product.photos
    ]
    return ProductIn(
        name_en=product.name,
        name_bn=product.name_bn or None,
        description_html=_paragraphs(product.description),
        description_html_bn=_paragraphs(product.description_bn),
        brand_id=brand.id if brand else None,
        primary_category_id=shop.categories[match_key(product.category)].id,
        status="active" if publish else "draft",
        images=images,
        variants=[_variant_in(variant, ids) for variant in product.variants],
    )


async def _save(db: AsyncSession, products: Sequence[ProductIn], actor_id: int) -> list[int]:
    """All products or none: an error on the way leaves the shop as it was."""
    ids = [(await add_product(db, product, actor_id)).id for product in products]
    await db.commit()
    await invalidate_catalog_cache()
    for product_id, product in zip(ids, products, strict=True):
        if product.images:
            enqueue("search.embed_product_images", product_id=product_id)
    return ids


async def _wait_for_other_lists(db: AsyncSession) -> None:
    """Until this transaction ends no other list is saved, so what this one finds in the shop stays true."""
    await db.execute(select(func.pg_advisory_xact_lock(IMPORT_LOCK_KEY)))


async def import_products(db: AsyncSession, body: ProductImportIn, user: User) -> ProductImportOut:
    sheet = read_sheet(body.csv)
    if not body.dry_run:
        await _wait_for_other_lists(db)
    shop = await load_shop(db, sheet.products)
    new = new_choices(sheet.products, shop)
    photos = [photo for product in sheet.products for photo in product.photos]
    matches = match_photos(photos, body.photos)
    files = {name: found[0] for name, found in matches.items() if len(found) == 1}
    errors = [
        *sheet.errors,
        *chain.from_iterable(misfits(product, shop) for product in sheet.products),
        *forbidden_choices(new, user),
        *photo_problems(photos, matches, body),
    ]
    unused = sorted(set(body.photos) - set(files.values()))
    answer = ProductImportOut(
        products=[_product_out(product, shop, files) for product in sheet.products],
        errors=_problems_out(errors),
        notices=_problems_out([*sheet.notices, *photo_notices(sheet.products, unused)]),
        new_sizes=[choice.value for choice in new if choice.code == SIZE],
        new_colors=[choice.value for choice in new if choice.code == COLOR],
        is_saved=False,
    )
    if body.dry_run or errors:
        return answer
    ids = await _choice_ids(db, new, shop)
    urls = {name: body.photos[file] or "" for name, file in files.items()}
    products = [_product_in(product, shop, ids, urls, body.publish) for product in sheet.products]
    saved = await _save(db, products, user.id)
    with_ids = [
        product.model_copy(update={"id": product_id})
        for product, product_id in zip(answer.products, saved, strict=True)
    ]
    return answer.model_copy(update={"products": with_ids, "is_saved": True})
