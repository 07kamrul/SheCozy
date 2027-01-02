"""Older shops have starter texts from before some were corrected. Two migrations put those right."""

from collections.abc import AsyncIterator
from typing import Any

import pytest
import sqlalchemy as sa
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncSession

from app.core.db import engine
from app.modules.content.models import Faq, Page
from app.modules.content.starter import add_faqs, add_pages
from app.modules.content.starter.home import add_web_home
from app.modules.promotions.models import HomeSection

BUTTON = "e5f6a7b8c9d0"
WORDING = "f6a7b8c9d0e1"
CORRECTED = {
    BUTTON: {"return-policy"},
    WORDING: {
        "about-us", "privacy-policy", "size-guide", "How do I place an order?",
        "Shop by Moment", "Featured", "More to Love",
    },
}


@pytest.fixture
async def conn() -> AsyncIterator[AsyncConnection]:
    """A shop with its starter texts. Nothing is kept, because one migration also drops columns."""
    async with engine.connect() as connection:
        async with AsyncSession(bind=connection, join_transaction_mode="create_savepoint") as db:
            await add_pages(db)
            await add_faqs(db)
            await add_web_home(db)
            await db.commit()
        yield connection
        await connection.rollback()


def _run(sync_conn: sa.Connection, revision: str, step: str) -> None:
    script = ScriptDirectory.from_config(Config("alembic.ini")).get_revision(revision)
    with Operations.context(MigrationContext.configure(sync_conn)):
        getattr(script.module, step)()


async def _texts(conn: AsyncConnection) -> dict[str, tuple[Any, ...]]:
    """Every starter text of the shop, by its address, question or English title."""
    queries = (
        sa.select(Page.slug, Page.content_en, Page.content_bn),
        sa.select(Faq.question_en, Faq.answer_en, Faq.answer_bn),
        sa.select(HomeSection.title_en, HomeSection.title_bn),
    )
    return {name: tuple(texts) for query in queries for name, *texts in await conn.execute(query)}


@pytest.mark.parametrize("revision", CORRECTED)
async def test_an_older_shop_ends_up_with_the_texts_of_a_new_one(
    conn: AsyncConnection, revision: str
) -> None:
    new = await _texts(conn)
    await conn.run_sync(_run, revision, "downgrade")
    old = await _texts(conn)

    await conn.run_sync(_run, revision, "upgrade")
    once = await _texts(conn)
    await conn.run_sync(_run, revision, "upgrade")

    assert {name for name in new if old[name] != new[name]} == CORRECTED[revision]
    assert once == new
    assert await _texts(conn) == new, "running it again changes nothing"


@pytest.mark.parametrize("revision", CORRECTED)
async def test_texts_that_staff_wrote_stay_as_they_are(conn: AsyncConnection, revision: str) -> None:
    await conn.execute(sa.update(Page).values(content_en="<p>Our own.</p>", content_bn="<p>আমাদের লেখা।</p>"))
    await conn.execute(sa.update(Faq).values(answer_bn=None))
    await conn.execute(sa.update(HomeSection).values(title_bn="আমাদের বাছাই করা"))
    own = await _texts(conn)

    await conn.run_sync(_run, revision, "upgrade")

    assert await _texts(conn) == own
