"""Compares the product list with the shop: what is new, what does not fit and which photo is which."""

from collections.abc import Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass
from difflib import get_close_matches
from pathlib import PurePosixPath
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.storage import local_path_for
from app.modules.catalog.choices import COLOR, SIZE
from app.modules.catalog.copied_content import copied_parts, fingerprint, is_copied_media, known_copied_texts
from app.modules.catalog.models import (
    Attribute,
    AttributeValue,
    Brand,
    Category,
    Product,
    ProductVariant,
)
from app.modules.catalog.product_import.cells import match_key, unique
from app.modules.catalog.product_import.sheet import Problem, SheetPhoto, SheetProduct, SheetVariant
from app.modules.catalog.schemas import ProductImportIn
from app.modules.users.models import User

MAX_NAMES = 5
CHOICE_NAMES = {SIZE: "size", COLOR: "colour"}


# --- What the shop has ---
@dataclass(frozen=True)
class Shop:
    """The keys are match_key() of every way to type a name."""

    categories: Mapping[str, Category]
    brands: Mapping[str, Brand]
    choices: Mapping[str, Mapping[str, AttributeValue]]  # "size" and "color" → their values
    product_names: frozenset[str]
    skus: frozenset[str]
    copied_texts: frozenset[str]


def _by_name(rows: Iterable[Any], *fields: str) -> dict[str, Any]:
    names = [(match_key(name), row) for row in rows for field in fields if (name := getattr(row, field))]
    return dict(unique(names, key=lambda name: name[0]))


async def _all(db: AsyncSession, query: Any) -> Sequence[Any]:
    return (await db.execute(query)).scalars().all()


async def _product_names(db: AsyncSession, products: Sequence[SheetProduct]) -> frozenset[str]:
    """Names that are taken. Drafts copied from another shop do not count: they are never sold as they are."""
    typed = [product.name.lower() for product in products]
    same = await _all(
        db, select(Product).where(func.lower(Product.name_en).in_(typed), Product.deleted_at.is_(None))
    )
    copied = await copied_parts(db, same)
    return frozenset(match_key(product.name_en) for product in same if product.id not in copied)


async def _skus(db: AsyncSession, products: Sequence[SheetProduct]) -> frozenset[str]:
    typed = [variant.sku.lower() for product in products for variant in product.variants if variant.sku]
    used = await _all(db, select(ProductVariant.sku).where(func.lower(ProductVariant.sku).in_(typed)))
    return frozenset(match_key(sku) for sku in used)


async def load_shop(db: AsyncSession, products: Sequence[SheetProduct]) -> Shop:
    categories = select(Category).where(Category.is_active).order_by(Category.sort_order, Category.id)
    attributes = await _all(db, select(Attribute).where(Attribute.code.in_(CHOICE_NAMES)))
    values = {attribute.code: attribute.values for attribute in attributes}
    prints = {found for product in products if (found := fingerprint(product.description))}
    return Shop(
        categories=_by_name(await _all(db, categories), "name_en", "name_bn", "slug"),
        brands=_by_name(await _all(db, select(Brand).order_by(Brand.id)), "name", "slug"),
        choices={
            code: _by_name(values.get(code, []), "value", "label_en", "label_bn") for code in CHOICE_NAMES
        },
        product_names=await _product_names(db, products),
        skus=await _skus(db, products),
        copied_texts=await known_copied_texts(db, prints),
    )


# --- What does not fit ---
def _no_category(typed: str, shop: Shop) -> str:
    close = get_close_matches(match_key(typed), shop.categories, n=1)
    if close:
        return f'There is no category "{typed}". Did you mean "{shop.categories[close[0]].name_en}"?'
    return f'There is no category "{typed}". Add it under Categories first.'


def _shop_choice(code: str, typed: str, shop: Shop) -> int | str:
    known = shop.choices[code].get(match_key(typed))
    return known.id if known else match_key(typed)


def _same_variants(product: SheetProduct, shop: Shop) -> Iterator[Problem]:
    """Rows that name one size or colour in two ways, such as "Black" and its Bangla label."""
    found: dict[tuple[int | str, int | str], SheetVariant] = {}
    for variant in product.variants:
        key = (_shop_choice(SIZE, variant.size, shop), _shop_choice(COLOR, variant.color, shop))
        first = found.setdefault(key, variant)
        if first is not variant:
            same = f'"{variant.label}" is the same as "{first.label}" in row {first.row}.'
            yield Problem(variant.row, f"{same} Put its stock in one row.")


def misfits(product: SheetProduct, shop: Shop) -> Iterator[Problem]:
    if product.category and match_key(product.category) not in shop.categories:
        yield Problem(product.row, _no_category(product.category, shop))
    if product.brand and match_key(product.brand) not in shop.brands:
        advice = "Add it under Brands first, or leave it empty."
        yield Problem(product.row, f'There is no brand "{product.brand}". {advice}')
    if match_key(product.name) in shop.product_names:
        yield Problem(product.row, f'The shop has a product called "{product.name}" already.')
    if fingerprint(product.description) in shop.copied_texts:
        advice = "Write your own, or leave it empty."
        yield Problem(product.row, f"This description was copied from another shop. {advice}")
    for variant in product.variants:
        if variant.sku and match_key(variant.sku) in shop.skus:
            yield Problem(variant.row, f'The SKU "{variant.sku}" is used by another product.')
    yield from _same_variants(product, shop)


# --- New sizes and colours ---
@dataclass(frozen=True)
class NewChoice:
    row: int
    code: str
    value: str


def new_choices(products: Sequence[SheetProduct], shop: Shop) -> list[NewChoice]:
    typed = [
        NewChoice(variant.row, code, value)
        for product in products
        for variant in product.variants
        for code, value in ((SIZE, variant.size), (COLOR, variant.color))
        if value and match_key(value) not in shop.choices[code]
    ]
    return unique(typed, key=lambda choice: (choice.code, match_key(choice.value)))


def forbidden_choices(choices: Sequence[NewChoice], user: User) -> list[Problem]:
    is_owner = any(role.name == "super_admin" for role in user.roles)
    if is_owner or "catalog.write" in user.permission_codes:
        return []
    message = 'The {kind} "{value}" is new, and you may not add {kind}s. Ask the shop owner.'
    return [
        Problem(choice.row, message.format(kind=CHOICE_NAMES[choice.code], value=choice.value))
        for choice in choices
    ]


# --- Photos ---
def match_photos(photos: Iterable[SheetPhoto], chosen: Iterable[str]) -> dict[str, list[str]]:
    """The chosen files that each name in the list can mean. Its ending (.jpg) may be left out."""
    by_name: dict[str, list[str]] = {}
    by_stem: dict[str, list[str]] = {}
    for file in chosen:
        by_name.setdefault(match_key(file), []).append(file)
        by_stem.setdefault(match_key(PurePosixPath(file).stem), []).append(file)
    keys = {photo.name: match_key(photo.name) for photo in photos}
    return {name: by_name.get(key) or by_stem.get(key, []) for name, key in keys.items()}


def photo_problems(
    photos: Iterable[SheetPhoto], matches: Mapping[str, Sequence[str]], body: ProductImportIn
) -> Iterator[Problem]:
    for photo in photos:
        files = matches[photo.name]
        if not files:
            yield Problem(photo.row, f'The photo "{photo.name}" was not chosen.')
        elif len(files) > 1:
            advice = "Write the full file name."
            yield Problem(photo.row, f'There are {len(files)} photos called "{photo.name}". {advice}')
        elif not body.dry_run and not _is_uploaded(body.photos[files[0]]):
            yield Problem(photo.row, f'The photo "{photo.name}" was not uploaded. Try again.')


def _is_uploaded(url: str | None) -> bool:
    return url is not None and local_path_for(url) is not None and not is_copied_media(url)


def photo_notices(products: Sequence[SheetProduct], unused: Sequence[str]) -> Iterator[Problem]:
    if unused:
        verb = "photo is" if len(unused) == 1 else "photos are"
        names = ", ".join(unused[:MAX_NAMES])
        more = f" and {len(unused) - MAX_NAMES} more" if len(unused) > MAX_NAMES else ""
        yield Problem(1, f"{len(unused)} chosen {verb} not in the list: {names}{more}.")
    for product in products:
        if not product.photos:
            advice = "The shop shows a placeholder until you add one."
            yield Problem(product.row, f'"{product.name}" has no photo. {advice}')
