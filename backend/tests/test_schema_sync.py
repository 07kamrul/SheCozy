"""Tests for app.core.schema_sync: columns present in the models but missing from the database are added."""

from collections.abc import AsyncIterator

import pytest
import sqlalchemy as sa
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncConnection

from app.core.db import engine
from app.core.schema_sync import SchemaSyncError, add_missing_columns
from app.models_registry import Base


@pytest.fixture
async def conn() -> AsyncIterator[AsyncConnection]:
    """Connection whose DDL is always rolled back (Postgres DDL is transactional)."""
    async with engine.connect() as connection:
        yield connection
        await connection.rollback()


def _columns(sync_conn: sa.Connection, table: str) -> dict[str, dict]:
    return {c["name"]: c for c in sa.inspect(sync_conn).get_columns(table)}


async def _widget_table_with_row(conn: AsyncConnection) -> None:
    await conn.execute(sa.text("CREATE TABLE sync_widgets (id bigint PRIMARY KEY)"))
    await conn.execute(sa.text("INSERT INTO sync_widgets (id) VALUES (1)"))


async def test_adds_dropped_model_columns_and_second_run_is_noop(conn):
    # Arrange
    await conn.execute(sa.text("ALTER TABLE products DROP COLUMN video_url, DROP COLUMN view_count"))

    # Act
    added = await conn.run_sync(add_missing_columns, Base.metadata)
    added_again = await conn.run_sync(add_missing_columns, Base.metadata)

    # Assert
    assert sorted(added) == ["products.video_url", "products.view_count"]
    assert added_again == []
    columns = await conn.run_sync(_columns, "products")
    assert columns["video_url"]["nullable"] is True
    assert columns["view_count"]["nullable"] is False


async def test_backfills_required_columns_from_model_defaults(conn):
    await _widget_table_with_row(conn)
    metadata = sa.MetaData()
    sa.Table(
        "sync_widgets",
        metadata,
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("is_active", sa.Boolean, default=True, nullable=False),
        sa.Column("config", JSONB, default=dict, nullable=False),
        sa.Column("rank", sa.Integer, server_default=sa.text("7"), nullable=False),
    )

    await conn.run_sync(add_missing_columns, metadata)

    row = (await conn.execute(sa.text("SELECT is_active, config, rank FROM sync_widgets"))).one()
    assert tuple(row) == (True, {}, 7)
    columns = await conn.run_sync(_columns, "sync_widgets")
    assert not any(columns[name]["nullable"] for name in ("is_active", "config", "rank"))


async def test_creates_keys_and_indexes_for_added_columns(conn):
    await _widget_table_with_row(conn)
    metadata = sa.MetaData()
    sa.Table("users", metadata, sa.Column("id", sa.BigInteger, primary_key=True))
    sa.Table(
        "sync_widgets",
        metadata,
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("user_id", sa.ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=True),
        sa.Column("slug", sa.String(20), unique=True, nullable=True),
        sa.UniqueConstraint("id", "slug", name="uq_sync_widgets_id_slug"),
    )

    await conn.run_sync(add_missing_columns, metadata)

    foreign_keys = await conn.run_sync(lambda c: sa.inspect(c).get_foreign_keys("sync_widgets"))
    indexes = await conn.run_sync(lambda c: sa.inspect(c).get_indexes("sync_widgets"))
    assert [fk["referred_table"] for fk in foreign_keys] == ["users"]
    assert foreign_keys[0]["options"] == {"ondelete": "CASCADE"}
    assert sorted(ix["column_names"] for ix in indexes) == [["id", "slug"], ["slug"], ["user_id"]]


async def test_required_column_without_default_fails_clearly_when_table_has_rows(conn):
    await _widget_table_with_row(conn)
    metadata = sa.MetaData()
    sa.Table(
        "sync_widgets",
        metadata,
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("code", sa.String(10), nullable=False),
    )

    with pytest.raises(SchemaSyncError, match=r"sync_widgets\.code"):
        await conn.run_sync(add_missing_columns, metadata)


@pytest.mark.parametrize("rule", [sa.Computed("id * 2"), sa.Identity()], ids=["computed", "identity"])
async def test_column_that_the_database_fills_asks_for_a_migration(conn, rule):
    await conn.execute(sa.text("CREATE TABLE sync_widgets (id bigint PRIMARY KEY)"))
    metadata = sa.MetaData()
    sa.Table(
        "sync_widgets",
        metadata,
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("double", sa.BigInteger, rule),
    )

    with pytest.raises(SchemaSyncError, match=r"sync_widgets\.double .* Alembic migration"):
        await conn.run_sync(add_missing_columns, metadata)


async def test_required_column_without_default_is_added_to_empty_table(conn):
    await conn.execute(sa.text("CREATE TABLE sync_widgets (id bigint PRIMARY KEY)"))
    metadata = sa.MetaData()
    sa.Table(
        "sync_widgets",
        metadata,
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("code", sa.String(10), nullable=False),
    )

    assert await conn.run_sync(add_missing_columns, metadata) == ["sync_widgets.code"]


async def test_never_removes_columns_unknown_to_the_models(conn):
    await conn.execute(sa.text("ALTER TABLE products ADD COLUMN legacy_note text"))

    assert await conn.run_sync(add_missing_columns, Base.metadata) == []

    assert "legacy_note" in await conn.run_sync(_columns, "products")


async def test_restores_every_non_key_column_of_every_model_table(conn):
    """Whatever column a future deploy is missing, the result matches the models."""
    for table in Base.metadata.sorted_tables:
        for column in table.columns:
            if not column.primary_key:
                await conn.execute(sa.text(f'ALTER TABLE "{table.name}" DROP COLUMN "{column.name}" CASCADE'))

    await conn.run_sync(add_missing_columns, Base.metadata)

    diff = await conn.run_sync(
        lambda c: compare_metadata(MigrationContext.configure(c), Base.metadata)
    )
    assert diff == []
