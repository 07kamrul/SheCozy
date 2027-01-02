"""products.short_description_bn, description_html_bn and campaigns.name_bn; clearer starter texts

Products and collections from before keep NULL: their English text is shown in both languages until staff
add the Bangla one. Some Bangla starter texts were wrong, such as "above the bust" for its fullest part in the
size guide, or unlike the words of the website, such as "cart" for its bag. app.seed adds a starter text only
once, so those of shops that have them are put right here, sentence by sentence. What staff wrote stays.

Revision ID: f6a7b8c9d0e1
Revises: e5f6a7b8c9d0
Create Date: 2027-01-02 19:30:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "f6a7b8c9d0e1"
down_revision: str | Sequence[str] | None = "e5f6a7b8c9d0"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COLUMNS = (
    ("products", "short_description_bn", sa.String(500)),
    ("products", "description_html_bn", sa.Text()),
    ("campaigns", "name_bn", sa.String(120)),
)
# Table, the column that names a row, the column with its Bangla text, the row, the old words, the new ones.
CORRECTIONS = (
    ("pages", "slug", "content_bn", "about-us",
     "অন্তর্বাস কেনা হওয়া উচিত", "অন্তর্বাস কেনার অভিজ্ঞতা হওয়া উচিত"),
    ("pages", "slug", "content_bn", "about-us",
     "দোকানের কাউন্টারে দাঁড়িয়ে নয়, বাংলাদেশের যে নারীরা\nঘরে বসে",
     "বাংলাদেশের যে নারীরা দোকানের কাউন্টারে\nদাঁড়িয়ে নয়, বরং ঘরে বসে"),
    ("pages", "slug", "content_bn", "privacy-policy",
     "সংরক্ষিত ঠিকানা, উইশলিস্ট", "সেভ করা ঠিকানা, উইশলিস্ট"),
    ("pages", "slug", "content_bn", "privacy-policy", "আপনার কার্ট, সাইন ইন", "আপনার ব্যাগ, সাইন ইন"),
    ("pages", "slug", "content_bn", "size-guide",
     "<strong>বুকের ওপরে।</strong>", "<strong>বুকের ভরাট অংশ।</strong>"),
    ("pages", "slug", "content_bn", "size-guide",
     "সমান থাকে এবং নিচে দুটি আঙুল ঢোকে।", "সমান থাকে এবং ব্যান্ডের নিচে দুটি আঙুল ঢোকে।"),
    ("pages", "slug", "content_bn", "size-guide",
     "কাপ মসৃণ থাকে, ফাঁকা থাকে না বা বাইরে বেরিয়ে আসে না।",
     "কাপ মসৃণভাবে বসে, কোথাও ফাঁকা থাকে না, কিছু উপচেও পড়ে না।"),
    ("faqs", "question_en", "answer_bn", "How do I place an order?",
     "রং বেছে কার্টে রাখুন।", "রং বেছে ব্যাগে রাখুন।"),
    ("home_sections", "title_en", "title_bn", "Shop by Moment",
     "মুহূর্ত অনুযায়ী কিনুন", "উপলক্ষ অনুযায়ী কিনুন"),
    ("home_sections", "title_en", "title_bn", "Featured", "বাছাই করা", "বাছাই করা পণ্য"),
    ("home_sections", "title_en", "title_bn", "More to Love", "আরও দেখুন", "আরও পছন্দের পণ্য"),
)


def _columns(table: str) -> set[str]:
    insp = sa.inspect(op.get_bind())
    return {column["name"] for column in insp.get_columns(table)} if insp.has_table(table) else set()


def _correct(back: bool = False) -> None:
    for name, key, column, row, *words in CORRECTIONS:
        if not _columns(name):
            continue
        old, new = reversed(words) if back else words
        table = sa.table(name, sa.column(key), sa.column(column))
        text = table.c[column]
        # A title is ours only as a whole, because staff may use the same words in a title of their own.
        is_ours = text == old if column == "title_bn" else sa.func.strpos(text, old) > 0
        op.execute(
            table.update()
            .where(table.c[key] == row, is_ours)
            .values({column: sa.func.replace(text, old, new)})
        )


def upgrade() -> None:
    for table, name, type_ in COLUMNS:
        there = _columns(table)
        if there and name not in there:
            op.add_column(table, sa.Column(name, type_, nullable=True))
    _correct()


def downgrade() -> None:
    _correct(back=True)
    for table, name, _type in COLUMNS:
        if name in _columns(table):
            op.drop_column(table, name)
