"""Add columns that the models define but the live database is missing.

metadata.create_all() creates missing tables but never alters existing ones. entrypoint.sh runs this
after create_all and `alembic upgrade head`, so a deploy cannot start against a table that lacks a
column. It only ever adds: renames, type changes and drops still need an Alembic migration.

Run: python -m app.core.schema_sync
"""

import asyncio
import logging
from typing import Any

import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy.schema import AddConstraint

logger = logging.getLogger("schema_sync")

# Serialises concurrent container starts; any constant works as long as only this module uses it.
ADVISORY_LOCK_KEY = 7_426_901


class SchemaSyncError(Exception):
    """Raised when a missing column cannot be added safely."""


def _model_default(column: sa.Column) -> Any:
    """Python-side default that is safe to give every existing row, or None."""
    if column.default is None:
        return None
    if column.default.is_scalar:
        return column.default.arg
    if column.default.is_callable:
        value = column.default.arg(None)
        # Empty containers only: generated values (tokens, timestamps) must differ per row.
        return value if value in ({}, []) else None
    return None


def _has_rows(conn: sa.Connection, table: sa.Table) -> bool:
    return conn.execute(sa.select(sa.literal(1)).select_from(table).limit(1)).first() is not None


def _bare_column(column: sa.Column, *, nullable: bool) -> sa.Column:
    """Detached column without keys or indexes; _add_constraints creates those from the model."""
    server_default = column.server_default.arg if column.server_default is not None else None
    return sa.Column(column.name, column.type, server_default=server_default, nullable=nullable)


def _add_column(conn: sa.Connection, ops: Operations, column: sa.Column) -> None:
    table = column.table
    is_backfill_needed = not column.nullable and column.server_default is None and _has_rows(conn, table)
    if not is_backfill_needed:
        ops.add_column(table.name, _bare_column(column, nullable=column.nullable), schema=table.schema)
        return

    default = _model_default(column)
    if default is None:
        raise SchemaSyncError(
            f"{table.name}.{column.name} is required, has no default and {table.name} already has rows; "
            "write an Alembic migration that fills it"
        )
    ops.add_column(table.name, _bare_column(column, nullable=True), schema=table.schema)
    conn.execute(sa.update(table).values({column.name: default}))
    ops.alter_column(table.name, column.name, nullable=False, schema=table.schema)


def _add_constraints(conn: sa.Connection, table: sa.Table, added: set[str]) -> None:
    """Create the model's unique/foreign keys and indexes that use at least one added column.

    Postgres drops these together with their column, so they cannot exist already.
    """
    for constraint in table.constraints:
        is_supported = isinstance(constraint, sa.UniqueConstraint | sa.ForeignKeyConstraint)
        if is_supported and added & {c.name for c in constraint.columns}:
            conn.execute(AddConstraint(constraint))
    for index in table.indexes:
        if added & {c.name for c in index.columns}:
            index.create(conn)


def add_missing_columns(conn: sa.Connection, metadata: sa.MetaData) -> list[str]:
    """Add every model column missing from an existing table. Returns the added 'table.column' names."""
    context = MigrationContext.configure(conn, opts={"target_metadata": metadata})
    ops = Operations(context)
    inspector = sa.inspect(conn)
    added: list[str] = []
    for table in metadata.sorted_tables:
        if not inspector.has_table(table.name, schema=table.schema):
            continue
        existing = {c["name"] for c in inspector.get_columns(table.name, schema=table.schema)}
        missing = [c for c in table.columns if c.name not in existing]
        for column in missing:
            _add_column(conn, ops, column)
        _add_constraints(conn, table, {c.name for c in missing})
        added.extend(f"{table.name}.{c.name}" for c in missing)
    return added


async def main() -> None:
    from app.core.db import engine
    from app.models_registry import Base

    async with engine.begin() as conn:
        await conn.execute(sa.text("SELECT pg_advisory_xact_lock(:key)"), {"key": ADVISORY_LOCK_KEY})
        added = await conn.run_sync(add_missing_columns, Base.metadata)
    await engine.dispose()
    logger.info("schema sync: %s", f"added {', '.join(added)}" if added else "no missing columns")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    asyncio.run(main())
