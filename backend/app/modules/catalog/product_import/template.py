"""The spreadsheet that the shop fills in."""

import csv
import io

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import Category
from app.modules.catalog.product_import.sheet import COLUMNS

BYTE_ORDER_MARK = "\ufeff"  # Excel shows Bangla correctly only when the file starts with this
COTTON, SATIN = "Soft cotton bra (example)", "Satin nightdress (example)"
EXAMPLES = (
    {
        "name": COTTON, "name_bn": "নরম সুতির ব্রা (উদাহরণ)",
        "description": "Smooth cotton that stays cool.\nThe band has three rows of hooks.",
        "description_bn": "মসৃণ সুতি কাপড়, গরমেও আরাম।\nব্যান্ডে তিন সারি হুক।",
        "size": "34B", "colour": "Black", "price": "650", "stock": "5", "photos": "black-1.jpg, black-2.jpg",
    },
    {"name": COTTON, "size": "36B", "colour": "Black", "price": "650", "stock": "3"},
    {
        "name": COTTON, "size": "34B", "colour": "Nude", "price": "650", "stock": "4", "photos": "nude-1.jpg",
    },
    {
        "name": SATIN, "description": "Loose fit with thin straps.", "size": "M, L, XL", "colour": "Wine",
        "price": "1250", "old_price": "1450", "stock": "2", "photos": "satin.jpg",
    },
)


async def template_csv(db: AsyncSession) -> str:
    """A list with example rows, in a category that this shop has."""
    in_order = select(Category.name_en).where(Category.is_active).order_by(Category.sort_order, Category.id)
    category = (await db.execute(in_order.limit(1))).scalar_one_or_none() or "Bras"
    file = io.StringIO()
    sheet = csv.DictWriter(file, COLUMNS, restval="")
    sheet.writeheader()
    sheet.writerows({**example, "category": category} for example in EXAMPLES)
    return BYTE_ORDER_MARK + file.getvalue()
