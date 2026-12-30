"""One-time clean-up that takes everything copied from another shop off the website.

Copied products become drafts, copied pages, FAQs and posts are replaced by original ones, and made-up stock,
sales and discounts are removed. Your own products, texts and settings stay. Products are never deleted, and
existing orders do not change: the command compares every order before and after, and stops if one differs.

Run: python -m scripts.refresh_store            (shows what would change, changes nothing)
     python -m scripts.refresh_store --apply    (back up the database first)

To remove the copied image files afterwards, use scripts.remove_copied_images.
"""

import argparse
import asyncio
from collections.abc import Sequence
from pathlib import Path

from psycopg.errors import SerializationFailure
from sqlalchemy import Table, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.db import Base, SessionFactory
from app.models_registry import order_models
from app.modules.promotions.models import CouponRedemption
from scripts.import_scraped import BACKEND_DIR, invalidate_storefront_caches
from scripts.refresh_catalog import clean_catalog
from scripts.refresh_content import clean_content
from scripts.refresh_report import Change, report

DATA_DIR = BACKEND_DIR / "datastored" / "data"
REFRESHED = "refresh_store"
UNCHANGED = "Nothing was changed."


def _order_tables() -> tuple[Table, ...]:
    own = [
        mapper.local_table
        for mapper in Base.registry.mappers
        if mapper.class_.__module__ == order_models.__name__
    ]
    return tuple(sorted((*own, CouponRedemption.__table__), key=lambda table: table.name))


async def _order_checksums(db: AsyncSession) -> dict[str, tuple[int, str]]:
    """Row count and checksum of every table that belongs to an order."""
    checksums = {}
    for table in _order_tables():
        rows = await db.execute(
            text(
                "SELECT count(*), md5(coalesce(string_agg(md5(t::text), '' ORDER BY md5(t::text)), '')) "
                f'FROM "{table.name}" t'
            )
        )
        checksums[table.name] = tuple(rows.one())
    return checksums


async def _refresh(db: AsyncSession, data_dir: Path) -> tuple[Sequence[Change], int]:
    """Make every change in the open transaction. Returns the changes and the number of orders."""
    before = await _order_checksums(db)
    changes = [*await clean_catalog(db, data_dir), *await clean_content(db, data_dir)]
    await db.flush()
    if await _order_checksums(db) != before:
        raise SystemExit(f"{UNCHANGED} An existing order would have changed. Please report this as a bug.")
    return changes, before["orders"][0]


async def main(apply: bool = False, data_dir: Path = DATA_DIR) -> None:
    if not (data_dir / "products.json").is_file():
        raise SystemExit(f"{UNCHANGED} The copied catalog is needed to recognise its texts: {data_dir}")
    async with SessionFactory() as db:
        # One fixed view of the shop, so an order that comes in meanwhile is not mistaken for a change.
        await db.connection(execution_options={"isolation_level": "REPEATABLE READ"})
        try:
            changes, orders = await _refresh(db, data_dir)
            print("" if apply else "PREVIEW\n")
            print(report(changes))
            print(f"Orders: {orders} checked, none of them changes.\n")
            if not apply:
                await db.rollback()
                print(f"{UNCHANGED} Back up the database, then run this again with --apply.")
                return
            made = {change.what: change.count for change in changes if change.count and not change.is_note}
            if made:
                record_audit(db, None, REFRESHED, "store", None, after=made)
            await db.commit()
        except DBAPIError as exc:
            if not isinstance(exc.orig, SerializationFailure):
                raise
            raise SystemExit(f"{UNCHANGED} An order or edit came in meanwhile. Run it again.") from exc
    await invalidate_storefront_caches()
    print("Done. The website shows the new content now.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Take content copied from another shop off the website.")
    parser.add_argument("--apply", action="store_true", help="Make the changes. Back up the database first.")
    asyncio.run(main(apply=parser.parse_args().apply))
