"""pages: the return policy names the button that the order page really has

The starter text said "Return / exchange", in Bangla too. app.seed adds a starter page only once, so the
pages of shops that have it are put right here.

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2027-01-02 18:10:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "e5f6a7b8c9d0"
down_revision: str | Sequence[str] | None = "d4e5f6a7b8c9"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD = "<strong>Return / exchange</strong>"
NEW = {
    "content_en": "<strong>Request return or exchange</strong>",
    "content_bn": "<strong>রিটার্ন বা এক্সচেঞ্জ করুন</strong>",
}
PAGES = sa.table("pages", sa.column("slug"), *(sa.column(name) for name in NEW))


def _replace(name: str, old: str, new: str) -> None:
    if not sa.inspect(op.get_bind()).has_table("pages"):
        return
    content = PAGES.c[name]
    op.execute(
        PAGES.update()
        .where(PAGES.c.slug == "return-policy", sa.func.strpos(content, old) > 0)
        .values({name: sa.func.replace(content, old, new)})
    )


def upgrade() -> None:
    for name, new in NEW.items():
        _replace(name, OLD, new)


def downgrade() -> None:
    for name, new in NEW.items():
        _replace(name, new, OLD)
