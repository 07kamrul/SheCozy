"""Finds whole words in English and Bangla text."""

from __future__ import annotations

import re
import unicodedata
from functools import lru_cache

LETTER = r"[\w\u0980-\u09FF]"  # \w alone misses the Bangla vowel signs
ENGLISH_ENDINGS = r"(?:e?s)?"
# Bangla adds the article and the case to the word: শাড়ি, শাড়িটা, শাড়ির, শাড়িগুলোর ...
BANGLA_ENDINGS = "(?:(?:টি|টা|গুলো|গুলি)?(?:র|এর|ের|য়ের|তে|কে)?[ওই]?)"
INVISIBLE_JOINERS = dict.fromkeys(map(ord, "\u200c\u200d"))


def normalise(text: str) -> str:
    """Lower case, one spelling per Bangla letter, and no difference between `co-ord` and `co ord`."""
    plain = unicodedata.normalize("NFC", text).translate(INVISIBLE_JOINERS).lower()
    return " ".join(plain.replace("-", " ").split())


@lru_cache(maxsize=512)
def _pattern(word: str) -> re.Pattern[str]:
    word = normalise(word)
    endings = ENGLISH_ENDINGS if word.isascii() else unicodedata.normalize("NFC", BANGLA_ENDINGS)
    return re.compile(rf"(?<!{LETTER}){re.escape(word)}{endings}(?!{LETTER})")


def contains_word(normalised_text: str, word: str) -> bool:
    """True when the word, or its plural or Bangla form, is in a text that went through `normalise`."""
    return _pattern(word).search(normalised_text) is not None


def contains_any(normalised_text: str, *words: str) -> bool:
    return any(contains_word(normalised_text, word) for word in words)
