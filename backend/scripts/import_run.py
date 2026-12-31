"""One run of scripts.import_scraped: where it reads, what it may change and what earlier runs have loaded."""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Collection
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.content.models import ImportedItem

ItemKey = tuple[str, str]  # (kind, slug / image URL / question)


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s or hashlib.sha1(text.encode("utf-8")).hexdigest()[:8]


def load_json(path: Path) -> list[Any]:
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


@dataclass(frozen=True)
class ImportRun:
    db: AsyncSession
    data_dir: Path
    publish: bool  # show what is imported to shoppers
    update_existing: bool  # else rows that are already there stay as they are
    known: frozenset[ItemKey]  # never touched again; empty when updating
    started_at: datetime

    def load(self, name: str) -> list[Any]:
        return load_json(self.data_dir / f"{name}.json")


async def load_known_items(db: AsyncSession) -> frozenset[ItemKey]:
    rows = await db.execute(select(ImportedItem.kind, ImportedItem.key))
    return frozenset((kind, key) for kind, key in rows)


async def remember_items(db: AsyncSession, items: Collection[ItemKey]) -> None:
    if not items:
        return
    values = [{"kind": kind, "key": key} for kind, key in sorted(items)]
    await db.execute(pg_insert(ImportedItem).values(values).on_conflict_do_nothing())
