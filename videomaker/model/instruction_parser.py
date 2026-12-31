"""Natural-language instruction parser and garment-case planner for DressReel."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any, Literal, Self

import yaml
from pydantic import BaseModel, Field, model_validator

from model.keyword_matching import contains_any, contains_word, find_words, normalise
from model.script_text import split_script, take_script

MODEL_DIR = Path(__file__).resolve().parent
GARMENT_CASES_PATH = MODEL_DIR / "garment_cases.yaml"
MAX_SCRIPT_LENGTH = 800  # about a minute of speech

GarmentCaseId = Literal[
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
]
PresentationMode = Literal["boutique_mannequin", "studio_model"]
AspectRatio = Literal["9:16", "1:1", "16:9"]
QualityPreset = Literal["720p", "1080p"]
VoiceOption = Literal["bn_female", "en_female", "none"]
Language = Literal["bn", "en"]
Speed = Literal["slow", "normal", "fast"]
MotionType = Literal["zoom_in", "slow_push", "pan_down", "pan_up"]

VOICE_NAMES: dict[VoiceOption, str | None] = {
    "bn_female": "bn-BD-NabanitaNeural",
    "en_female": "en-US-JennyNeural",
    "none": None,
}
SCENE_SECONDS: dict[Speed, float] = {"slow": 4.2, "normal": 3.4, "fast": 2.5}
END_CARD_TEXTS: dict[Language, str] = {"bn": "অর্ডার করতে ইনবক্স করুন", "en": "Inbox to Order Now"}
UNNAMED_GARMENT = (
    "Please choose the type of garment from the list, or name it in your text, for example kurti."
)
UNDERWEAR_AS_CLOTHES = (
    "Your text is about underwear (“{word}”), but another garment type is chosen in the list. "
    "Please change the type or the text."
)


class UnclearInstructionError(ValueError):
    """The text cannot be turned into a video. The message may be shown to the user."""


class ScenePlan(BaseModel):
    """Single scene in the rendered reel storyboard."""

    index: int
    key: str
    avatar_id: str
    focus_label: str
    motion: MotionType
    crop_box: tuple[float, float, float, float]
    badge: str
    title: str
    script: str
    duration_sec: float = Field(default=3.4, ge=1.5, le=12.0)


class GarmentCase(BaseModel):
    """Declarative specification for one supported garment category."""

    id: GarmentCaseId
    label_en: str
    label_bn: str
    presentation_mode: PresentationMode = "studio_model"
    vton_category_local: str
    vton_category_fashn: str
    vton_category_replicate: str
    garment_prompt: str
    keywords: list[str]

    @model_validator(mode="after")
    def _underwear_is_only_displayed(self) -> Self:
        if self.id.startswith("inner_") and self.presentation_mode != "boutique_mannequin":
            raise ValueError(f"{self.id} is underwear: its presentation_mode must be boutique_mannequin.")
        return self


class ReelPlan(BaseModel):
    """Complete execution plan derived from a user's instruction and options."""

    garment_case: GarmentCaseId
    garment_case_label: str
    presentation_mode: PresentationMode
    vton_category_local: str
    vton_category_fashn: str
    vton_category_replicate: str
    garment_prompt: str
    require_model_wear: bool
    language: Language
    voice: VoiceOption
    voice_name: str | None
    aspect_ratio: AspectRatio
    quality: QualityPreset
    speed: Speed
    show_captions: bool
    end_card_text: str
    scenes: list[ScenePlan]


@lru_cache(maxsize=1)
def _load_catalog() -> dict[str, Any]:
    with GARMENT_CASES_PATH.open("r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    if not isinstance(data, dict) or not {"cases", "harmless_phrases"} <= data.keys():
        raise ValueError("Invalid garment_cases.yaml structure")
    return data


def list_garment_cases() -> list[GarmentCase]:
    """Return all configured garment cases from garment_cases.yaml."""
    fields = GarmentCase.model_fields.keys() - {"id"}
    return [
        GarmentCase(id=case_id, **{name: value for name, value in config.items() if name in fields})  # type: ignore[arg-type]
        for case_id, config in _load_catalog()["cases"].items()
    ]


def _find_garment_words(instruction: str) -> dict[GarmentCaseId, list[str]]:
    """The garment words in the text, by type. Any underwear word hides the clothes: it always decides."""
    cases = list_garment_cases()
    known_words = [word for case in cases for word in case.keywords]
    present = find_words(instruction, known_words, _load_catalog()["harmless_phrases"])
    found = {
        case.id: words for case in cases if (words := [word for word in case.keywords if word in present])
    }
    underwear = {case_id: words for case_id, words in found.items() if case_id.startswith("inner_")}
    return underwear or found


def _choose_garment_case(instruction: str, choice: GarmentCaseId | Literal["auto"]) -> GarmentCaseId:
    """A type chosen from the list wins over the text, except that underwear is never treated as clothes.

    Clothes may be sent to an outside provider, and the choice may be left over from the last video.
    """
    found = _find_garment_words(instruction)
    named = max(found, key=lambda case_id: sum(len(word) + 2 for word in found[case_id]), default=None)
    if choice == "auto":
        if named is None:
            raise UnclearInstructionError(UNNAMED_GARMENT)
        return named
    if named and named.startswith("inner_") and not choice.startswith("inner_"):
        raise UnclearInstructionError(UNDERWEAR_AS_CLOTHES.format(word=max(found[named], key=len)))
    return choice


def _choose_voice(text: str, choice: str) -> tuple[Language, VoiceOption]:
    """A voice chosen from the list wins over the text."""
    if choice == "bn_female":
        return "bn", "bn_female"
    if choice == "en_female":
        return "en", "en_female"
    asks_for_bangla = contains_any(text, "bangla", "bengali", "বাংলা")
    language: Language = "en" if contains_word(text, "english") and not asks_for_bangla else "bn"
    if choice == "none" or contains_any(text, "no voice", "mute", "silent"):
        return language, "none"
    return language, "en_female" if language == "en" else "bn_female"


def _choose_speed(text: str, choice: Speed | Literal["auto"]) -> Speed:
    if choice != "auto":
        return choice
    if contains_any(text, "fast", "upbeat", "quick", "energetic"):
        return "fast"
    return "slow" if contains_any(text, "slow", "cinematic", "calm", "luxury") else "normal"


def _plan_scenes(
    configs: list[dict[str, Any]], language: Language, seconds: float, script: str
) -> list[ScenePlan]:
    own_texts = split_script(script, len(configs))
    texts = [*own_texts, *(config[f"script_{language}"] for config in configs[len(own_texts) :])]
    return [
        ScenePlan(
            index=index,
            key=config["key"],
            avatar_id=config["avatar_id"],
            focus_label=config[f"focus_label_{language}"],
            motion=config["motion"],
            crop_box=config["crop_box"],
            badge=config[f"badge_{language}"],
            title=config[f"title_{language}"],
            script=text,
            duration_sec=seconds,
        )
        for index, (config, text) in enumerate(zip(configs, texts, strict=True), start=1)
    ]


def parse_instruction(
    instruction: str,
    *,
    garment_case_override: GarmentCaseId | Literal["auto"] = "auto",
    voice_override: VoiceOption | Literal["auto"] = "auto",
    aspect_ratio: AspectRatio = "9:16",
    quality: QualityPreset = "1080p",
    speed: Speed | Literal["auto"] = "auto",
) -> ReelPlan:
    """Convert freeform user instruction + UI controls into a structured ReelPlan."""
    wishes, script = take_script(instruction)
    if len(script) > MAX_SCRIPT_LENGTH:
        raise UnclearInstructionError(
            f"The script is too long for a short video. It may have at most {MAX_SCRIPT_LENGTH} characters."
        )
    text = normalise(wishes)
    # The script is included here: an underwear word anywhere must be seen.
    case_id = _choose_garment_case(instruction, garment_case_override)
    case = next(case for case in list_garment_cases() if case.id == case_id)
    language, voice = _choose_voice(text, voice_override)
    pace = _choose_speed(text, speed)
    return ReelPlan(
        garment_case=case.id,
        garment_case_label=case.label_en if language == "en" else case.label_bn,
        presentation_mode=case.presentation_mode,
        vton_category_local=case.vton_category_local,
        vton_category_fashn=case.vton_category_fashn,
        vton_category_replicate=case.vton_category_replicate,
        garment_prompt=case.garment_prompt,
        require_model_wear=not contains_any(
            text, "no model", "without model", "flat lay only", "hanger only"
        ),
        language=language,
        voice=voice,
        voice_name=VOICE_NAMES[voice],
        aspect_ratio=aspect_ratio,
        quality=quality,
        speed=pace,
        show_captions=not contains_any(text, "no text", "no caption", "clean minimal"),
        end_card_text=END_CARD_TEXTS[language],
        scenes=_plan_scenes(
            _load_catalog()["cases"][case.id]["scenes"], language, SCENE_SECONDS[pace], script
        ),
    )
