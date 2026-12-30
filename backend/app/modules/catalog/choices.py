"""The two things shoppers choose a product by: its size and its colour."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import Attribute

SIZE, COLOR = "size", "color"
_NEW_ATTRIBUTES = {
    SIZE: {"name_en": "Size", "name_bn": "সাইজ", "display": "button", "sort_order": 0},
    COLOR: {"name_en": "Color", "name_bn": "রং", "display": "swatch", "sort_order": 1},
}

COLOR_HEX = {
    "black": "#111111",
    "white": "#FFFFFF",
    "off white": "#FAF7F0",
    "ivory": "#FFFFF0",
    "nude": "#E8C3A9",
    "skin": "#E8C3A9",
    "beige": "#F5F5DC",
    "champagne": "#F1DDCF",
    "pink": "#F48FB1",
    "light pink": "#F8C8DC",
    "baby pink": "#F8C8DC",
    "hot pink": "#E9408E",
    "rose": "#C2556F",
    "red": "#D32F2F",
    "maroon": "#800000",
    "burgundy": "#6D1A2D",
    "purple": "#7B1FA2",
    "lavender": "#C9B6E4",
    "lilac": "#C8A2C8",
    "blue": "#1976D2",
    "sky blue": "#64B5F6",
    "royal blue": "#2A4BBF",
    "navy": "#1A237E",
    "navy blue": "#1A237E",
    "teal": "#00796B",
    "mint": "#A8E0C8",
    "green": "#388E3C",
    "olive": "#6B6B2A",
    "grey": "#9E9E9E",
    "gray": "#9E9E9E",
    "silver": "#C0C0C0",
    "brown": "#6D4C41",
    "chocolate": "#4E2E1E",
    "yellow": "#FBC02D",
    "mustard": "#D9A521",
    "golden": "#D4AF37",
    "orange": "#F57C00",
    "peach": "#FFAB91",
    "cream": "#FFFDD0",
    "ash": "#B0BEC5",
    "wine": "#722F37",
    "coffee": "#6F4E37",
}


async def ensure_attributes(db: AsyncSession) -> dict[str, Attribute]:
    """The size and colour attributes by their code. A new shop gets them here."""
    rows = await db.execute(select(Attribute).where(Attribute.code.in_(_NEW_ATTRIBUTES)))
    known = {attribute.code: attribute for attribute in rows.scalars()}
    missing = {
        code: Attribute(code=code, values=[], **fields)
        for code, fields in _NEW_ATTRIBUTES.items()
        if code not in known
    }
    db.add_all(missing.values())
    await db.flush()
    return {**known, **missing}
