"""Draws the captions of a scene and the closing card as transparent pictures.

The layout is worked out first from measured text, so the cards always fit their text and the picture.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw

from app.services.fonts import Colour, TextStyle, clean_text, letter_groups

PixelBox = tuple[int, int, int, int]

WHITE: Colour = (255, 255, 255, 255)
PALE: Colour = (226, 232, 240, 250)
LILAC: Colour = (196, 181, 253, 255)
DARK_CARD: Colour = (15, 17, 26, 200)
ACCENT: Colour = (139, 92, 246, 230)
END_CARD: Colour = (24, 24, 38, 235)
END_SHADE: Colour = (12, 13, 20, 145)
OUTLINE: Colour = (167, 139, 250, 220)

BASE_SIDE = 720  # all measures below are for a picture whose short side has 720 pixels
SUBTITLE_SIZES = (21, 19, 17)
MAX_TITLE_LINES = 2
MAX_SUBTITLE_LINES = 4


@dataclass(frozen=True)
class Panel:
    box: PixelBox
    radius: int
    fill: Colour
    outline: Colour | None = None


@dataclass(frozen=True)
class Line:
    text: str
    style: TextStyle
    x: int
    y: int
    fill: Colour
    panel: Panel
    tag: Colour | None = None  # colour of the small label behind the text

    @property
    def box(self) -> PixelBox:
        right = self.x + math.ceil(self.style.width(self.text))
        return self.x, self.y, right, self.y + self.style.line_height


@dataclass(frozen=True)
class Layout:
    panels: tuple[Panel, ...]
    lines: tuple[Line, ...]


@dataclass(frozen=True)
class _Row:
    """One line of text before its place is known. `gap` is the space above it."""

    text: str
    style: TextStyle
    fill: Colour
    gap: int
    tag: Colour | None = None


def _split_words(text: str, style: TextStyle, max_width: float) -> list[str]:
    """Words of the text; a word wider than a line is broken, marked by a missing space before the rest."""
    pieces: list[str] = []
    for word in text.split():
        if style.width(word) <= max_width:
            pieces.append(f" {word}")
            continue
        part = " "
        for group in letter_groups(word):
            if style.width(part.strip() + group) > max_width and part.strip():
                pieces.append(part)
                part = ""
            part += group
        pieces.append(part)
    return pieces


def _with_dots(line: str, style: TextStyle, max_width: float) -> str:
    groups = letter_groups(line)
    while groups and style.width("".join(groups).rstrip() + "…") > max_width:
        groups.pop()
    return "".join(groups).rstrip() + "…"


def wrap_text(text: str, style: TextStyle, *, max_width: float, max_lines: int) -> list[str]:
    """Break text into lines by its measured width. Text that does not fit ends with dots."""
    lines: list[str] = []
    for piece in _split_words(clean_text(text), style, max_width):
        if lines and style.width((lines[-1] + piece).strip()) <= max_width:
            lines[-1] += piece
        else:
            lines.append(piece.strip())
    if len(lines) <= max_lines:
        return lines
    return [*lines[: max_lines - 1], _with_dots(lines[max_lines - 1], style, max_width)]


def _fit_subtitle(text: str, scale: float, max_width: int) -> tuple[TextStyle, list[str]]:
    """The biggest text size that shows the whole text; the smallest one, with dots, when none does."""
    for size in SUBTITLE_SIZES:
        style = TextStyle(round(size * scale))
        lines = wrap_text(text, style, max_width=max_width, max_lines=MAX_SUBTITLE_LINES)
        if not lines or not lines[-1].endswith("…"):
            break
    return style, lines


def _stack(rows: list[_Row], panel: Panel, top: int, left: int | None) -> list[Line]:
    """Place rows below each other; centred in the panel when `left` is None."""
    lines: list[Line] = []
    y = top
    for row in rows:
        y += row.gap
        middle = (panel.box[0] + panel.box[2] - math.ceil(row.style.width(row.text))) // 2
        lines.append(Line(row.text, row.style, middle if left is None else left, y, row.fill, panel, row.tag))
        y += row.style.line_height
    return lines


def _height(rows: list[_Row]) -> int:
    return sum(row.gap + row.style.line_height for row in rows)


def layout_scene(
    width: int, height: int, *, focus_label: str, badge: str, title: str, subtitle: str
) -> Layout:
    """A small label at the top left and the caption card at the bottom left."""
    scale = min(width, height) / BASE_SIDE
    margin, inner = round(32 * scale), round(22 * scale)
    card_width = min(width - 2 * margin, round(900 * scale))
    text_width = card_width - 2 * inner

    label_style, badge_style, title_style = (TextStyle(round(size * scale)) for size in (20, 18, 30))
    subtitle_style, subtitle_lines = _fit_subtitle(subtitle, scale, text_width)
    rows = [
        _Row(text, badge_style, WHITE, round(4 * scale), ACCENT)
        for text in wrap_text(badge, badge_style, max_width=text_width - inner, max_lines=1)
    ]
    rows += [
        _Row(text, title_style, WHITE, round((2 if index else 8) * scale))
        for index, text in enumerate(
            wrap_text(title, title_style, max_width=text_width, max_lines=MAX_TITLE_LINES)
        )
    ]
    rows += [
        _Row(text, subtitle_style, PALE, round((0 if index else 4) * scale))
        for index, text in enumerate(subtitle_lines)
    ]

    padding = round(16 * scale)
    bottom = height - round(42 * scale)
    top = bottom - _height(rows) - 2 * padding
    card = Panel((margin, top, margin + card_width, bottom), round(24 * scale), DARK_CARD)
    card_lines = _stack(rows, card, top + padding, margin + inner)
    label = wrap_text(focus_label, label_style, max_width=width - 2 * margin - 2 * inner, max_lines=1)
    if not label:
        return Layout((card,), tuple(card_lines))

    label_top, label_padding = round(45 * scale), round(6 * scale)
    label_box = (
        margin,
        label_top,
        margin + math.ceil(label_style.width(label[0])) + 2 * inner,
        label_top + label_style.line_height + 2 * label_padding,
    )
    pill = Panel(label_box, round(18 * scale), DARK_CARD)
    label_lines = _stack([_Row(label[0], label_style, WHITE, label_padding)], pill, label_top, margin + inner)
    return Layout((pill, card), (*label_lines, *card_lines))


def layout_end_card(width: int, height: int, *, cta_text: str, brand_label: str = "SheCozy Studio") -> Layout:
    """The closing card in the middle of the picture."""
    scale = min(width, height) / BASE_SIDE
    card_width = min(round(width * 0.82), round(760 * scale))
    text_width = card_width - 2 * round(28 * scale)
    brand_style, cta_style = TextStyle(round(24 * scale)), TextStyle(round(34 * scale))
    rows = [
        _Row(text, brand_style, LILAC, 0)
        for text in wrap_text(brand_label, brand_style, max_width=text_width, max_lines=1)
    ]
    rows += [
        _Row(text, cta_style, WHITE, round((4 if index else 18) * scale))
        for index, text in enumerate(wrap_text(cta_text, cta_style, max_width=text_width, max_lines=3))
    ]
    padding = round(32 * scale)
    card_height = _height(rows) + 2 * padding
    left, top = (width - card_width) // 2, (height - card_height) // 2
    card = Panel((left, top, left + card_width, top + card_height), round(28 * scale), END_CARD, OUTLINE)
    return Layout((card,), tuple(_stack(rows, card, top + padding, None)))


def _draw(layout: Layout, size: tuple[int, int], background: Colour, output_path: Path) -> Path:
    overlay = Image.new("RGBA", size, background)
    canvas = ImageDraw.Draw(overlay)
    for panel in layout.panels:
        canvas.rounded_rectangle(panel.box, panel.radius, fill=panel.fill, outline=panel.outline, width=3)
    for line in layout.lines:
        if line.tag:
            left, top, right, bottom = line.box
            side = line.style.size // 2
            canvas.rounded_rectangle((left, top, right + 2 * side, bottom), side, fill=line.tag)
            line.style.draw(canvas, line.x + side, line.y, line.text, line.fill)
        else:
            line.style.draw(canvas, line.x, line.y, line.text, line.fill)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    overlay.save(output_path, format="PNG", compress_level=1)
    return output_path


def render_scene_overlay(
    width: int, height: int, *, focus_label: str, badge: str, title: str, subtitle: str, output_path: Path
) -> Path:
    """Write the captions of one scene as a transparent PNG."""
    layout = layout_scene(width, height, focus_label=focus_label, badge=badge, title=title, subtitle=subtitle)
    return _draw(layout, (width, height), (0, 0, 0, 0), output_path)


def render_end_card_overlay(width: int, height: int, *, cta_text: str, output_path: Path) -> Path:
    """Write the closing card as a transparent PNG."""
    layout = layout_end_card(width, height, cta_text=cta_text)
    return _draw(layout, (width, height), END_SHADE, output_path)
