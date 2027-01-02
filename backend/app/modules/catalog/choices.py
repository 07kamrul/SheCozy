"""The two things shoppers choose a product by: its size and its colour."""

import re
from collections.abc import Mapping

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import Attribute, AttributeValue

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

# Names that shops give their sizes and colours, in lower case. Sizes such as 34 or XL are the same in Bangla.
CHOICES_BN: Mapping[str, str] = {
    "free size": "ফ্রি সাইজ",
    "one size": "ওয়ান সাইজ",
    "standard": "স্ট্যান্ডার্ড",
    "assorted": "মিশ্র রং",
    "multicolor": "নানা রং",
    "multicolour": "নানা রং",
    "transparent": "স্বচ্ছ",
    "black": "কালো",
    "white": "সাদা",
    "off white": "অফ হোয়াইট",
    "ivory": "আইভরি",
    "nude": "ন্যুড",
    "skin": "স্কিন",
    "beige": "বেইজ",
    "champagne": "শ্যাম্পেইন",
    "pink": "গোলাপি",
    "baby pink": "বেবি পিংক",
    "hot pink": "হট পিংক",
    "rose": "রোজ",
    "rose gold": "রোজ গোল্ড",
    "magenta": "ম্যাজেন্টা",
    "red": "লাল",
    "maroon": "মেরুন",
    "burgundy": "বারগান্ডি",
    "wine": "ওয়াইন",
    "wine red": "ওয়াইন রেড",
    "purple": "বেগুনি",
    "violet": "ভায়োলেট",
    "lavender": "ল্যাভেন্ডার",
    "lilac": "লাইলাক",
    "blue": "নীল",
    "sky blue": "আকাশি",
    "royal blue": "রয়েল ব্লু",
    "navy": "নেভি ব্লু",
    "navy blue": "নেভি ব্লু",
    "teal": "টিল",
    "turquoise": "ফিরোজা",
    "mint": "মিন্ট",
    "green": "সবুজ",
    "sea green": "সি গ্রিন",
    "olive": "জলপাই",
    "khaki": "খাকি",
    "grey": "ধূসর",
    "gray": "ধূসর",
    "ash": "ছাই",
    "silver": "রুপালি",
    "brown": "বাদামি",
    "chocolate": "চকলেট",
    "coffee": "কফি",
    "yellow": "হলুদ",
    "mustard": "সরষে হলুদ",
    "gold": "সোনালি",
    "golden": "সোনালি",
    "orange": "কমলা",
    "peach": "পিচ",
    "coral": "কোরাল",
    "cream": "ক্রিম",
}
SHADES_BN: Mapping[str, str] = {"light": "হালকা", "deep": "গাঢ়", "dark": "গাঢ়"}
_BETWEEN_COLORS = re.compile(r"\s*([-/&])\s*")
_BETWEEN_COLORS_BN = {"-": "-", "/": "/", "&": " ও "}


def _named(label: str) -> str | None:
    shade, _, color = label.partition(" ")
    if label not in CHOICES_BN and shade in SHADES_BN and color in CHOICES_BN:
        return f"{SHADES_BN[shade]} {CHOICES_BN[color]}"
    return CHOICES_BN.get(label)


def bangla_choice(label: str) -> str | None:
    """The Bangla name of a common size or colour, also of "Deep Blue" and "Black-White". None for others."""
    clean = " ".join(label.lower().split()).replace(" and ", " & ")
    if whole := _named(clean.replace("-", " ")):
        return whole
    parts = _BETWEEN_COLORS.split(clean)  # the signs between the colours are parts too
    names = [_BETWEEN_COLORS_BN[part] if place % 2 else _named(part) for place, part in enumerate(parts)]
    return None if None in names else "".join(name for name in names if name)


async def name_choices_in_bangla(db: AsyncSession) -> None:
    """Gives the well-known sizes and colours of an older shop their Bangla names. Its own labels stay."""
    nameless = func.coalesce(AttributeValue.label_bn, "") == ""
    rows = await db.execute(select(AttributeValue.id, AttributeValue.label_en).where(nameless))
    named = [{"id": id_, "label_bn": name} for id_, label in rows if (name := bangla_choice(label))]
    if named:
        await db.execute(update(AttributeValue), named)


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
