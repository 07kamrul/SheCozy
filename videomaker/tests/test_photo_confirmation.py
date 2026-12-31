"""No photo goes to an outside provider before staff have confirmed: only clothes, no underwear, no person."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from model.instruction_parser import parse_instruction
from model.tryon_types import UnconfirmedPhotoError
from model.vton_engine import (
    FashnVTONBackend,
    HuggingFaceVTONBackend,
    HybridVTONRouter,
    ReplicateVTONBackend,
    VTONBackend,
    VTONProviderError,
)
from tests.helpers import (
    GENERATE,
    PROVIDERS,
    SPACE_URL,
    Budget,
    FakeProvider,
    FakeRenderer,
    client_for,
    settings_for,
    tryon_request,
)

CONFIRMED = {"photo_shows_only_clothes": "true"}
ALL_PROVIDERS = {name: value for settings in PROVIDERS.values() for name, value in settings.items()}
ALL_KEYS = {
    "fashn_api_key": "ci-only-key",
    "replicate_api_token": "ci-only-key",
    "hf_token": "ci-only-key",
    "hf_vton_url": SPACE_URL,
}


@pytest.mark.parametrize("answer", [{}, {"photo_shows_only_clothes": "false"}])
@pytest.mark.parametrize("engine", ["auto", "the provider"])
@pytest.mark.parametrize("name", PROVIDERS)
def test_an_unconfirmed_photo_is_refused_before_anything_is_spent(
    name: str,
    engine: str,
    answer: dict[str, str],
    tmp_path: Path,
    form: dict[str, Any],
    provider: FakeProvider,
    renderer: FakeRenderer,
) -> None:
    choice = {"FASHN AI": "fashn", "Replicate": "replicate", "Hugging Face": "hf_space"}[name]
    settings = settings_for(
        tmp_path,
        **PROVIDERS[name],
        vm_vton_backend="auto" if engine == "auto" else choice,
        vm_max_reels_per_hour=1,
        vm_max_paid_calls_per_day=3,  # exactly one dress
    )
    client = client_for(settings)

    refused = client.post(GENERATE, files=form["files"], data={**form["data"], **answer})

    assert refused.status_code == 400
    assert name in refused.json()["detail"]
    assert "no underwear and no person" in refused.json()["detail"]
    assert provider.requests == []
    assert renderer.calls == 0
    assert list(settings.tmp_path.iterdir()) == []
    confirmed = client.post(GENERATE, files=form["files"], data={**form["data"], **CONFIRMED})
    assert confirmed.status_code == 200, "the refused try used up a limit"


@pytest.mark.parametrize("name", PROVIDERS)
def test_a_confirmed_photo_goes_to_the_named_provider(
    name: str, tmp_path: Path, form: dict[str, Any], provider: FakeProvider, renderer: FakeRenderer
) -> None:
    client = client_for(settings_for(tmp_path, **PROVIDERS[name]))
    assert client.get("/api/v1/status").json()["engine"] == name

    answer = client.post(GENERATE, files=form["files"], data={**form["data"], **CONFIRMED}).json()

    assert answer["engine"] == name
    assert len(provider.orders) == len(answer["dressed_previews"]) == 3


@pytest.mark.parametrize(
    "choices",
    [
        {"garment_case": "inner_shapewear"},
        {"garment_case": "inner_bra", "instruction": "a nice dress"},
        {"instruction": "ei panty gulor video banao"},
        {"instruction": 'kurti style, script: "নরম কাপড়ের জাঙ্গিয়া।"'},
    ],
)
def test_underwear_that_is_chosen_or_named_stays_here_even_when_confirmed(
    choices: dict[str, str],
    tmp_path: Path,
    form: dict[str, Any],
    provider: FakeProvider,
    renderer: FakeRenderer,
) -> None:
    client = client_for(settings_for(tmp_path, **ALL_PROVIDERS))

    answer = client.post(GENERATE, files=form["files"], data={**choices, **CONFIRMED}).json()

    assert answer["backend_used"] == "local_studio_fit"
    assert answer["presentation_mode"] == "boutique_mannequin"
    assert provider.requests == []


def test_a_text_about_underwear_is_refused_for_clothes_even_when_confirmed(
    tmp_path: Path, form: dict[str, Any], provider: FakeProvider, renderer: FakeRenderer
) -> None:
    client = client_for(settings_for(tmp_path, **ALL_PROVIDERS))
    choices = {"garment_case": "full_dress", "instruction": "bustier top", **CONFIRMED}

    response = client.post(GENERATE, files=form["files"], data=choices)

    assert response.status_code == 400
    assert "underwear" in response.json()["detail"]
    assert provider.requests == []


@pytest.mark.parametrize("engine", ["local_studio_fit", "mock"])
def test_an_engine_on_this_server_needs_no_confirmation(
    engine: str, tmp_path: Path, form: dict[str, Any], provider: FakeProvider, renderer: FakeRenderer
) -> None:
    client = client_for(settings_for(tmp_path, **ALL_PROVIDERS, vm_vton_backend=engine))

    answer = client.post(GENERATE, **form)

    assert answer.status_code == 200
    assert answer.json()["backend_used"] == engine
    assert provider.requests == []


def test_a_video_of_the_photo_alone_needs_no_confirmation(
    tmp_path: Path, form: dict[str, Any], provider: FakeProvider, renderer: FakeRenderer
) -> None:
    client = client_for(settings_for(tmp_path, **ALL_PROVIDERS))

    answer = client.post(GENERATE, files=form["files"], data={"instruction": "maxi dress, no model"})

    assert answer.json()["engine"] == "Only your photo"
    assert provider.requests == []


def test_an_answer_that_is_neither_yes_nor_no_is_refused(
    tmp_path: Path, form: dict[str, Any], renderer: FakeRenderer
) -> None:
    choices = {**form["data"], "photo_shows_only_clothes": "perhaps"}

    response = client_for(settings_for(tmp_path)).post(GENERATE, files=form["files"], data=choices)

    assert response.status_code == 422
    assert renderer.calls == 0


@pytest.mark.parametrize("choice", ["auto", "fashn", "replicate", "hf_space"])
async def test_the_router_sends_nothing_without_the_confirmation(
    choice: str, tmp_path: Path, all_dress_fixtures: dict[str, Path], provider: FakeProvider
) -> None:
    """Whoever calls the router: the service, the check script or something new."""
    budget = Budget()
    router = HybridVTONRouter(preferred_backend=choice, **ALL_KEYS, cuda_override=False, paid_calls=budget)
    plan = parse_instruction("video", garment_case_override="full_dress")

    with pytest.raises(UnconfirmedPhotoError, match="no underwear and no person"):
        await router.dress_model_poses(plan, all_dress_fixtures["full_dress"], tmp_path / "dressed")

    assert provider.requests == []
    assert budget.used == 0
    assert not (tmp_path / "dressed").exists()


@pytest.mark.parametrize(
    "engine",
    [
        FashnVTONBackend("ci-only-key"),
        ReplicateVTONBackend("ci-only-key"),
        HuggingFaceVTONBackend("ci-only-key", SPACE_URL),
    ],
    ids=lambda engine: engine.name,
)
async def test_every_provider_refuses_an_unconfirmed_photo_itself(
    engine: VTONBackend, tmp_path: Path, all_dress_fixtures: dict[str, Path], provider: FakeProvider
) -> None:
    request = tryon_request(all_dress_fixtures["full_dress"], photo_shows_only_clothes=False)

    with pytest.raises(UnconfirmedPhotoError, match="no underwear and no person"):
        await engine.dress_model(request, tmp_path / "out.png")

    assert provider.requests == []


async def test_a_provider_that_fails_is_not_replaced_by_one_that_nobody_was_asked_about(
    tmp_path: Path, all_dress_fixtures: dict[str, Path], provider: FakeProvider
) -> None:
    def fail(_request: Any) -> None:
        raise VTONProviderError("FASHN is down")

    provider.before_answer = fail
    router = HybridVTONRouter(**ALL_KEYS, cuda_override=False)
    plan = parse_instruction("video", garment_case_override="full_dress")

    with pytest.raises(VTONProviderError):
        await router.dress_model_poses(
            plan, all_dress_fixtures["full_dress"], tmp_path / "dressed", photo_shows_only_clothes=True
        )

    assert provider.orders == ["api.fashn.ai"]
