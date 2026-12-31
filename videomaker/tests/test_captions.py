"""Captions: the right font for each script, wrapped by measured width, and always inside their card."""

from __future__ import annotations

from pathlib import Path

import pytest
from PIL import Image, ImageFont

from app.services.caption_renderer import (
    layout_end_card,
    layout_scene,
    render_end_card_overlay,
    render_scene_overlay,
    wrap_text,
)
from app.services.fonts import TextStyle, font_file, script_runs
from app.services.reel_composer import RESOLUTION_MAP
from model.instruction_parser import list_garment_cases, parse_instruction

SIZES = sorted(set(RESOLUTION_MAP.values()))
LONG_BANGLA = "এই পোশাকটি নরম সুতি কাপড়ে তৈরি এবং সারাদিন পরার জন্য খুবই আরামদায়ক, " * 6
LONG_ENGLISH = "This dress is made of soft cotton and stays comfortable from morning until night, " * 6

needs_fonts = pytest.mark.skipif(
    font_file("bengali") is None or font_file("latin") is None, reason="the caption fonts are not installed"
)


def inside(inner: tuple[int, ...], outer: tuple[int, ...]) -> bool:
    return inner[0] >= outer[0] and inner[1] >= outer[1] and inner[2] <= outer[2] and inner[3] <= outer[3]


def test_text_is_split_by_script() -> None:
    assert script_runs("নতুন Dress ৳500!") == [
        ("bengali", "নতুন "),
        ("latin", "Dress "),
        ("bengali", "৳"),
        ("latin", "500!"),
    ]


def test_bangla_signs_stay_with_their_letters() -> None:
    assert script_runs("র‍্যাম্প শেষ।") == [("bengali", "র‍্যাম্প শেষ।")]


def test_signs_that_no_caption_font_has_are_left_out() -> None:
    assert script_runs("নতুন 🌸 Dress ❤️") == [("bengali", "নতুন "), ("latin", "Dress ")]


@needs_fonts
@pytest.mark.parametrize(("script", "letters"), [("bengali", "কখগঘৎড়৳০৯।"), ("latin", "AZaz09!?…·")])
def test_the_chosen_font_really_has_the_letters(script: str, letters: str) -> None:
    found = font_file(script)
    assert found is not None
    font = ImageFont.truetype(str(found.path), size=40, index=found.index)
    missing = bytes(font.getmask("\U0010fffd"))

    for letter in letters:
        assert bytes(font.getmask(letter)) != missing, f"{found.path.name} has no {letter}"


def test_lines_are_wrapped_by_their_real_width() -> None:
    style = TextStyle(24)

    lines = wrap_text("iiii " * 12 + "WWWW " * 12, style, max_width=300, max_lines=99)

    assert all(style.width(line) <= 300 for line in lines)
    assert " ".join(lines).split() == ["iiii"] * 12 + ["WWWW"] * 12
    assert len(lines[0]) > len(lines[-2])  # narrow letters: more of them fit on a line


def test_a_word_wider_than_the_card_is_broken_between_letters() -> None:
    style = TextStyle(24)
    word = "ক্ষি" * 30

    lines = wrap_text(word, style, max_width=200, max_lines=99)

    assert len(lines) > 1
    assert "".join(lines) == word
    assert all(line.startswith("ক্ষি") and style.width(line) <= 200 for line in lines)


def test_text_that_is_cut_ends_with_dots() -> None:
    style = TextStyle(24)

    lines = wrap_text(LONG_ENGLISH, style, max_width=400, max_lines=3)

    assert len(lines) == 3
    assert lines[-1].endswith("…")
    assert style.width(lines[-1]) <= 400


@pytest.mark.parametrize("size", SIZES)
@pytest.mark.parametrize("voice", ["bn_female", "en_female"])
@pytest.mark.parametrize("case_id", [case.id for case in list_garment_cases()])
def test_every_built_in_caption_fits_and_is_shown_completely(
    case_id: str, voice: str, size: tuple[int, int]
) -> None:
    plan = parse_instruction("video", garment_case_override=case_id, voice_override=voice)
    for scene in plan.scenes:
        layout = layout_scene(
            *size, focus_label=scene.focus_label, badge=scene.badge, title=scene.title, subtitle=scene.script
        )

        shown = " ".join(line.text for line in layout.lines)
        assert shown == f"{scene.focus_label} {scene.badge} {scene.title} {scene.script}"
        check_layout(layout, size)


@pytest.mark.parametrize("size", SIZES)
@pytest.mark.parametrize("text", [LONG_BANGLA, LONG_ENGLISH, "ক্ষি" * 200, "W" * 300, ""])
def test_any_text_stays_inside_its_card(text: str, size: tuple[int, int]) -> None:
    check_layout(layout_scene(*size, focus_label=text, badge=text, title=text, subtitle=text), size)
    check_layout(layout_end_card(*size, cta_text=text, brand_label=text), size)


def check_layout(layout, size: tuple[int, int]) -> None:
    boxes = [panel.box for panel in layout.panels]
    assert all(inside(box, (0, 0, *size)) for box in boxes)
    assert all(inside(line.box, line.panel.box) for line in layout.lines)
    if len(boxes) > 1:
        assert boxes[0][3] < boxes[1][1]  # the label at the top does not touch the card
    rows = [line.box for line in layout.lines if line.panel is layout.panels[-1]]
    assert all(above[3] <= below[1] for above, below in zip(rows, rows[1:], strict=False))


@pytest.mark.parametrize("size", SIZES)
def test_no_letter_is_painted_outside_the_cards(size: tuple[int, int], tmp_path: Path) -> None:
    plan = parse_instruction("video", garment_case_override="two_piece_coord", voice_override="en_female")
    scene = max(plan.scenes, key=lambda item: len(item.script))
    overlay = render_scene_overlay(
        *size,
        focus_label=scene.focus_label,
        badge=scene.badge,
        title=scene.title,
        subtitle=f"{scene.script} {scene.script}",
        output_path=tmp_path / "overlay.png",
    )
    end_card = render_end_card_overlay(*size, cta_text=plan.end_card_text, output_path=tmp_path / "end.png")

    with Image.open(overlay) as image:
        alpha = image.getchannel("A")
    margin = min(size) // 100
    letters = alpha.point(lambda value: 255 if value >= 245 else 0).getbbox()
    cards = alpha.point(lambda value: 255 if 150 <= value <= 235 else 0).getbbox()
    assert letters and cards
    assert letters[2] < cards[2] - margin and letters[3] < cards[3] - margin
    with Image.open(end_card) as image:
        assert image.size == size
