"""Finds whole words in English and Bangla text, however they are typed."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable
from functools import lru_cache

# \w alone misses the Bangla vowel signs. Digits and ৳ are no letters: in "bra36" and "ব্রা৳৩৫০" the word ends.
LETTER = r"[^\W\d_]|[\u0980-\u09E3]"
SPACE = r"[\s_-]*"  # sports bra, sports-bra, sportsbra, sports_bra
# People also write Bangla in English letters: brar (ব্রার), brata (ব্রাটা), bragulo (ব্রাগুলো) ...
ENGLISH_ENDINGS = r"(?:e?s)?(?:ta|ti|gul[aio])?(?:e?r)?"
# Bangla adds the article and the case to the word: শাড়ি, শাড়িটা, শাড়ির, শাড়িগুলোর, শাড়িসহ ...
BANGLA_ENDINGS = "(?:টি|টা|গুলো|গুলি|গুলা)?(?:র|এর|ের|য়ের|তে|ে|কে|সহ)?[ওই]?"

ACCENTS_AND_JOINERS = re.compile("[\u0300-\u036f\u00ad\u200c\u200d\u2060\ufeff'‘’ʼ`]")
DASHES = re.compile("[\u2010-\u2015\u2212]")
# Letters that sound the same are often mixed up: বিকিনী, আণ্ডারওয়্যার.
SAME_SOUND = str.maketrans("\u09c0\u09c2\u09a3", "\u09bf\u09c1\u09a8")


def _one_spelling(text: str) -> str:
    """Lower case, without accents and apostrophes, and one form for bold letters, dashes and equal sounds."""
    plain = ACCENTS_AND_JOINERS.sub("", unicodedata.normalize("NFKD", text))
    return DASHES.sub("-", unicodedata.normalize("NFC", plain)).translate(SAME_SOUND).lower()


def normalise(text: str) -> str:
    """One spelling, and no difference between `co-ord`, `co_ord` and `co ord`."""
    return re.sub(r"[\s_-]+", " ", _one_spelling(text)).strip()


@lru_cache(maxsize=2048)
def _pattern(word: str) -> re.Pattern[str]:
    """Matches the word with its endings, but not as a part of another word or number."""
    endings = ENGLISH_ENDINGS if word.isascii() else unicodedata.normalize("NFC", BANGLA_ENDINGS)
    no_digit_before = r"(?<!\d)" if word[0].isdigit() else ""
    body = SPACE.join(re.escape(part) for part in word.split())
    return re.compile(rf"(?<!{LETTER}){no_digit_before}{body}{endings}(?!{LETTER})")


def contains_word(normalised_text: str, word: str) -> bool:
    """True when the word, or its plural or Bangla form, is in a text that went through `normalise`."""
    return _pattern(normalise(word)).search(normalised_text) is not None


def contains_any(normalised_text: str, *words: str) -> bool:
    return any(contains_word(normalised_text, word) for word in words)


def find_words(text: str, words: Iterable[str], harmless_phrases: Iterable[str]) -> set[str]:
    """The words that are in the text. A word does not count where it is only a part of a harmless phrase.

    A space in a phrase may be missing in the text, a "-" may not.
    """
    plain = _one_spelling(text)
    phrases = [_pattern(_one_spelling(phrase)) for phrase in harmless_phrases]
    harmless = [match.span() for phrase in phrases for match in phrase.finditer(plain)]

    def counts(match: re.Match[str]) -> bool:
        return not any(start <= match.start() and match.end() <= end for start, end in harmless)

    return {word for word in words if any(map(counts, _pattern(normalise(word)).finditer(plain)))}
