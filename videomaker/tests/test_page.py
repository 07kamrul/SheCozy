"""The page: safe, true, with the same choices as the API, and usable without a mouse."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, get_args

import pytest

from app.main import create_app
from app.routes import DEFAULT_INSTRUCTION, STATIC_DIR
from model.instruction_parser import (
    AspectRatio,
    QualityPreset,
    Speed,
    VoiceOption,
    list_garment_cases,
    parse_instruction,
)
from tests.helpers import client_for, settings_for

NODE = shutil.which("node")


class Page(HTMLParser):
    """Collects what the tests need from index.html."""

    def __init__(self) -> None:
        super().__init__()
        self.elements: list[tuple[str, dict[str, str | None]]] = []
        self.texts: list[tuple[str, str]] = []
        self.choices: dict[str, list[str]] = {}
        self._select = ""
        self.feed((STATIC_DIR / "index.html").read_text(encoding="utf-8"))

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = dict(attrs)
        self.elements.append((tag, attributes))
        if tag == "select":
            self._select = str(attributes.get("name"))
            self.choices[self._select] = []
        elif tag == "option":
            self.choices[self._select].append(str(attributes["value"]))

    def handle_data(self, data: str) -> None:
        if data.strip():
            self.texts.append((self.elements[-1][0], data.strip()))

    @property
    def ids(self) -> set[str]:
        return {str(attributes["id"]) for _, attributes in self.elements if "id" in attributes}

    @property
    def fields(self) -> dict[str, dict[str, str | None]]:
        return {
            str(attributes.get("name")): attributes
            for tag, attributes in self.elements
            if tag in ("input", "select", "textarea")
        }


@pytest.fixture(scope="module")
def page() -> Page:
    return Page()


def test_the_page_loads_only_files_that_we_serve(page: Page, tmp_path: Path) -> None:
    client = client_for(settings_for(tmp_path))
    files = [attributes.get("src") or attributes.get("href") for tag, attributes in page.elements
             if tag in ("script", "link")]  # fmt: skip
    ours = [str(file) for file in files if file != "data:,"]
    assert "/static/app.js" in ours
    for file in ours:
        response = client.get(file)
        assert response.status_code == 200
        kind = "text/css" if file.endswith(".css") else "javascript"
        assert kind in response.headers["content-type"]


def test_the_page_obeys_its_own_content_policy(page: Page) -> None:
    for tag, attributes in page.elements:
        assert tag != "style"
        assert "style" not in attributes
        assert not [name for name in attributes if name.startswith("on")]
        if tag == "script":
            assert str(attributes.get("src")).startswith("/static/")


@pytest.mark.parametrize("script", sorted(path.name for path in STATIC_DIR.glob("*.js")) or ["app.js"])
def test_a_script_never_turns_text_into_html(script: str) -> None:
    code = (STATIC_DIR / script).read_text(encoding="utf-8")

    for way in (
        "innerHTML",
        "outerHTML",
        "insertAdjacentHTML",
        "document.write",
        "eval(",
        "Function(",
        "srcdoc",
    ):
        assert way not in code


def test_every_element_that_the_script_uses_exists(page: Page) -> None:
    used = set(re.findall(r'byId\("(\w+)"\)', (STATIC_DIR / "app.js").read_text(encoding="utf-8")))

    assert len(used) > 5
    assert used <= page.ids


def test_the_form_has_exactly_the_fields_and_choices_of_the_api(page: Page, tmp_path: Path) -> None:
    schemas = create_app(settings_for(tmp_path)).openapi()["components"]["schemas"]
    body = next(schema for name, schema in schemas.items() if name.startswith("Body_generate_reel"))

    assert set(page.fields) == set(body["properties"])
    assert {name: sorted(values) for name, values in page.choices.items()} == {
        "garment_case": sorted(["auto", *(case.id for case in list_garment_cases())]),
        "voice": sorted(["auto", *get_args(VoiceOption)]),
        "aspect_ratio": sorted(get_args(AspectRatio)),
        "quality": sorted(get_args(QualityPreset)),
        "speed": sorted(["auto", *get_args(Speed)]),
    }


def test_nothing_is_chosen_for_the_user_that_the_text_could_say(page: Page) -> None:
    for name in ("garment_case", "voice", "speed"):
        assert page.choices[name][0] == "auto"


def test_the_first_text_is_the_default_of_the_api(page: Page) -> None:
    assert [text for tag, text in page.texts if tag == "textarea"] == [DEFAULT_INSTRUCTION]


def test_every_example_names_a_garment_and_its_language(page: Page) -> None:
    examples = [
        str(attributes["data-example"]) for _, attributes in page.elements if "data-example" in attributes
    ]

    assert len(examples) >= 3
    for example in examples:
        assert parse_instruction(example).language == ("en" if "English" in example else "bn")


def test_every_field_has_a_label_and_can_be_reached_with_the_keyboard(page: Page) -> None:
    labelled = {attributes.get("for") for tag, attributes in page.elements if tag == "label"}

    for attributes in page.fields.values():
        assert attributes["id"] in labelled
        assert "hidden" not in attributes


def test_the_confirmation_is_an_ordinary_checkbox_that_nobody_ticks_for_the_user(page: Page) -> None:
    box = page.fields["photo_shows_only_clothes"]
    question = " ".join(text for tag, text in page.texts if tag == "label")

    assert (box["type"], box["value"]) == ("checkbox", "true")
    assert box["autocomplete"] == "off"  # or Firefox ticks it again after a reload
    assert not {"checked", "disabled", "tabindex"} & box.keys()
    assert box["aria-describedby"] in page.ids
    assert CONFIRMATION in question


def test_messages_are_read_out_by_screen_readers(page: Page) -> None:
    assert any(attributes.get("role") == "status" for _, attributes in page.elements)


def test_the_page_makes_no_untrue_promise(page: Page) -> None:
    words = " ".join(text for _, text in page.texts).lower()

    for claim in (
        "100%",
        "nothing saved",
        "zero",
        "local",
        "model-worn",
        "worn",
        "ai-dressed",
        "music",
        "own model",
    ):
        assert claim not in words


REEL = {"voice": "bn_female", "voice_note": None, "scenes_without_voice": 0, "storyboard": [1, 2, 3, 4]}
NO_ANSWER = {"voice_note": "The voice service did not answer."}
PHOTO = {"type": "image/jpeg", "size": 2 * 1024 * 1024}
CONFIRMATION = "I confirm: this photo shows only clothes, no underwear and no person."
DETAILS = {**REEL, "garment_case_label": "Kurti", "engine": "Built-in studio", "end_card_text": "Order now"}


@pytest.mark.skipif(NODE is None, reason="Node.js is not installed")
@pytest.mark.parametrize(
    ("function", "arguments", "expected"),
    [
        ("describeVoice", [REEL], ""),
        (
            "describeVoice",
            [{**REEL, "voice": "none", "voice_note": "You chose this.", "scenes_without_voice": 4}],
            "",
        ),
        (
            "describeVoice",
            [{**REEL, **NO_ANSWER, "scenes_without_voice": 4}],
            "This video has no voice. The voice service did not answer.",
        ),
        (
            "describeVoice",
            [{**REEL, **NO_ANSWER, "scenes_without_voice": 3}],
            "3 of 4 scenes have no voice. The voice service did not answer.",
        ),
        (
            "describeDetails",
            [DETAILS],
            ["Type: Kurti", "Made with: Built-in studio", "Voice: Bangla", "Closing text: Order now"],
        ),
        (
            "describeDetails",
            [{**DETAILS, **NO_ANSWER, "scenes_without_voice": 4}],
            ["Type: Kurti", "Made with: Built-in studio", "Voice: none", "Closing text: Order now"],
        ),
        ("describePictures", [{"presentation_mode": "boutique_mannequin"}], "Pictures on the display card"),
        ("describePictures", [{"presentation_mode": "studio_model"}], "Pictures on the studio model"),
        ("describeConfirmation", ["FASHN AI"], f"{CONFIRMATION} It will be sent to FASHN AI."),
        ("describePhoto", [PHOTO, 10], ""),
        ("describePhoto", [None, 10], "Please choose a garment photo first."),
        ("describePhoto", [{**PHOTO, "type": "image/heic"}, 10], "Please choose a JPEG, PNG or WebP photo."),
        ("describePhoto", [PHOTO, 1], "The photo is too big. It may have at most 1 MB."),
        ("describeProblem", [400, {"detail": "The picture is damaged."}], "The picture is damaged."),
        ("describeProblem", [422, {"detail": [{"loc": ["body"]}]}], "One of the choices was not accepted."),
        ("describeProblem", [502, None], "The server answered with an error (502). Please try again later."),
        ("describeQuality", [[{"quality": {"reasons": []}}]], ""),
        (
            "describeQuality",
            [[{"quality": {"reasons": ["Too dark"]}}, {"quality": {"reasons": ["Too dark", "Too small"]}}]],
            "Please check the pictures: Too dark; Too small.",
        ),
    ],
)
def test_the_page_finds_the_right_words(function: str, arguments: list[Any], expected: Any) -> None:
    code = (STATIC_DIR / "texts.js").read_text(encoding="utf-8")
    values = ", ".join(json.dumps(argument) for argument in arguments)
    program = f"{code}\nconsole.log(JSON.stringify({function}({values})));"

    result = subprocess.run(
        [str(NODE), "--input-type=module", "-"],
        input=program,
        capture_output=True,
        encoding="utf-8",
        timeout=30,
    )

    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout) == expected


def _run_script(program: str) -> str:
    result = subprocess.run(
        [str(NODE), "--input-type=module", "-"],
        input=program,
        capture_output=True,
        encoding="utf-8",
        timeout=30,
    )
    assert result.returncode == 0, result.stderr
    return result.stdout.strip()


FAKE_PAGE = """
const elements = new Map();
const element = (id) => ({
  id, text: "", checked: false, hidden: true, textContent: "", files: [], listeners: {}, dataset: {},
  get value() { return this.text; },
  set value(text) { this.text = text; if (!text) this.files = []; }, // as a file input does
  classList: { add() {}, remove() {}, toggle() {} },
  addEventListener(name, run) { this.listeners[name] = run; },
  replaceChildren() {}, append() {}, focus() {}, querySelector: () => null,
});
const byName = (id) => {
  if (!elements.has(id)) elements.set(id, element(id));
  return elements.get(id);
};
const example = element("example");
example.dataset.example = "Make a video of this lingerie set.";
globalThis.document = {
  getElementById: byName, createElement: element, querySelectorAll: () => [example],
  documentElement: element("html"),
};
globalThis.fetch = async () => { throw new Error("offline"); };
"""


@pytest.mark.skipif(NODE is None, reason="Node.js is not installed")
@pytest.mark.parametrize(
    "action",
    [
        'byName("againButton").listeners.click();',
        "example.listeners.click();",
        'byName("photoInput").listeners.change();',
        'byName("dropzone").listeners.drop({ preventDefault() {}, dataTransfer: { files: [photo] } });',
    ],
)
def test_a_garment_type_chosen_for_the_last_video_is_forgotten(action: str) -> None:
    app = (STATIC_DIR / "app.js").as_uri()
    program = f"""{FAKE_PAGE}
await import({json.dumps(app)});
const photo = new File(["photo"], "bra.jpg", {{ type: "image/jpeg" }});
byName("photoInput").files = [photo];
byName("photoInput").listeners.change();
byName("typeSelect").value = "full_dress";
{action}
console.log(byName("typeSelect").value);"""

    assert _run_script(program) == "auto"


def test_the_readme_names_every_garment_type_and_commands_that_exist() -> None:
    readme = (STATIC_DIR.parent / "README.md").read_text(encoding="utf-8")

    assert all(case.id in readme for case in list_garment_cases())
    assert "python -m app" in readme
    assert "python -m scripts.verify_all_cases" in readme
    assert "app.main:app" not in readme  # there is no such object, only create_app()


@pytest.mark.skipif(NODE is None, reason="Node.js is not installed")
def test_a_garment_type_chosen_before_the_first_photo_is_kept() -> None:
    app = (STATIC_DIR / "app.js").as_uri()
    program = f"""{FAKE_PAGE}
await import({json.dumps(app)});
byName("typeSelect").value = "full_dress";
byName("photoInput").files = [new File(["photo"], "dress.jpg", {{ type: "image/jpeg" }})];
byName("photoInput").listeners.change();
console.log(byName("typeSelect").value);"""

    assert _run_script(program) == "full_dress"


BUILT_IN = {
    "ready": True,
    "engine": "Built-in studio",
    "pictures_leave_server": False,
    "notes": [],
    "max_upload_mb": 10,
}
FASHN = {**BUILT_IN, "engine": "FASHN AI", "pictures_leave_server": True}
REPLICATE = {**FASHN, "engine": "Replicate"}
# A server that answers every request for a video with a refusal. A status of null cannot be read.
FAKE_SERVER = """
const settle = () => new Promise((done) => setTimeout(done, 10));
globalThis.FormData = class {};
globalThis.fetch = async (address) => {
  if (address !== "/api/v1/status") return { ok: false, status: 400, json: async () => ({ detail: "No." }) };
  const status = statuses.length > 1 ? statuses.shift() : statuses[0];
  return { ok: status !== null, status: 500, json: async () => status };
};
const photo = new File(["photo"], "dress.jpg", { type: "image/jpeg" });
const sameName = new File(["another photo"], "dress.jpg", { type: "image/jpeg" });
const tick = () => { byName("confirmInput").checked = true; };
const choosePhoto = () => {
  byName("photoInput").files = [photo];
  byName("photoInput").listeners.change();
};
const makeVideo = async () => {
  await byName("videoForm").listeners.submit({ preventDefault() {} });
  await settle();
};
"""


def confirmation_after(actions: str, *statuses: dict[str, Any] | None) -> dict[str, Any]:
    """Opens the page, runs the actions and returns the state of the confirmation."""
    program = f"""{FAKE_PAGE}
const statuses = {json.dumps(statuses)};
{FAKE_SERVER}
await import({json.dumps((STATIC_DIR / "app.js").as_uri())});
await settle();
{actions}
console.log(JSON.stringify({{
  isAsked: !byName("confirmPart").hidden,
  isTicked: byName("confirmInput").checked,
  question: byName("confirmText").textContent,
}}));"""
    return json.loads(_run_script(program))


@pytest.mark.skipif(NODE is None, reason="Node.js is not installed")
def test_the_page_asks_for_the_confirmation_only_when_photos_leave_the_server() -> None:
    assert confirmation_after("", BUILT_IN)["isAsked"] is False

    asked = confirmation_after("", FASHN)

    assert asked["isAsked"] is True
    assert asked["isTicked"] is False
    assert asked["question"] == f"{CONFIRMATION} It will be sent to FASHN AI."


@pytest.mark.skipif(NODE is None, reason="Node.js is not installed")
@pytest.mark.parametrize(
    "action",
    [
        "choosePhoto();",
        'byName("dropzone").listeners.drop({ preventDefault() {}, dataTransfer: { files: [photo] } });',
        'byName("againButton").listeners.click();',
        # Another file with the same name: Chrome only says "cancel", older browsers say nothing.
        'byName("photoInput").files = [sameName]; byName("photoInput").listeners.cancel?.();',
        'byName("photoInput").files = [sameName]; await makeVideo();',
    ],
)
def test_a_confirmation_is_only_good_for_the_photo_it_was_given_for(action: str) -> None:
    assert confirmation_after(f"choosePhoto(); tick(); {action}", FASHN)["isTicked"] is False


@pytest.mark.skipif(NODE is None, reason="Node.js is not installed")
@pytest.mark.parametrize(
    "action",
    ["example.listeners.click();", "await makeVideo();", 'byName("photoInput").listeners.cancel?.();'],
)
def test_a_confirmation_stays_while_the_photo_stays(action: str) -> None:
    """Also when the dialog is closed without a new choice."""
    assert confirmation_after(f"choosePhoto(); tick(); {action}", FASHN)["isTicked"] is True


@pytest.mark.skipif(NODE is None, reason="Node.js is not installed")
def test_a_page_that_could_not_read_the_status_asks_after_the_first_refusal() -> None:
    assert confirmation_after("", None, FASHN)["isAsked"] is False

    assert confirmation_after("choosePhoto(); await makeVideo();", None, FASHN)["isAsked"] is True


@pytest.mark.skipif(NODE is None, reason="Node.js is not installed")
@pytest.mark.parametrize("later", [REPLICATE, BUILT_IN])
def test_a_confirmation_does_not_count_for_another_provider(later: dict[str, Any]) -> None:
    state = confirmation_after("choosePhoto(); tick(); await makeVideo();", FASHN, later)

    assert state["isTicked"] is False
    assert state["isAsked"] is later["pictures_leave_server"]
