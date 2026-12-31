"""The check script: every garment type once, nothing sent away, nothing left behind, problems reported."""

from __future__ import annotations

import ast
import json
import tempfile
from pathlib import Path
from typing import Any

import pytest

from app.config import BASE_DIR
from app.services import reel_service
from app.services.reel_composer import FinishedReel
from scripts import verify_all_cases
from scripts.sample_garments import SAMPLE_GARMENTS
from tests.helpers import FakeProvider, settings_for


class Renderer:
    """Stands in for FFmpeg. Garment types in `broken` fail."""

    def __init__(self) -> None:
        self.garments: list[str] = []
        self.with_voice: list[bool] = []
        self.broken: set[str] = set()

    async def __call__(
        self, plan: Any, pictures: Any, output: Path, *, allow_voice: bool, **_options: Any
    ) -> FinishedReel:
        self.garments.append(plan.garment_case)
        self.with_voice.append(allow_voice)
        if plan.garment_case in self.broken:
            raise RuntimeError("the disk is full")
        output.write_bytes(b"video")
        return FinishedReel(output, [2.5] * len(plan.scenes), voice_problem=None, silent_scenes=0)


@pytest.fixture
def renderer(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Renderer:
    fake = Renderer()
    monkeypatch.setattr(reel_service, "compose_reel", fake)
    (tmp_path / "temporary").mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path / "temporary"))
    settings = settings_for(tmp_path, vm_fashn_api_key="ci-only-key", vm_allow_network_tts=True)
    monkeypatch.setattr(verify_all_cases, "get_settings", lambda: settings)
    return fake


def test_every_garment_type_is_checked_here_without_a_voice_and_nothing_is_kept(
    tmp_path: Path, renderer: Renderer, provider: FakeProvider, capsys: pytest.CaptureFixture[str]
) -> None:
    exit_code = verify_all_cases.main([])

    assert exit_code == 0
    assert provider.requests == []
    assert renderer.garments == list(SAMPLE_GARMENTS)
    assert set(renderer.with_voice) == {False}
    assert "11 of 11 test videos are fine" in capsys.readouterr().out
    assert [path.name for path in tmp_path.rglob("*")] == ["temporary"]


def test_a_problem_is_reported_and_the_other_types_are_still_checked(
    tmp_path: Path, renderer: Renderer, capsys: pytest.CaptureFixture[str]
) -> None:
    renderer.broken = {"full_dress"}
    output = tmp_path / "output"

    exit_code = verify_all_cases.main(["--backend", "mock", "--output", str(output)])

    assert exit_code == 1
    assert renderer.garments == list(SAMPLE_GARMENTS)
    assert "[FAILED] full_dress: RuntimeError: the disk is full" in capsys.readouterr().out
    report = json.loads((output / "report.json").read_text(encoding="utf-8"))
    assert [entry["name"] for entry in report if entry["problem"]] == ["full_dress"]
    videos = {path.stem for path in output.glob("*.mp4")}
    assert videos == set(SAMPLE_GARMENTS) - {"full_dress"}


def test_an_own_photo_can_be_added_and_the_voice_can_be_tried(
    tmp_path: Path, renderer: Renderer, all_dress_fixtures: dict[str, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(verify_all_cases, "SAMPLE_GARMENTS", {})
    photo = all_dress_fixtures["saree_ethnic"]

    exit_code = verify_all_cases.main(
        ["--extra-image", str(photo), "--extra-case", "saree_ethnic", "--voice"]
    )

    assert exit_code == 0
    assert renderer.garments == ["saree_ethnic"]
    assert renderer.with_voice == [True]


@pytest.mark.parametrize("backend", ["auto", "fashn"])
def test_an_outside_provider_gets_no_photo_that_was_not_confirmed(
    backend: str, renderer: Renderer, provider: FakeProvider, capsys: pytest.CaptureFixture[str]
) -> None:
    exit_code = verify_all_cases.main(["--backend", backend])

    assert exit_code == 1
    assert provider.requests == []
    assert renderer.garments == [name for name in SAMPLE_GARMENTS if name.startswith("inner_")]
    output = capsys.readouterr().out
    assert "[FAILED] full_dress: UnconfirmedPhotoError: The photo would be sent to FASHN AI" in output


def test_a_confirmed_photo_of_clothes_is_sent_to_the_provider(
    renderer: Renderer, provider: FakeProvider, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(verify_all_cases, "SAMPLE_GARMENTS", {"full_dress": SAMPLE_GARMENTS["full_dress"]})

    verify_all_cases.main(["--backend", "fashn", "--photo-shows-only-clothes"])

    assert renderer.garments == ["full_dress"]
    assert provider.orders == ["api.fashn.ai"] * 3


def test_the_check_never_sends_underwear_away(
    renderer: Renderer, provider: FakeProvider, monkeypatch: pytest.MonkeyPatch
) -> None:
    underwear = {name: garment for name, garment in SAMPLE_GARMENTS.items() if name.startswith("inner_")}
    monkeypatch.setattr(verify_all_cases, "SAMPLE_GARMENTS", underwear)

    exit_code = verify_all_cases.main(["--backend", "fashn", "--photo-shows-only-clothes"])

    assert exit_code == 0
    assert renderer.garments == list(underwear)
    assert provider.requests == []


@pytest.mark.parametrize("package", ["app", "model", "scripts"])
def test_the_service_never_needs_the_tests(package: str) -> None:
    """The container has no tests folder."""
    for path in (BASE_DIR / package).rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            modules = [node.module or ""] if isinstance(node, ast.ImportFrom) else []
            modules += [alias.name for alias in node.names] if isinstance(node, ast.Import) else []
            assert not [name for name in modules if name.split(".")[0] == "tests"], path
