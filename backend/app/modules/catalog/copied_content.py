"""Recognises photos and text that came from the scraped catalog, so they cannot be published by mistake.

Photos are recognised by their folder. Text is recognised by a fingerprint of its words, kept in
imported_items when a scrape is loaded, so it is still found after a product is renamed or its text is pasted
into another one.
"""

import hashlib
import html
import posixpath
import re
from collections.abc import Iterable, Sequence
from urllib.parse import unquote

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict
from app.modules.catalog.models import Product
from app.modules.content.models import ImportedItem

COPIED_MEDIA_FOLDER = "scraped"
COPIED_MEDIA_PREFIX = f"/media/{COPIED_MEDIA_FOLDER}/"
TEXT_KIND = "text"
MIN_TEXT_LENGTH = 40  # shorter phrases ("Padded bra") are too generic to belong to anyone
MAX_NAMES_SHOWN = 5


def is_copied_media(url: str | None) -> bool:
    """Looks at the folder an address leads to, so "%73craped" and "own/../scraped" are found as well."""
    return COPIED_MEDIA_PREFIX in posixpath.normpath(unquote(url or ""))


def fingerprint(text: str | None) -> str | None:
    """Hash of the words a shopper reads, ignoring markup, spacing and case. None for very short text."""
    visible = html.unescape(re.sub(r"<[^>]+>", " ", text or ""))
    words = " ".join(visible.lower().split())
    return hashlib.sha256(words.encode()).hexdigest() if len(words) >= MIN_TEXT_LENGTH else None


async def remember_copied_texts(db: AsyncSession, texts: Iterable[str | None]) -> int:
    """Store the fingerprints of texts that were copied from another shop. Returns how many there are."""
    prints = sorted({found for text in texts if (found := fingerprint(text))})
    if prints:
        rows = [{"kind": TEXT_KIND, "key": value} for value in prints]
        await db.execute(pg_insert(ImportedItem).values(rows).on_conflict_do_nothing())
    return len(prints)


async def known_copied_texts(db: AsyncSession, fingerprints: Iterable[str]) -> frozenset[str]:
    wanted = set(fingerprints)
    if not wanted:
        return frozenset()
    rows = await db.execute(
        select(ImportedItem.key).where(ImportedItem.kind == TEXT_KIND, ImportedItem.key.in_(wanted))
    )
    return frozenset(rows.scalars())


def _text_prints(product: Product) -> frozenset[str]:
    texts = (
        product.description_html, product.description_html_bn,
        product.short_description, product.short_description_bn, product.seo_description,
    )
    return frozenset(found for text in texts if (found := fingerprint(text)))


async def copied_parts(db: AsyncSession, products: Sequence[Product]) -> dict[int, tuple[str, ...]]:
    """What each product still carries from a scrape ("photos", "text"). Clean products are left out."""
    prints = {p.id: _text_prints(p) for p in products}
    known = await known_copied_texts(db, frozenset[str]().union(*prints.values()))
    found = {
        p.id: (
            *(("photos",) if any(is_copied_media(i.url) for i in p.images) else ()),
            *(("text",) if prints[p.id] & known else ()),
        )
        for p in products
    }
    return {product_id: parts for product_id, parts in found.items() if parts}


def _refusal(names: Sequence[str], parts: Sequence[str]) -> str:
    if len(names) == 1:
        return (
            f'"{names[0]}" still has {" and ".join(parts)} copied from another shop. '
            "Replace them with your own before publishing."
        )
    shown = ", ".join(names[:MAX_NAMES_SHOWN])
    more = f" and {len(names) - MAX_NAMES_SHOWN} more" if len(names) > MAX_NAMES_SHOWN else ""
    return (
        f"{len(names)} products still have photos or text copied from another shop, so nothing was "
        f"published: {shown}{more}. Replace them with your own, or leave these products out."
    )


async def ensure_publishable(db: AsyncSession, products: Sequence[Product]) -> None:
    """Raise 409 COPIED_CONTENT naming every product that still has imported photos or text."""
    copied = await copied_parts(db, products)
    if not copied:
        return
    blocked = [p for p in products if p.id in copied]
    details = [{"id": p.id, "name": p.name_en, "copied": list(copied[p.id])} for p in blocked]
    raise Conflict(
        _refusal([p.name_en for p in blocked], copied[blocked[0].id]),
        code="COPIED_CONTENT",
        details={"products": details},
    )
