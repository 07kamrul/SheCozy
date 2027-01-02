"""The size chart a shop starts with, in English and in Bangla.

Bangla pages show the texts ending in _bn. They are optional: a chart that staff add without them looks the
same in both languages. The numbers are there once, in `rows`, so staff correct them for both languages at
the same time. Bangla pages write measures, which have an inch mark, in Bangla digits.
"""

import hashlib
import json
import unicodedata
from collections.abc import Mapping, Sequence
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import SizeChart

CHART_NAME = "Size guide (inch)"
# The chart of older versions had both languages in one text. Its name and the hash of its content tell it.
OLD_CHART_NAME = "Size Guide / সাইজ চার্ট (Inch)"
OLD_CHART_HASH = "8f10a068781dcf92c14e8b1596863fe481725acd3435ceb88706b0ebc1fa85ea"


def _tab(
    title: tuple[str, str],
    columns: Mapping[str, str],
    rows: Sequence[Sequence[str]],
    note: tuple[str, str],
) -> dict[str, Any]:
    """One table. Titles, columns and notes are given in English and in Bangla."""
    return {
        "title": title[0],
        "title_bn": title[1],
        "columns": list(columns),
        "columns_bn": list(columns.values()),
        "rows": [list(row) for row in rows],
        "note": note[0],
        "note_bn": note[1],
    }


CHART: Mapping[str, Any] = {
    "name_bn": "সাইজ গাইড (ইঞ্চি)",
    "words_bn": {  # the cells that are neither a measure nor a size as on the label
        "Free size": "ফ্রি সাইজ",
        "Free size (stretchable)": "ফ্রি সাইজ (স্ট্রেচেবল)",
        "Fits 32 – 38": "32 – 38 সাইজে মানায়",
    },
    "tabs": [
        _tab(
            ("Bra size", "ব্রার সাইজ"),
            {
                "Under bust (inch)": "বুকের নিচের মাপ (ইঞ্চি)",
                "Over bust (inch)": "বুকের ভরাট অংশ (ইঞ্চি)",
                "Cup": "কাপ",
            },
            [
                ["32", '26" – 28"', '31" – 33"', "A / B"],
                ["34", '28" – 30"', '33" – 35"', "B / C"],
                ["36", '30" – 32"', '35" – 37"', "B / C"],
                ["38", '32" – 34"', '37" – 39"', "C / D"],
                ["40", '34" – 36"', '39" – 41"', "C / D"],
                ["42", '36" – 38"', '41" – 43"', "D"],
            ],
            (
                "For the right fit, measure under your bust and around its fullest part, then compare.",
                "ঠিকমতো ফিট পেতে বুকের নিচে ও বুকের সবচেয়ে ভরাট অংশে ফিতা দিয়ে মেপে এখানে মিলিয়ে নিন।",
            ),
        ),
        _tab(
            ("Panty size", "প্যান্টির সাইজ"),
            {"Waist (inch)": "কোমর (ইঞ্চি)", "Hip (inch)": "হিপ (ইঞ্চি)"},
            [
                ["S", '24" – 26"', '34" – 36"'],
                ["M", '26" – 28"', '36" – 38"'],
                ["L", '28" – 30"', '38" – 40"'],
                ["XL", '30" – 32"', '40" – 42"'],
                ["XXL", '32" – 35"', '42" – 45"'],
                ["Free size", '26" – 34"', '34" – 42"'],
            ],
            (
                "For hygiene reasons, panties can't be returned or exchanged. Between two sizes? Choose the "
                "larger one.",
                "স্বাস্থ্যগত কারণে প্যান্টি ফেরত বা বদল করা যায় না। দুই সাইজের মাঝামাঝি হলে বড়টি নিন।",
            ),
        ),
        _tab(
            ("Nighty size", "নাইটির সাইজ"),
            {
                "Bra size": "ব্রার সাইজ",
                "Chest (inch)": "বুক (ইঞ্চি)",
                "Length (inch)": "লম্বা (ইঞ্চি)",
            },
            [
                ["M", "34", '36" – 38"', '52" – 54"'],
                ["L", "36", '38" – 40"', '53" – 55"'],
                ["XL", "38", '40" – 42"', '54" – 56"'],
                ["XXL", "40 – 42", '42" – 44"', '55" – 56"'],
                ["Free size (stretchable)", "Fits 32 – 38", '32" – 40"', '52" – 55"'],
            ],
            (
                "Free size nighties stretch or can be adjusted, so they fit comfortably from size 32 to 38.",
                "ফ্রি সাইজের নাইটি স্ট্রেচেবল বা অ্যাডজাস্টেবল, তাই ৩২ থেকে ৩৮ সাইজ পর্যন্ত আরামে ফিট হয়।",
            ),
        ),
    ],
}


def starter_size_chart() -> SizeChart:
    return SizeChart(name=CHART_NAME, content=dict(CHART))


def _hash(content: dict[str, Any]) -> str:
    """The same for texts that read the same, whichever way their Bangla letters are stored."""
    text = unicodedata.normalize("NFC", json.dumps(content, sort_keys=True, ensure_ascii=False))
    return hashlib.sha256(text.encode()).hexdigest()


async def renew_size_chart(db: AsyncSession) -> None:
    """Gives older shops the chart in both languages. One that staff changed stays as it is."""
    old = select(SizeChart).where(SizeChart.name == OLD_CHART_NAME)
    for chart in (await db.execute(old)).scalars():
        if _hash(chart.content) == OLD_CHART_HASH:
            chart.name, chart.content = CHART_NAME, dict(CHART)
    await db.flush()
