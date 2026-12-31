"""Caption fonts: a Bangla font for Bangla letters and a Latin font for everything else."""

from __future__ import annotations

import logging
import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Literal, cast

from PIL import ImageDraw, ImageFont, features

logger = logging.getLogger("videomaker.fonts")

Script = Literal["bengali", "latin"]
Colour = tuple[int, int, int, int]
Font = ImageFont.FreeTypeFont


@dataclass(frozen=True)
class FontFile:
    path: Path
    index: int = 0


# First Windows, then the Docker image (package fonts-noto-core). Nirmala is a collection: 0 is Regular.
FONT_FILES: dict[Script, tuple[FontFile, ...]] = {
    "bengali": (
        FontFile(Path("C:/Windows/Fonts/Nirmala.ttc")),
        FontFile(Path("C:/Windows/Fonts/Nirmala.ttf")),
        FontFile(Path("/usr/share/fonts/truetype/noto/NotoSansBengali-Regular.ttf")),
    ),
    "latin": (
        FontFile(Path("C:/Windows/Fonts/segoeui.ttf")),
        FontFile(Path("/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf")),
        FontFile(Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")),
    ),
}

# Bangla letters, the two sentence signs shared with Hindi, and the invisible joiners between letters.
BENGALI_RUN = re.compile(r"[\u0980-\u09FF\u0964\u0965\u200C\u200D][\u0980-\u09FF\u0964\u0965\u200C\u200D\s]*")
VIRAMA = "\u09cd"
JOINERS = "\u200c\u200d"
MISSING_FONT = "This server has no Bangla font, so Bangla captions show empty boxes."
NO_SHAPING = "This server cannot join Bangla letters (FriBiDi is missing), so Bangla captions look wrong."


@lru_cache(maxsize=2)
def font_file(script: Script) -> FontFile | None:
    return next((font for font in FONT_FILES[script] if font.path.is_file()), None)


def caption_problem() -> str | None:
    """Why Bangla captions do not look right on this server; None when they do."""
    if font_file("bengali") is None:
        return MISSING_FONT
    return None if features.check("raqm") and features.check("fribidi") else NO_SHAPING


@lru_cache(maxsize=64)
def _load(script: Script, size: int) -> Font:
    found = font_file(script)
    if found is None:
        logger.warning("No %s caption font was found; captions will miss letters", script)
        return cast(Font, ImageFont.load_default(size))  # with a size it is never a bitmap font
    return ImageFont.truetype(str(found.path), size=size, index=found.index)


def _has_a_font(letter: str) -> bool:
    """False for emoji and their invisible helpers, which no caption font can draw."""
    is_symbol = letter > "\uffff" or "\u2600" <= letter <= "\u27bf"
    return not is_symbol and not "\ufe00" <= letter <= "\ufe0f"


def clean_text(text: str) -> str:
    return " ".join("".join(filter(_has_a_font, text)).split())


def script_runs(text: str) -> list[tuple[Script, str]]:
    """Split text into pieces that can each be drawn with one font."""
    text = "".join(filter(_has_a_font, text))
    text = re.sub(r"\s+", " ", text)
    runs: list[tuple[Script, str]] = []
    end = 0
    for match in BENGALI_RUN.finditer(text):
        if match.start() > end:
            runs.append(("latin", text[end : match.start()]))
        runs.append(("bengali", match.group()))
        end = match.end()
    if end < len(text):
        runs.append(("latin", text[end:]))
    return runs


def letter_groups(word: str) -> list[str]:
    """Split a word where it may be broken: a Bangla letter keeps its signs and joined letters."""
    groups: list[str] = []
    for letter in word:
        is_sign = unicodedata.category(letter).startswith("M") or letter in JOINERS
        joins_previous = bool(groups) and (is_sign or groups[-1][-1] == VIRAMA or groups[-1][-1] in JOINERS)
        if joins_previous:
            groups[-1] += letter
        else:
            groups.append(letter)
    return groups


@dataclass(frozen=True)
class TextStyle:
    """One text size, drawn with as many fonts as the text needs."""

    size: int

    def width(self, text: str) -> float:
        return sum(_load(script, self.size).getlength(run) for script, run in script_runs(text))

    @property
    def _ascent(self) -> int:
        return max(_load(script, self.size).getmetrics()[0] for script in FONT_FILES)

    @property
    def line_height(self) -> int:
        return self._ascent + max(_load(script, self.size).getmetrics()[1] for script in FONT_FILES)

    def draw(self, canvas: ImageDraw.ImageDraw, x: float, y: float, text: str, fill: Colour) -> None:
        """Draw with the top left corner of the line at x, y. All fonts share one base line."""
        for script, run in script_runs(text):
            font = _load(script, self.size)
            canvas.text((x, y + self._ascent), run, font=font, fill=fill, anchor="ls")
            x += font.getlength(run)
