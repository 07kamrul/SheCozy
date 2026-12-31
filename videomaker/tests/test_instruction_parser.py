"""Unit tests for the DressReel instruction parser and 11-case garment router."""

from __future__ import annotations

import pytest

from model.instruction_parser import (
    UnclearInstructionError,
    list_garment_cases,
    parse_instruction,
)
from tests.helpers import client_for, settings_for


def test_list_garment_cases_contains_all_eleven_categories() -> None:
    cases = list_garment_cases()
    ids = {c.id for c in cases}
    assert ids == {
        "inner_bra",
        "inner_panty_brief",
        "inner_lingerie_set",
        "inner_shapewear",
        "inner_camisole_slip",
        "two_piece_coord",
        "full_dress",
        "upper_top",
        "lower_bottom",
        "nightwear_set",
        "saree_ethnic",
    }


@pytest.mark.parametrize(
    ("prompt", "expected_case", "expected_mode"),
    [
        ("soft everyday wireless comfort bra brief in bangla", "inner_bra", "boutique_mannequin"),
        ("seamless cotton hipster panty brief", "inner_panty_brief", "boutique_mannequin"),
        ("matching lingerie innerwear set for girls", "inner_lingerie_set", "boutique_mannequin"),
        ("seamless shapewear tummy tucker bodysuit", "inner_shapewear", "boutique_mannequin"),
        ("soft satin camisole inner slip", "inner_camisole_slip", "boutique_mannequin"),
        (
            "make a video where a girl wear this two piece shirt and trouser set",
            "two_piece_coord",
            "studio_model",
        ),
        ("girl wearing this floral maxi gown dress, brief every part", "full_dress", "studio_model"),
        ("show a model wearing this embroidered kurti top", "upper_top", "studio_model"),
        ("model wearing wide leg palazzo trouser pant", "lower_bottom", "studio_model"),
        ("cozy satin nightwear pajama set brief in bangla", "nightwear_set", "studio_model"),
        ("traditional festive jamdani saree ethnic look", "saree_ethnic", "studio_model"),
    ],
)
def test_auto_detects_all_eleven_garment_cases(
    prompt: str,
    expected_case: str,
    expected_mode: str,
) -> None:
    plan = parse_instruction(prompt)
    assert plan.garment_case == expected_case
    assert plan.presentation_mode == expected_mode
    assert plan.require_model_wear is True
    assert len(plan.scenes) == 4


@pytest.mark.parametrize(
    ("prompt", "expected_case"),
    [
        ("a vibrant top", "upper_top"),
        ("a zebra print gown for the winner of the dinner party", "full_dress"),
        ("library look: palazzo with bracelet", "lower_bottom"),
        ("two kurtis and three tops", "upper_top"),
        ("this T-Shirt", "upper_top"),
        ("two-piece co-ord", "two_piece_coord"),
        ("show this gown from top to bottom", "full_dress"),
    ],
)
def test_english_garment_words_match_whole_words(prompt: str, expected_case: str) -> None:
    assert parse_instruction(prompt).garment_case == expected_case


@pytest.mark.parametrize(
    ("prompt", "expected_case"),
    [
        ("এই ব্রা-টি দেখান", "inner_bra"),
        ("ব্রাটির ভিডিও বানান", "inner_bra"),
        ("ব্রায়ের কাপ দেখান", "inner_bra"),
        ("নতুন প্যান্টিগুলো", "inner_panty_brief"),
        ("মেয়েদের অন্তর্বাস", "inner_lingerie_set"),
        ("ইনারওয়্যার কালেকশন", "inner_lingerie_set"),
        ("শাড়িটা দেখান", "saree_ethnic"),
        ("লাল কুর্তির ভিডিও", "upper_top"),
        ("প্যান্টের ভিডিও", "lower_bottom"),
        ("ডিজাইনার গাউন", "full_dress"),
        ("ব্রাউন কুর্তি", "upper_top"),
        ("সাদা শার্ট", "upper_top"),
        ("শার্ট ও প্যান্ট", "two_piece_coord"),
    ],
)
def test_bangla_garment_words_match_with_their_endings(prompt: str, expected_case: str) -> None:
    assert parse_instruction(prompt).garment_case == expected_case


def test_both_ways_to_type_a_bangla_letter_are_understood() -> None:
    one_sign, two_signs = "শা\u09dcি", "শা\u09a1\u09bcি"

    assert parse_instruction(one_sign).garment_case == "saree_ethnic"
    assert parse_instruction(two_signs).garment_case == "saree_ethnic"


@pytest.mark.parametrize(
    "prompt",
    [
        "make a video of this satin bra",
        "a long embroidered festive gown style lace panty",
        "bridal lehenga colour lingerie with jamdani work and dupatta",
        "সাটিন নাইটওয়্যার কাপড়ের ব্রা",
        "bra top with palazzo trouser",
        'kurti style script: "This bra is soft."',
    ],
)
def test_any_underwear_word_decides(prompt: str) -> None:
    assert parse_instruction(prompt).presentation_mode == "boutique_mannequin"


@pytest.mark.parametrize(
    "prompt",
    [
        "",
        "use this image make a video where a girl wear this dress and every part should be brief.",
        "make a satin cozy video of this set",
        "show it from top to bottom",
        "একটি সুন্দর ভিডিও বানান",
    ],
)
def test_an_unnamed_garment_is_asked_for_and_not_guessed(prompt: str) -> None:
    with pytest.raises(UnclearInstructionError, match="choose"):
        parse_instruction(prompt)


def test_the_page_gets_a_clear_answer_for_an_unnamed_garment(tmp_path, all_dress_fixtures) -> None:
    picture = all_dress_fixtures["inner_bra"].read_bytes()

    response = client_for(settings_for(tmp_path)).post(
        "/api/v1/reels/generate", files={"garment_image": ("a.png", picture, "image/png")}
    )

    assert response.status_code == 400
    assert "choose" in response.json()["detail"]


def test_a_garment_chosen_from_the_list_wins_over_the_text() -> None:
    assert parse_instruction("cotton kurti", garment_case_override="full_dress").garment_case == "full_dress"
    assert parse_instruction("satin bra", garment_case_override="inner_shapewear").garment_case == (
        "inner_shapewear"
    )


@pytest.mark.parametrize("text", ["satin bra", "এই ব্রা এর ভিডিও", 'a video. script: "Our softest bralette."'])
def test_a_text_about_underwear_is_never_treated_as_clothes(text: str) -> None:
    """Clothes may go to an outside provider and on a person, so a left-over choice must not decide."""
    with pytest.raises(UnclearInstructionError, match="underwear"):
        parse_instruction(text, garment_case_override="full_dress")


def test_language_voice_and_custom_script_parsing() -> None:
    plan = parse_instruction(
        'girl wear this kurti in English fast upbeat script: "Look at this collar. Soft cotton feel."',
        aspect_ratio="1:1",
        quality="720p",
    )
    assert plan.language == "en"
    assert plan.voice == "en_female"
    assert plan.voice_name == "en-US-JennyNeural"
    assert plan.speed == "fast"
    assert plan.aspect_ratio == "1:1"
    assert plan.scenes[0].script == "Look at this collar"
    assert plan.scenes[1].script == "Soft cotton feel"
    assert plan.end_card_text == "Inbox to Order Now"


def test_clean_minimal_no_voice_and_explicit_override() -> None:
    plan = parse_instruction(
        "clean minimal no voice slow cinematic",
        garment_case_override="nightwear_set",
    )
    assert plan.garment_case == "nightwear_set"
    assert plan.show_captions is False
    assert plan.voice == "none"
    assert plan.voice_name is None
    assert plan.speed == "slow"


@pytest.mark.parametrize(
    ("text", "choice", "voice", "language"),
    [
        ("kurti, English style collar", "bn_female", "bn_female", "bn"),
        ("kurti in Bangla", "en_female", "en_female", "en"),
        ("kurti, no voice", "bn_female", "bn_female", "bn"),
        ("kurti in English", "none", "none", "en"),
        ("kurti in English", "auto", "en_female", "en"),
        ("English collar kurti, speak বাংলা please", "auto", "bn_female", "bn"),
        ("kurti", "auto", "bn_female", "bn"),
    ],
)
def test_a_chosen_voice_wins_over_the_text(text: str, choice: str, voice: str, language: str) -> None:
    plan = parse_instruction(text, voice_override=choice)

    assert (plan.voice, plan.language) == (voice, language)


@pytest.mark.parametrize(
    ("script", "expected"),
    [
        ("\"It's the girl's favourite. Don't miss it!\"", ["It's the girl's favourite", "Don't miss it!"]),
        ("'It's the girls' favourite. Don't miss it!'", ["It's the girls' favourite", "Don't miss it!"]),
        ("“It’s soft. New colour?”", ["It’s soft", "New colour?"]),
        ("‘It’s soft. New colour?’", ["It’s soft", "New colour?"]),
        ("Look at this. So soft", ["Look at this", "So soft"]),
        ('"Only 1,250.50 taka. Sale until 10.30!"', ["Only 1,250.50 taka", "Sale until 10.30!"]),
        ('"Only Tk. 500 today. Order now."', ["Only Tk. 500 today", "Order now"]),
        ('"নরম কাপড়।দারুণ ফিটিং।"', ["নরম কাপড়", "দারুণ ফিটিং"]),
        ('"one | two\nthree"', ["one", "two", "three"]),
    ],
)
def test_a_script_is_split_into_sentences_and_never_cut(script: str, expected: list[str]) -> None:
    plan = parse_instruction(f"kurti script: {script}")

    assert [scene.script for scene in plan.scenes][: len(expected)] == expected


def test_a_script_with_many_sentences_is_used_completely() -> None:
    plan = parse_instruction('kurti script: "One. Two. Three. Four. Five! Six."')

    assert [scene.script for scene in plan.scenes] == ["One", "Two", "Three", "Four. Five! Six"]


def test_words_in_the_script_do_not_change_the_settings() -> None:
    plan = parse_instruction('kurti script: "Slow mornings, no voice needed, in English style."')

    assert (plan.speed, plan.voice, plan.language) == ("normal", "bn_female", "bn")


def test_a_script_that_is_far_too_long_for_a_short_video_is_refused() -> None:
    with pytest.raises(UnclearInstructionError, match="too long"):
        parse_instruction(f'kurti script: "{"very soft " * 100}"')


def test_the_plan_has_no_settings_without_effect() -> None:
    fields = set(type(parse_instruction("kurti")).model_fields)

    assert fields.isdisjoint({"music", "mood", "transition", "preferred_avatars"})
