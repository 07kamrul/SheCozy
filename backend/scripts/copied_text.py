"""Measures how much of a text still matches a copied original, for texts that staff have partly changed."""

import html
import re
from collections.abc import Iterable
from difflib import SequenceMatcher

MIN_RUN_WORDS = 4  # shorter runs ("in the", "cash on delivery") turn up in any two texts
MOSTLY_COPIED = 0.5  # short answers share phrases like "add to cart or buy now" without being copied
# Split at spaces and punctuation: \w would also split Bangla words at their vowel signs.
WORD = re.compile(r"[^\s.,;:!?।()\[\]\"'“”‘’/–—-]+")


def _words(text: str | None) -> list[str]:
    visible = html.unescape(re.sub(r"<[^>]+>", " ", text or ""))
    return WORD.findall(visible.lower())


def copied_share(text: str | None, originals: Iterable[str | None]) -> float:
    """The largest part of `text`, from 0 to 1, that stands word for word in one of the originals."""
    words = _words(text)
    if not words:
        return 0.0
    shares = [0.0]
    for original in originals:
        source = _words(original)
        if words == source:
            return 1.0
        blocks = SequenceMatcher(None, words, source, autojunk=False).get_matching_blocks()
        shares.append(sum(b.size for b in blocks if b.size >= MIN_RUN_WORDS) / len(words))
    return max(shares)


def is_mostly_copied(text: str | None, originals: Iterable[str | None]) -> bool:
    return copied_share(text, originals) >= MOSTLY_COPIED
