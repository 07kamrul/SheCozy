"""Reads the shop's product list: a spreadsheet saved as CSV, with a row for each size and colour.

This part only reads and checks. saving.py compares the result with the shop and saves it.
"""

import csv
import io
import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace
from decimal import Decimal
from itertools import product as combinations
from typing import Any

from app.modules.catalog.product_import.cells import LOST_LETTERS, READERS, Mistake, match_key

COLUMNS = (
    "name", "name_bn", "category", "brand", "description", "description_bn", "size", "colour", "price",
    "old_price", "stock", "cost_price", "sku", "photos",
)
REQUIRED = ("name", "category", "price", "stock")
OTHER_TITLES = {
    "sizes": "size", "color": "colour", "colors": "colour", "colours": "colour", "photo": "photos",
    "image": "photos", "images": "photos",
}
MAX_ROWS = 500
MAX_VARIANTS = 200  # of one product


@dataclass(frozen=True)
class Problem:
    row: int  # as the spreadsheet counts, so 1 is the row with the column names
    message: str


@dataclass(frozen=True)
class SheetPhoto:
    row: int
    name: str
    color: str  # empty when the photo is for every colour


@dataclass(frozen=True)
class SheetVariant:
    row: int
    size: str
    color: str
    price: Decimal
    old_price: Decimal | None
    cost_price: Decimal
    stock: int
    sku: str

    @property
    def label(self) -> str:
        return " / ".join(part for part in (self.size, self.color) if part) or "one size"


@dataclass(frozen=True)
class SheetProduct:
    row: int
    name: str
    name_bn: str
    category: str
    brand: str
    description: str
    description_bn: str
    photos: tuple[SheetPhoto, ...]
    variants: tuple[SheetVariant, ...]


@dataclass(frozen=True)
class ProductSheet:
    products: tuple[SheetProduct, ...] = ()
    errors: tuple[Problem, ...] = ()
    notices: tuple[Problem, ...] = ()


@dataclass(frozen=True)
class _Row:
    """One row of the list. A cell with a mistake is None."""

    number: int
    is_right: bool
    name: str | None
    name_bn: str | None
    category: str
    brand: str
    description: str
    description_bn: str
    size: tuple[str, ...] | None
    colour: tuple[str, ...] | None
    price: Decimal | None
    old_price: Decimal | None
    cost_price: Decimal | None
    stock: int | None
    sku: str | None
    photos: tuple[str, ...]


# --- Rows ---
def _read_row(number: int, cells: dict[str, str]) -> tuple[_Row, list[Problem]]:
    values: dict[str, Any] = {}
    mistakes = []
    for column in COLUMNS:
        cell = cells.get(column, "")
        try:
            values[column] = READERS[column](cell) if column in READERS else cell
        except Mistake as mistake:
            values[column] = None
            mistakes.append(str(mistake))
    if values["price"] and values["old_price"] and values["old_price"] <= values["price"]:
        mistakes.append("The old price must be higher than the price. Leave it empty if there is none.")
    count = len(values["size"] or "1") * len(values["colour"] or "1")
    if values["sku"] and count > 1:
        mistakes.append(f"One SKU cannot be used for {count} sizes or colours. Give each its own row.")
    row = _Row(number=number, is_right=not mistakes, **values)
    return row, [Problem(number, mistake) for mistake in mistakes]


# --- Products ---
def _first(rows: Sequence[_Row], column: str) -> str:
    return next((value for row in rows if (value := getattr(row, column))), "")


def _disagreements(rows: Sequence[_Row], column: str) -> list[Problem]:
    first = next((row for row in rows if getattr(row, column)), None)
    if first is None:
        return []
    agreed = getattr(first, column)
    message = f'Row {first.number} has the {column} "{agreed}" for this product. Use the same one.'
    typed = [(row.number, getattr(row, column)) for row in rows]
    return [
        Problem(number, message) for number, value in typed if value and match_key(value) != match_key(agreed)
    ]


def _gaps(rows: Sequence[_Row], column: str) -> list[Problem]:
    """Shoppers choose a size and a colour, so a product has them everywhere or nowhere."""
    if not any(getattr(row, column) for row in rows):
        return []
    message = f"Other rows of this product have a {column}. Write one here too."
    return [Problem(row.number, message) for row in rows if getattr(row, column) == ()]


def _photos(rows: Sequence[_Row]) -> tuple[SheetPhoto, ...]:
    """Photos in the order of the list. One that is named for a single colour belongs to that colour."""
    named = [
        SheetPhoto(row.number, name, row.colour[0] if row.colour and len(row.colour) == 1 else "")
        for row in rows
        for name in row.photos
    ]
    photos: dict[str, SheetPhoto] = {}
    for photo in named:
        first = photos.setdefault(match_key(photo.name), photo)
        if match_key(first.color) != match_key(photo.color):
            photos[match_key(photo.name)] = replace(first, color="")
    return tuple(photos.values())


def _variants(rows: Sequence[_Row]) -> tuple[list[SheetVariant], list[Problem]]:
    found: dict[tuple[str, str], SheetVariant] = {}
    problems = []
    for row in rows:
        if not row.is_right or row.price is None or row.cost_price is None or row.stock is None:
            continue  # its mistakes are in the answer already
        repeated = []
        for size, color in combinations(row.size or ("",), row.colour or ("",)):
            key = (match_key(size), match_key(color))
            variant = SheetVariant(
                row.number, size, color, row.price, row.old_price, row.cost_price, row.stock, row.sku or ""
            )
            if found.setdefault(key, variant) is not variant:
                repeated.append(found[key])
        if repeated:
            first = repeated[0]
            message = f"Row {first.row} has {first.label} already. Put its stock in one row."
            problems.append(Problem(row.number, message))
    return list(found.values()), problems


def _product(rows: Sequence[_Row]) -> tuple[SheetProduct | None, list[Problem]]:
    first = rows[0]
    count = sum(len(row.size or "1") * len(row.colour or "1") for row in rows)
    if count > MAX_VARIANTS:
        message = f"This makes {count} sizes and colours. A product can have at most {MAX_VARIANTS}."
        return None, [Problem(first.number, message)]
    category = _first(rows, "category")
    variants, repeated = _variants(rows)
    problems = [
        *([] if category else [Problem(first.number, "Write the category.")]),
        *_disagreements(rows, "category"),
        *_disagreements(rows, "brand"),
        *_gaps(rows, "size"),
        *_gaps(rows, "colour"),
        *repeated,
    ]
    product = SheetProduct(
        row=first.number,
        name=first.name or "",
        name_bn=_first(rows, "name_bn"),
        category=category,
        brand=_first(rows, "brand"),
        description=_first(rows, "description"),
        description_bn=_first(rows, "description_bn"),
        photos=_photos(rows),
        variants=tuple(variants),
    )
    return product, problems


def _repeated_skus(products: Iterable[SheetProduct]) -> list[Problem]:
    rows: dict[str, int] = {}
    problems = []
    for variant in (variant for product in products for variant in product.variants if variant.sku):
        first = rows.setdefault(match_key(variant.sku), variant.row)
        if first != variant.row:
            problems.append(Problem(variant.row, f'Row {first} uses the SKU "{variant.sku}" already.'))
    return problems


# --- The file ---
def _lines(text: str) -> list[tuple[int, list[str]]]:
    """The rows with something in them, numbered as in the spreadsheet."""
    text = text.removeprefix("\ufeff")
    separator = max(",;\t", key=text.partition("\n")[0].count)
    lines = csv.reader(io.StringIO(text, newline=""), delimiter=separator)
    cleaned = [(number, [cell.strip() for cell in cells]) for number, cells in enumerate(lines, start=1)]
    return [(number, cells) for number, cells in cleaned if any(cells)]


def _column(title: str) -> str:
    name = re.sub(r"[\s_-]+", "_", title.lower())
    return OTHER_TITLES.get(name, name)


def _check_header(titles: Sequence[str]) -> tuple[list[Problem], list[Problem]]:
    """What is wrong with the column names, and what is only worth pointing out."""
    columns = [_column(title) for title in titles]
    missing = [column for column in REQUIRED if column not in columns]
    twice = [column for column in COLUMNS if columns.count(column) > 1]
    errors = [
        *([f"These columns are missing: {', '.join(missing)}. Use the template."] if missing else []),
        *(f'The column "{column}" is there twice. Use one, with commas in it if needed.' for column in twice),
    ]
    notices = [
        f'The column "{title}" is not used.' for title in titles if title and _column(title) not in COLUMNS
    ]
    return [Problem(1, error) for error in errors], [Problem(1, notice) for notice in notices]


def _refused(message: str) -> ProductSheet:
    return ProductSheet(errors=(Problem(1, message),))


def _read_products(titles: Sequence[str], lines: Sequence[tuple[int, list[str]]]) -> ProductSheet:
    columns = [_column(title) for title in titles]
    read_rows = [_read_row(number, dict(zip(columns, cells, strict=False))) for number, cells in lines]
    groups: dict[str, list[_Row]] = {}
    for row, _ in read_rows:
        if row.name:
            groups.setdefault(match_key(row.name), []).append(row)
    read_products = [_product(rows) for rows in groups.values()]
    products = tuple(product for product, _ in read_products if product and product.variants)
    errors = [
        *(problem for _, problems in (*read_rows, *read_products) for problem in problems),
        *_repeated_skus(products),
    ]
    return ProductSheet(products=products, errors=tuple(sorted(errors, key=lambda error: error.row)))


def read_sheet(text: str) -> ProductSheet:
    """The products in the list, and every mistake the shop has to correct."""
    if "\ufffd" in text or "\0" in text:
        return _refused(LOST_LETTERS)
    try:
        lines = _lines(text)
    except csv.Error:
        return _refused("This file cannot be read. Use the template and save it as CSV.")
    if len(lines) < 2:
        return _refused("The list is empty.")
    if len(lines) - 1 > MAX_ROWS:
        return _refused(f"The list has {len(lines) - 1} rows. Upload at most {MAX_ROWS} at a time.")
    titles = lines[0][1]
    errors, notices = _check_header(titles)
    sheet = ProductSheet(errors=tuple(errors)) if errors else _read_products(titles, lines[1:])
    return replace(sheet, notices=tuple(notices))
