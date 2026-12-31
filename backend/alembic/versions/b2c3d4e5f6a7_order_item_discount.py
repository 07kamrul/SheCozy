"""order_items.discount: the share of the coupon in each line, for exact refunds

Orders from before keep NULL: which lines their coupon applied to was never recorded.

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-12-31 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "b2c3d4e5f6a7"
down_revision: str | Sequence[str] | None = "a1b2c3d4e5f6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _has_column(table: str, column: str) -> bool:
    insp = sa.inspect(op.get_bind())
    return insp.has_table(table) and any(c["name"] == column for c in insp.get_columns(table))


def upgrade() -> None:
    if not _has_column("order_items", "discount"):
        op.add_column("order_items", sa.Column("discount", sa.Numeric(precision=12, scale=2), nullable=True))


def downgrade() -> None:
    if _has_column("order_items", "discount"):
        op.drop_column("order_items", "discount")
