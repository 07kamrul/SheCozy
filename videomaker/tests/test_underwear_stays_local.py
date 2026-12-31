"""Underwear is only ever shown on a display card made on this server, never on a person or at a provider."""

from __future__ import annotations

from pathlib import Path

import httpx
import pytest
from pydantic import ValidationError

from model.instruction_parser import GarmentCase, list_garment_cases, parse_instruction
from model.vton_engine import (
    DeterministicTestVTONBackend,
    FashnVTONBackend,
    HuggingFaceVTONBackend,
    HybridVTONRouter,
    LocalCatVTONBackend,
    LocalStudioFitBackend,
    ReplicateVTONBackend,
    VTONBackend,
    VTONConfigurationError,
)
from tests.helpers import SPACE_URL, client_for, settings_for, tryon_request

UNDERWEAR = [case.id for case in list_garment_cases() if case.id.startswith("inner_")]


class FakeInternet:
    """An HTTP client that answers nothing and remembers every request."""

    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []
        self.client = httpx.AsyncClient(transport=httpx.MockTransport(self._answer))

    def _answer(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return httpx.Response(500)


def test_there_are_five_kinds_of_underwear() -> None:
    assert len(UNDERWEAR) == 5


@pytest.mark.parametrize("case_id", UNDERWEAR)
@pytest.mark.parametrize("choice", ["auto", "fashn", "replicate", "hf_space", "local", "mock"])
async def test_the_router_shows_underwear_on_the_local_display(
    case_id: str, choice: str, tmp_path: Path, all_dress_fixtures: dict[str, Path]
) -> None:
    internet = FakeInternet()
    router = HybridVTONRouter(
        preferred_backend=choice,
        fashn_api_key="ci-only-key",
        replicate_api_token="ci-only-key",
        hf_token="ci-only-key",
        hf_vton_url=SPACE_URL,
        cuda_override=choice in {"auto", "local"},
        http_client=internet.client,
    )
    plan = parse_instruction("make a video", garment_case_override=case_id)

    results = await router.dress_model_poses(
        plan, all_dress_fixtures[case_id], tmp_path, photo_shows_only_clothes=True
    )

    assert {result.backend_used for result in results.values()} == {"local_studio_fit"}
    assert internet.requests == []


@pytest.mark.parametrize("case_id", UNDERWEAR)
@pytest.mark.parametrize("engine", ["fashn", "replicate", "hf_space", "local_gpu", "mock"])
@pytest.mark.parametrize("mode", ["boutique_mannequin", "studio_model"])
async def test_every_engine_that_shows_a_person_refuses_underwear_itself(
    case_id: str, engine: str, mode: str, tmp_path: Path, all_dress_fixtures: dict[str, Path]
) -> None:
    internet = FakeInternet()
    engines: dict[str, VTONBackend] = {
        "fashn": FashnVTONBackend("ci-only-key", client=internet.client),
        "replicate": ReplicateVTONBackend("ci-only-key", client=internet.client),
        "hf_space": HuggingFaceVTONBackend("ci-only-key", SPACE_URL, client=internet.client),
        "local_gpu": LocalCatVTONBackend(tmp_path / "cache"),
        "mock": DeterministicTestVTONBackend(),
    }
    request = tryon_request(all_dress_fixtures[case_id], garment_case=case_id, presentation_mode=mode)

    with pytest.raises(VTONConfigurationError, match="underwear"):
        await engines[engine].dress_model(request, tmp_path / "out.png")

    assert internet.requests == []
    assert not (tmp_path / "out.png").exists()


@pytest.mark.parametrize("engine", [FashnVTONBackend, ReplicateVTONBackend])
async def test_display_mode_alone_is_enough_to_refuse(
    engine: type[FashnVTONBackend] | type[ReplicateVTONBackend],
    tmp_path: Path,
    all_dress_fixtures: dict[str, Path],
) -> None:
    internet = FakeInternet()
    request = tryon_request(all_dress_fixtures["full_dress"], presentation_mode="boutique_mannequin")

    with pytest.raises(VTONConfigurationError, match="underwear"):
        await engine("ci-only-key", client=internet.client).dress_model(request, tmp_path / "out.png")

    assert internet.requests == []


@pytest.mark.parametrize("mode", ["boutique_mannequin", "studio_model"])
async def test_the_local_display_never_opens_the_picture_of_the_studio_model(
    mode: str, tmp_path: Path, all_dress_fixtures: dict[str, Path]
) -> None:
    request = tryon_request(
        all_dress_fixtures["inner_bra"],
        garment_case="inner_bra",
        presentation_mode=mode,
        avatar_path=tmp_path / "no-such-person.png",
    )

    result = await LocalStudioFitBackend().dress_model(request, tmp_path / "out.png")

    assert result.output_path.exists()


def test_an_underwear_type_cannot_be_set_up_to_be_worn_by_the_model() -> None:
    bra = next(case for case in list_garment_cases() if case.id == "inner_bra")

    with pytest.raises(ValidationError, match="boutique_mannequin"):
        GarmentCase(**{**bra.model_dump(), "presentation_mode": "studio_model"})


def test_nobody_can_upload_a_picture_of_a_person_to_dress(tmp_path: Path) -> None:
    schema = client_for(settings_for(tmp_path)).get("/openapi.json").json()
    form = schema["components"]["schemas"]["Body_generate_reel_api_v1_reels_generate_post"]

    assert set(form["properties"]) == {
        "garment_image", "photo_shows_only_clothes", "instruction", "garment_case", "voice", "aspect_ratio",
        "quality", "speed",
    }  # fmt: skip
