"""Add imported_items, media_assets, and catalog_sync_runs tables.

Revision ID: a1b2c3d4e5f6
Revises: 9d7e3f1a2b4c
Create Date: 2026-12-30 12:30:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "a1b2c3d4e5f6"
down_revision: str | Sequence[str] | None = "9d7e3f1a2b4c"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _inspector() -> sa.Inspector:
    return sa.inspect(op.get_bind())


def upgrade() -> None:
    insp = _inspector()

    if not insp.has_table("imported_items"):
        op.create_table(
            "imported_items",
            sa.Column("kind", sa.String(length=20), primary_key=True),
            sa.Column("key", sa.String(length=500), primary_key=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )

    if not insp.has_table("media_assets"):
        op.create_table(
            "media_assets",
            sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
            sa.Column("url", sa.String(length=500), nullable=False),
            sa.Column("relative_path", sa.String(length=500), nullable=False),
            sa.Column("folder", sa.String(length=120), nullable=False),
            sa.Column("original_filename", sa.String(length=255), nullable=True),
            sa.Column(
                "content_type",
                sa.String(length=100),
                nullable=False,
                server_default=sa.text("'image/webp'"),
            ),
            sa.Column("size_bytes", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
            sa.Column("width", sa.Integer(), nullable=True),
            sa.Column("height", sa.Integer(), nullable=True),
            sa.Column("sha256", sa.String(length=64), nullable=True),
            sa.Column(
                "source",
                sa.String(length=20),
                nullable=False,
                server_default=sa.text("'upload'"),
            ),
            sa.Column(
                "uploaded_by",
                sa.BigInteger(),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_media_assets_url", "media_assets", ["url"], unique=True)
        op.create_index("ix_media_assets_folder", "media_assets", ["folder"])
        op.create_index("ix_media_assets_sha256", "media_assets", ["sha256"])

    if not insp.has_table("catalog_sync_runs"):
        op.create_table(
            "catalog_sync_runs",
            sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
            sa.Column("state", sa.String(length=20), nullable=False),
            sa.Column(
                "stage",
                sa.String(length=40),
                nullable=False,
                server_default=sa.text("'init'"),
            ),
            sa.Column(
                "source",
                sa.String(length=20),
                nullable=False,
                server_default=sa.text("'startup'"),
            ),
            sa.Column("exit_code", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("message", sa.String(length=500), nullable=False, server_default=sa.text("''")),
            sa.Column("media_root", sa.String(length=500), nullable=True),
            sa.Column("summary", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
            sa.Column("log_tail", sa.Text(), nullable=True),
            sa.Column("started_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_catalog_sync_runs_state", "catalog_sync_runs", ["state"])


def downgrade() -> None:
    insp = _inspector()
    if insp.has_table("catalog_sync_runs"):
        op.drop_index("ix_catalog_sync_runs_state", table_name="catalog_sync_runs")
        op.drop_table("catalog_sync_runs")
    if insp.has_table("media_assets"):
        op.drop_index("ix_media_assets_sha256", table_name="media_assets")
        op.drop_index("ix_media_assets_folder", table_name="media_assets")
        op.drop_index("ix_media_assets_url", table_name="media_assets")
        op.drop_table("media_assets")
    if insp.has_table("imported_items"):
        op.drop_table("imported_items")
