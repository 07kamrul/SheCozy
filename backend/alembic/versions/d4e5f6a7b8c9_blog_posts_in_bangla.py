"""blog_posts.title_bn, excerpt_bn, content_html_bn: a post in Bangla beside its English text

Posts from before keep NULL and are shown as they are in both languages. app.seed fills in the starter
posts that nobody has changed.

Revision ID: d4e5f6a7b8c9
Revises: c3d4e5f6a7b8
Create Date: 2027-01-02 18:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "d4e5f6a7b8c9"
down_revision: str | Sequence[str] | None = "c3d4e5f6a7b8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLE = "blog_posts"
COLUMNS = {"title_bn": sa.String(200), "excerpt_bn": sa.String(500), "content_html_bn": sa.Text()}


def _columns() -> set[str]:
    insp = sa.inspect(op.get_bind())
    return {column["name"] for column in insp.get_columns(TABLE)} if insp.has_table(TABLE) else set()


def upgrade() -> None:
    there = _columns()
    for name, type_ in COLUMNS.items():
        if there and name not in there:
            op.add_column(TABLE, sa.Column(name, type_, nullable=True))


def downgrade() -> None:
    for name in COLUMNS.keys() & _columns():
        op.drop_column(TABLE, name)
