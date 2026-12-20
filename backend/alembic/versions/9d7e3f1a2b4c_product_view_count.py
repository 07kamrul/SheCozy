"""product view_count for PDP social proof

Revision ID: 9d7e3f1a2b4c
Revises: 8c41d2e7a9b3
Create Date: 2026-12-20 00:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "9d7e3f1a2b4c"
down_revision: str | Sequence[str] | None = "8c41d2e7a9b3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _has_column(table: str, column: str) -> bool:
    insp = sa.inspect(op.get_bind())
    return insp.has_table(table) and any(c["name"] == column for c in insp.get_columns(table))


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())
    if insp.has_table("products") and not _has_column("products", "view_count"):
        op.add_column(
            "products",
            sa.Column("view_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        )


def downgrade() -> None:
    if _has_column("products", "view_count"):
        op.drop_column("products", "view_count")
