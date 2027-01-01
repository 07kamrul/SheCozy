"""Text copied from another shop may fill in imported drafts, but never a product that is on sale."""

import json
from pathlib import Path

from sqlalchemy import select

from app.core.db import SessionFactory
from app.modules.catalog.models import Category, Product
from scripts.backfill_descriptions import backfill_database

COPIED = "<p>Soft cups with a wide band that stays in place all day, made of breathable cotton.</p>"


async def test_only_drafts_get_copied_text(client, tmp_path: Path) -> None:
    async with SessionFactory() as db:
        category = Category(slug="backfill-bras", name_en="Backfill bras")
        db.add(category)
        await db.flush()
        for status in ("draft", "active", "archived"):
            db.add(Product(slug=f"backfill-{status}", name_en=f"Backfill {status}", status=status,
                           primary_category_id=category.id))
        await db.commit()
    source = tmp_path / "products.json"
    source.write_text(json.dumps([
        {"slug": f"backfill-{status}", "name_bn": "নরম ব্রা", "description_html": COPIED}
        for status in ("draft", "active", "archived")
    ]), encoding="utf-8")

    result = await backfill_database(source)

    async with SessionFactory() as db:
        rows = (await db.execute(select(Product).where(Product.slug.like("backfill-%")))).scalars().all()
    filled = {row.status for row in rows if row.description_html or row.name_bn}
    assert filled == {"draft"}
    assert result["descriptions_updated"] == 1
