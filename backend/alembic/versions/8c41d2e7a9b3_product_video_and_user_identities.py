"""product video_url and user_identities (social login)

Revision ID: 8c41d2e7a9b3
Revises: 5fab37237017
Create Date: 2026-12-16 00:00:00.000000

The initial revision is empty (schema is bootstrapped with metadata.create_all), so these steps
check the live schema first: they are no-ops on a database already created from current models.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "8c41d2e7a9b3"
down_revision: str | Sequence[str] | None = "5fab37237017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _inspector() -> sa.Inspector:
    return sa.inspect(op.get_bind())


def _has_column(table: str, column: str) -> bool:
    insp = _inspector()
    return insp.has_table(table) and any(c["name"] == column for c in insp.get_columns(table))


def upgrade() -> None:
    insp = _inspector()
    if insp.has_table("products") and not _has_column("products", "video_url"):
        op.add_column("products", sa.Column("video_url", sa.String(length=500), nullable=True))
    if insp.has_table("users") and not insp.has_table("user_identities"):
        op.create_table(
            "user_identities",
            sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
            sa.Column(
                "user_id", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
            ),
            sa.Column("provider", sa.String(length=20), nullable=False),
            sa.Column("provider_user_id", sa.String(length=255), nullable=False),
            sa.Column("email", postgresql.CITEXT(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.UniqueConstraint("provider", "provider_user_id", name="uq_user_identities_provider_uid"),
        )
        op.create_index("ix_user_identities_user_id", "user_identities", ["user_id"])


def downgrade() -> None:
    insp = _inspector()
    if insp.has_table("user_identities"):
        op.drop_index("ix_user_identities_user_id", table_name="user_identities")
        op.drop_table("user_identities")
    if _has_column("products", "video_url"):
        op.drop_column("products", "video_url")
