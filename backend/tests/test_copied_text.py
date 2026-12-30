"""Recognising copied text, and proof that the shop's own starter texts are original."""

import re
from pathlib import Path

import pytest

from app.core.text import sanitize_html
from app.modules.catalog.copied_content import is_copied_media
from app.modules.content.starter import FAQS, PAGES, POSTS
from scripts.copied_text import copied_share, is_mostly_copied
from scripts.import_scraped import scraped_texts

COPIED_CATALOG = Path(__file__).resolve().parent.parent / "datastored" / "data"
COPIED = "<p>We keep a closed box delivery policy, so every parcel reaches you exactly as we packed it.</p>"
CHANCE = 0.25  # everyday phrases that two shops can share

STARTER_TEXTS = {
    **{f"{p.slug} (English)": p.content_en for p in PAGES},
    **{f"{p.slug} (Bangla)": p.content_bn for p in PAGES},
    **{f"{f.question_en} (English)": f.answer_en for f in FAQS},
    **{f"{f.question_en} (Bangla)": f.answer_bn for f in FAQS},
    **{p.slug: p.content_html for p in POSTS},
}


def test_text_with_only_the_contacts_changed_still_counts_as_copied() -> None:
    edited = COPIED.replace("</p>", " Call 01700000000.</p>").replace("<p>", "<div>")

    assert copied_share(COPIED, [COPIED]) == 1
    assert is_mostly_copied(edited, ["<p>Something else.</p>", COPIED])


@pytest.mark.parametrize("text", [None, "", "<p></p>", "<p>We answer every day until nine at night.</p>"])
def test_own_and_empty_text_is_not_copied(text: str | None) -> None:
    assert copied_share(text, [COPIED, None, ""]) == 0


def test_bangla_words_are_compared_whole() -> None:
    assert copied_share("ক্যাশ অন ডেলিভারি", ["ক্যাশ অন ডেলিভারি পাওয়া যায়"]) == 0, "three words are no run"
    assert copied_share("ঢাকার ভেতরে দুই দিনে ডেলিভারি।", ["<p>ঢাকার ভেতরে দুই দিনে ডেলিভারি</p>"]) == 1


@pytest.mark.parametrize("name", STARTER_TEXTS)
def test_starter_text_is_original(name: str) -> None:
    assert copied_share(STARTER_TEXTS[name], scraped_texts(COPIED_CATALOG)) < CHANCE


@pytest.mark.parametrize("name", STARTER_TEXTS)
def test_starter_text_survives_the_editor_and_names_no_contacts(name: str) -> None:
    text = STARTER_TEXTS[name]

    saved = sanitize_html(text) or ""

    assert re.sub(r' rel="[^"]*"', "", saved) == text, "saving it in admin would change it"
    assert not re.search(r"@|\+?88\s?01|\b01\d{3}", text), "contacts come from the store profile"


@pytest.mark.parametrize(
    ("url", "copied"),
    [
        ("/media/scraped/a.webp", True),
        ("https://cdn.example.com/media/scraped/a.webp", True),
        ("/media/%73craped/a.webp", True),
        ("/media/own/../scraped/a.webp", True),
        ("/media//scraped/a.webp", True),
        ("/media/products/a.webp", False),
        (None, False),
    ],
)
def test_copied_photos_are_recognised_however_the_address_is_written(url: str | None, copied: bool) -> None:
    assert is_copied_media(url) is copied
