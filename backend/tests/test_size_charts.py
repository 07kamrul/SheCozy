"""The size chart a shop starts with is complete in English and in Bangla."""

import re
import unicodedata
from copy import deepcopy

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import SizeChart
from app.modules.catalog.size_charts import CHART, CHART_NAME, renew_size_chart, starter_size_chart

OLD_NAME = "Size Guide / সাইজ চার্ট (Inch)"
# What older versions of app.seed saved: both languages in one text, and notes in Bangla only.
OLD_TABS = [
    {
        "title": "Bra Size",
        "columns": ["Under Bust / নিচের মাপ (ইঞ্চি)", "Over Bust / উপরের মাপ (ইঞ্চি)", "Cup / কাপ"],
        "rows": [
            ["32", '26" – 28"', '31" – 33"', "A / B"],
            ["34", '28" – 30"', '33" – 35"', "B / C"],
            ["36", '30" – 32"', '35" – 37"', "B / C"],
            ["38", '32" – 34"', '37" – 39"', "C / D"],
            ["40", '34" – 36"', '39" – 41"', "C / D"],
            ["42", '36" – 38"', '41" – 43"', "D"],
        ],
        "note": (
            "বিঃদ্রঃ সঠিক ফিটিংয়ের জন্য ফিতা দিয়ে বুকের নিচের মাপ (Under "
            "Bust) ও উপরের মাপ (Over Bust) মেপে সাইজ নির্বাচন করুন।"
        ),
    },
    {
        "title": "Panty Size",
        "columns": ["Waist / কোমর (ইঞ্চি)", "Hip / হিপ (ইঞ্চি)"],
        "rows": [
            ["S", '24" – 26"', '34" – 36"'],
            ["M", '26" – 28"', '36" – 38"'],
            ["L", '28" – 30"', '38" – 40"'],
            ["XL", '30" – 32"', '40" – 42"'],
            ["XXL", '32" – 35"', '42" – 45"'],
            ["Free Size", '26" – 34"', '34" – 42"'],
        ],
        "note": "বিঃদ্রঃ হাইজিন কারণে প্যান্টি রিটার্ন বা এক্সচেঞ্জযোগ্য নয়। দুই সাইজের মাঝামাঝি হলে বড় সাইজটি বেছে নিন।",
    },
    {
        "title": "Nighty Size",
        "columns": ["Bra Size Fit", "Chest / বডি (ইঞ্চি)", "Length / লম্বা (ইঞ্চি)"],
        "rows": [
            ["M", "34", '36" – 38"', '52" – 54"'],
            ["L", "36", '38" – 40"', '53" – 55"'],
            ["XL", "38", '40" – 42"', '54" – 56"'],
            ["XXL", "40 – 42", '42" – 44"', '55" – 56"'],
            ["Free Size (Stretchable)", "32 – 38 Fits", '32" – 40"', '52" – 55"'],
        ],
        "note": (
            "বিঃদ্রঃ Free Size Nighty গুলো স্ট্রেচেবল/অ্যাডজাস্টেবল হওয়ায় "
            "৩২ থেকে ৩৮ বডি সাইজ পর্যন্ত আরামদায়কভাবে ফিট হবে।"
        ),
    },
]


SIZES = re.compile(r"[0-9]{2}( ?– ?[0-9]{2})?|X*[SML]|[A-D]( / [A-D])?")


async def _charts(db: AsyncSession) -> list[tuple[str, dict]]:
    await db.flush()
    rows = await db.execute(select(SizeChart.name, SizeChart.content).order_by(SizeChart.id))
    return [(name, content) for name, content in rows]


def test_every_text_of_the_chart_is_in_both_languages() -> None:
    assert [tab["title"] for tab in CHART["tabs"]] == ["Bra size", "Panty size", "Nighty size"]
    texts = [(CHART_NAME, CHART["name_bn"]), *CHART["words_bn"].items()]
    for tab in CHART["tabs"]:
        assert len(tab["columns"]) == len(tab["columns_bn"]) == len(tab["rows"][0]) - 1
        texts += [(tab["title"], tab["title_bn"]), (tab["note"], tab["note_bn"])]
        texts += zip(tab["columns"], tab["columns_bn"], strict=True)

    for english, bangla in texts:
        assert not re.search("[\u0980-\u09ff]", english), english
        assert bangla and not re.search("[A-Za-z]", bangla), bangla
        assert bangla == unicodedata.normalize("NFC", bangla)


def test_both_languages_share_the_numbers_so_staff_correct_them_once() -> None:
    cells = {cell for tab in CHART["tabs"] for row in tab["rows"] for cell in row}
    words = {cell for cell in cells if '"' not in cell and not SIZES.fullmatch(cell)}

    assert words == set(CHART["words_bn"]), "a cell is a measure, a size as on the label, or has Bangla words"
    assert [key for tab in CHART["tabs"] for key in tab if key.startswith("rows")] == ["rows"] * 3


async def test_an_older_shop_gets_the_chart_in_both_languages(db: AsyncSession) -> None:
    measured_by_staff = deepcopy(OLD_TABS)
    measured_by_staff[0]["rows"][0][1] = '25" – 27"'
    own = [
        (OLD_NAME, {"tabs": measured_by_staff}),
        ("Shapewear", {"tabs": [{"title": "Shapewear", "columns": ["Waist"], "rows": [["M", "28"]]}]}),
    ]
    charts = [(OLD_NAME, {"tabs": OLD_TABS}), *own]
    db.add_all(SizeChart(name=name, content=content) for name, content in charts)
    await db.flush()

    await renew_size_chart(db)
    await renew_size_chart(db)

    assert await _charts(db) == [(CHART_NAME, CHART), *own]


async def test_a_new_chart_needs_no_renewal(db: AsyncSession) -> None:
    db.add(starter_size_chart())

    await renew_size_chart(db)

    assert await _charts(db) == [(CHART_NAME, CHART)]
