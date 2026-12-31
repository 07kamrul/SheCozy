"""The words for underwear that staff really type, and ordinary words that must not be mistaken for them."""

from __future__ import annotations

import pytest

from model.instruction_parser import UnclearInstructionError, parse_instruction

ENGLISH = """
bra, bras, Bra's, bralette, bralettes, bralet, brassiere, brassier, brasier, brazier, sports bra, sportsbra,
sport-bra, push-up, pushup, pushupbra, tube bra, tube top, bustier top, bustiers, bandeau, nipple cover,
panty, panties, pantys, pantie, panti, pantee, penty, penties, penti, briefs, seamless brief, ladies brief,
everyday brief for women,
women's brief, women’s brief, mens brief, underwear, under wear, under-wear, underwears, underware,
underpants, undershorts, undies, knickers, knicker, nickers, thong, thongs,
g-string, g string, gstring, G‑String,
bikini, boyshort, boy shorts, boxer, boxers, boxer shorts, hipster, bloomers, jockstrap,
lingerie, lingeries, lingeri, lingery, lingarie, innerwear, inner wear, inner garments, undergarments,
under garment, under-garments, bra-panty set, bra & panty, negligee, babydoll, baby doll, teddy, teddies,
garter belt, suspender belt, stockings, pantyhose, honeymoon nighty, butterfly see through nighty, cupless,
intimate outfit, swimsuit, swimwear, monokini,
shapewear, shape wear, shape-wear, body shaper, bodyshaper, tummy tucker, tummytucker, tummy control, corset,
corsets, girdle, bodysuit, body suit, waist trainer, slimming belt,
camisole, camisoles, camisol, cami, chemise, slip, slips, undershirt, underskirt, petticoat, peticoat
"""
BANGLA_IN_ENGLISH_LETTERS = """
bresiar, bresier, brasiar, jangia, jangiya, jhangia, semij, shemij, ontorbas, petikot, sando genji,
ei brar video, ei bra ta dekhao, brata sundor, bragulo, pantir dam, pantyr video, pentigulo, jangiar kapor,
undergarments er video, inar set, andar wear
"""
BANGLA = """
ব্রা, ব্রাটা, ব্রার, ব্রা-প্যান্টি, ব্রাপ্যান্টি, প্যান্টিসহ, ব্রা৩৪, ব্রা৳৩৫০, ব্রালেট, বুব টেপ,
ব্রেসিয়ার, ব্রেসিয়ারের, ব্রেসীয়ার, ব্রাসিয়ার, ব্রেশিয়ার,
বক্ষবন্ধনী, কাঁচুলি, বডিস, পুশ-আপ, পুশআপ, প্যান্টি, প্যান্টী, প্যান্টিস, পেন্টি আর টপ, পেন্টির, পেন্টিগুলা, পেনটি,
জাঙ্গিয়া, জাঙ্গিয়াটা, জাঙিয়া, জাংগিয়া, জাইঙ্গা, বক্সার, থং, জি-স্ট্রিং, বিকিনি, বিকিনী, হিপস্টার, নিকার, লেডিস ব্রিফ,
অন্তর্বাস, অন্তর্বাসের, আন্ডারওয়্যার, আন্ডারওয়ার, আন্ডার ওয়্যার, আন্ডারগার্মেন্ট, আন্ডারগার্মেন্টস, আন্ডার গার্মেন্টস,
আণ্ডারওয়্যার, ইনার, ইনারওয়্যার, ইনারওয়্যারে, স্টকিংসসহ, সুইমিং কস্টিউম,
ইনারওয়ার, ইনার ওয়্যার, লঞ্জারি, লনজারি, লিঞ্জারি, লিঙ্গেরি, ল্যাঞ্জেরি, টেডি, বেবি ডল, বেবিডল,
হানিমুন নাইটি, শেপওয়্যার, শেপওয়ার, শেপ ওয়্যার, শেইপওয়্যার, শেপার, বডি শেপার, টামি টাকার, টামি কন্ট্রোল, কর্সেট, বডিস্যুট,
ক্যামিসোল, ক্যামিসল, সেমিজ, শেমিজ, স্লিপ, পেটিকোট, সায়া, স্যান্ডো গেঞ্জি, টেপ জামা
"""


def words(text: str) -> list[str]:
    return [word.strip() for word in text.split(",") if word.strip()]


UNDERWEAR = [*words(ENGLISH), *words(BANGLA_IN_ENGLISH_LETTERS), *words(BANGLA)]
FROM_A_POST = ["𝗕𝗿𝗮 collection", "𝐏𝐚𝐧𝐭𝐲", "#ladies_undergarments", "Panty৳150", "bra36", "3pcs/panty"]


@pytest.mark.parametrize("text", [*UNDERWEAR, *FROM_A_POST])
def test_underwear_is_recognised_and_only_displayed(text: str) -> None:
    assert parse_instruction(text).presentation_mode == "boutique_mannequin"


@pytest.mark.parametrize("text", [*UNDERWEAR, *FROM_A_POST])
def test_underwear_in_the_text_is_never_accepted_as_clothes(text: str) -> None:
    """The type may be left over from the last video, and photos of clothes may be sent away."""
    with pytest.raises(UnclearInstructionError, match="underwear"):
        parse_instruction(f"make a video of this {text}, every part", garment_case_override="full_dress")


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("top", "upper_top"),
        ("crop top and tank top", "upper_top"),
        ("kurti, brief description", "upper_top"),
        ("brief description of this kurti, every part should be brief", "upper_top"),
        ("cotton kurti for women, brief every part", "upper_top"),
        ("slip-on palazzo", "lower_bottom"),
        ("Slip‑On trousers", "lower_bottom"),
        ("this gown is easy to slip on", "full_dress"),
        ("slip into this maxi", "full_dress"),
        ("non-slip leggings", "lower_bottom"),
        ("leggings and tights", "lower_bottom"),
        ("pajama with a teddy bear print", "nightwear_set"),
        ("gown with a soft inner lining", "full_dress"),
        ("top with a padded shoulder", "upper_top"),
        ("brown top with a zebra print, umbrella sleeves and bracelet", "upper_top"),
        ("boxy shirt", "upper_top"),
        ("skirt with box pleats and a drawstring", "lower_bottom"),
        ("designer gown for the dinner party of the winner", "full_dress"),
        ("ব্রাউন টপ", "upper_top"),
        ("ব্র্যান্ডের কুর্তি", "upper_top"),
        ("ব্রান্ডের শার্ট", "upper_top"),
        ("ব্রাইডাল লেহেঙ্গা", "saree_ethnic"),
        ("ব্রাইট রঙের গাউন", "full_dress"),
        ("ব্রাশ প্রিন্টের কামিজ", "upper_top"),
        ("নতুন প্যান্টটি", "lower_bottom"),
        ("টেডি বিয়ার প্রিন্টের পাজামা", "nightwear_set"),
        ("স্লিপ ওয়্যার কালেকশন: পাজামা", "nightwear_set"),
        ("this kurti is not see-through", "upper_top"),
        ("সুতির গাউনে সুন্দর কাজ", "full_dress"),
        ("ডিজাইনার শাড়ী", "saree_ethnic"),
        ("স্লিপ-অন পালাজ্জো", "lower_bottom"),
        ("থ্রিপিস", "saree_ethnic"),
        ("ei kurtir video banao", "upper_top"),
        ("tshirt ta dekhao", "upper_top"),
    ],
)
def test_ordinary_clothes_are_not_mistaken_for_underwear(text: str, expected: str) -> None:
    assert parse_instruction(text).garment_case == expected
    assert parse_instruction(text, garment_case_override="full_dress").garment_case == "full_dress"


@pytest.mark.parametrize("text", ["tights", "টাইটস", "slippers", "a brief video", "ব্রাউন", "12 piece combo"])
def test_words_that_name_no_garment_we_know_are_asked_about(text: str) -> None:
    with pytest.raises(UnclearInstructionError, match="choose the type"):
        parse_instruction(text)


@pytest.mark.parametrize(
    "text",
    [
        "a satin slip on a hanger",
        "lace slip on white background",
        "bra with inner lining",
        "cotton brief detail video",
        "a brief description of our cotton brief",
        "ladies inner side view",
        "show this tube top to bottom",
    ],
)
def test_a_harmless_phrase_never_hides_real_underwear(text: str) -> None:
    assert parse_instruction(text).presentation_mode == "boutique_mannequin"


def test_the_refusal_names_the_word_so_that_staff_can_change_it() -> None:
    with pytest.raises(UnclearInstructionError, match="teddy"):
        parse_instruction("pajama with a teddy", garment_case_override="nightwear_set")
