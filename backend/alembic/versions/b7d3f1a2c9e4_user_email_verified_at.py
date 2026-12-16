"""users.email_verified_at (blocks email-match pre-hijacking in social login)

Revision ID: b7d3f1a2c9e4
Revises: 8c41d2e7a9b3
Create Date: 2026-12-16 01:00:00.000000

Idempotent: a no-op on a database already created from current models.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "b7d3f1a2c9e4"
down_revision: str | Sequence[str] | None = "8c41d2e7a9b3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _has_column(table: str, column: str) -> bool:
    insp = sa.inspect(op.get_bind())
    return insp.has_table(table) and any(c["name"] == column for c in insp.get_columns(table))


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())
    if insp.has_table("users") and not _has_column("users", "email_verified_at"):
        op.add_column("users", sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    if _has_column("users", "email_verified_at"):
        op.drop_column("users", "email_verified_at")
