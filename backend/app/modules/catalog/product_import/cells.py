"""Reads the cells of a product list: names, prices, stock and lists, typed the way people type them."""

import re
import unicodedata
from collections.abc import Callable, Hashable, Iterable
from decimal import Decimal
from functools import partial
from typing import Any

MAX_STOCK = 100_000
MAX_PRICE = Decimal("9999999999.99")
MAX_NAME, MAX_VALUE, MAX_SKU = 200, 60, 64
MAX_GROUP_NAME = 120  # of a category or brand
MAX_DESCRIPTION = 10_000
CENT = Decimal("0.01")

NUMBER = re.compile(r"-?(\d+|\d{1,3}(,\d{2,3})*,\d{3})(\.\d+)?")
CURRENCY = re.compile(r"৳|tk\.?|bdt|taka|/[-=]|\s", re.IGNORECASE)
LOST_LETTERS = (
    'Letters are lost in this file. Save the list as "CSV UTF-8": in Excel use Save As > CSV UTF-8, '
    "in Google Sheets use File > Download > CSV."
)


class Mistake(ValueError):
    """What is wrong with a cell, in words for the shop."""


def unique[T](items: Iterable[T], key: Callable[[T], Hashable]) -> list[T]:
    """Every item once, in the same order. The first one stays when several have the same key."""
    found: dict[Hashable, T] = {}
    for item in items:
        found.setdefault(key(item), item)
    return list(found.values())


def match_key(text: str) -> str:
    """Equal for texts that read the same, whatever their case, spacing and way of storing accents."""
    return " ".join(unicodedata.normalize("NFC", text).split()).casefold()


def _name(cell: str) -> str:
    name = " ".join(cell.split())
    if not name:
        raise Mistake("Write the product's name.")
    if len(name) < 2:
        raise Mistake("The name is too short.")
    if len(name) > MAX_NAME:
        raise Mistake(f"The name can have at most {MAX_NAME} characters.")
    return name


def _bangla_name(cell: str) -> str:
    if "??" in cell:
        raise Mistake(LOST_LETTERS)
    return _name(cell) if cell else ""


def _number(label: str, cell: str) -> Decimal:
    typed = CURRENCY.sub("", cell)
    if not NUMBER.fullmatch(typed):
        raise Mistake(f'The {label} "{cell[:20]}" is not a number.')
    return Decimal(typed.replace(",", ""))


def _price(cell: str, label: str = "price") -> Decimal:
    if not cell:
        raise Mistake(f"Write the {label}.")
    amount = _number(label, cell)
    if amount <= 0:
        raise Mistake(f"The {label} must be more than 0.")
    if amount > MAX_PRICE:
        raise Mistake(f"The {label} is too high.")
    if amount != amount.quantize(CENT):
        raise Mistake(f"The {label} can have at most 2 decimals.")
    return amount


def _old_price(cell: str) -> Decimal | None:
    return _price(cell, "old price") if cell else None


def _cost_price(cell: str) -> Decimal:
    return _price(cell, "cost price") if cell.strip("0.") else Decimal("0")


def _stock(cell: str) -> int:
    if not cell:
        raise Mistake("Write the stock: how many pieces you have. Write 0 if there are none.")
    typed = CURRENCY.sub("", cell)
    pieces = Decimal(typed.replace(",", "")) if NUMBER.fullmatch(typed) else Decimal("-1")
    if pieces < 0 or pieces % 1:
        raise Mistake("The stock must be a whole number, 0 or more.")
    if pieces > MAX_STOCK:
        raise Mistake(f"The stock can be at most {MAX_STOCK}.")
    return int(pieces)


def _text(cell: str, label: str, limit: int) -> str:
    if len(cell) > limit:
        raise Mistake(f"The {label} can have at most {limit} characters.")
    return cell


def _list(cell: str) -> tuple[str, ...]:
    """Several values in one cell, each of them once."""
    values = (" ".join(value.split()) for value in re.split(r"[,;|\n]", cell))
    return tuple(unique((value for value in values if value), match_key))


def _choices(cell: str, label: str) -> tuple[str, ...]:
    values = _list(cell)
    if any(len(value) > MAX_VALUE for value in values):
        raise Mistake(f"A {label} can have at most {MAX_VALUE} characters.")
    return values


READERS: dict[str, Callable[[str], Any]] = {
    "name": _name,
    "name_bn": _bangla_name,
    "category": partial(_text, label="category", limit=MAX_GROUP_NAME),
    "brand": partial(_text, label="brand", limit=MAX_GROUP_NAME),
    "description": partial(_text, label="description", limit=MAX_DESCRIPTION),
    "description_bn": partial(_text, label="description", limit=MAX_DESCRIPTION),
    "size": partial(_choices, label="size"),
    "colour": partial(_choices, label="colour"),
    "price": _price,
    "old_price": _old_price,
    "cost_price": _cost_price,
    "stock": _stock,
    "sku": partial(_text, label="SKU", limit=MAX_SKU),
    "photos": _list,
}
