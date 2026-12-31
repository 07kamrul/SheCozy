"""Tests for the engine choice, the ordinary provider answers, and the quality gate."""

from __future__ import annotations

import io
import re
from pathlib import Path

import httpx
import pytest
from PIL import Image

from model.instruction_parser import parse_instruction
from model.quality_gate import evaluate_tryon_output
from model.vton_engine import (
    FashnVTONBackend,
    HuggingFaceVTONBackend,
    HybridVTONRouter,
    VTONConfigurationError,
    VTONProviderError,
    check_provider_url,
    load_model_manifest,
)
from tests.helpers import tryon_request


def _dummy_png_bytes(color: tuple[int, int, int] = (20, 110, 125)) -> bytes:
    img = Image.new("RGB", (512, 768), color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.mark.parametrize(
    ("settings", "expected"),
    [
        # FASHN -> Replicate -> HF, then the built-in studio. The graphics-card model is not ready.
        ({"fashn_api_key": "test-key", "cuda_override": True}, "fashn"),
        ({"cuda_override": True}, "local_studio_fit"),
        ({"fashn_api_key": "test-key", "replicate_api_token": "test-tok"}, "fashn"),
        ({"replicate_api_token": "test-tok"}, "replicate"),
        ({"hf_token": "hf-tok", "hf_vton_url": "https://demo-vton.hf.space/run"}, "hf_space"),
        ({"hf_token": "hf-tok"}, "local_studio_fit"),
        ({"hf_token": "hf-tok", "hf_vton_url": "http://demo-vton.hf.space/run"}, "local_studio_fit"),
        ({}, "local_studio_fit"),
    ],
)
def test_auto_mode_takes_the_first_engine_that_is_set_up(settings: dict, expected: str) -> None:
    router = HybridVTONRouter(**{"cuda_override": False, **settings})

    assert router.status().active_backend == expected
    assert router.resolve_backend().name == expected
    assert router.status().ready_for_photoreal_tryon is (expected != "local_studio_fit")


@pytest.mark.parametrize(
    ("choice", "missing"),
    [
        ("local", "garment photo"),
        ("fashn", "VM_FASHN_API_KEY"),
        ("replicate", "VM_REPLICATE_API_TOKEN"),
        ("hf_space", "VM_HF_TOKEN"),
    ],
)
def test_a_chosen_engine_that_is_not_set_up_is_an_error_and_not_replaced(choice: str, missing: str) -> None:
    router = HybridVTONRouter(preferred_backend=choice, cuda_override=False)

    assert router.status().active_backend == "unconfigured"
    assert router.status().ready_for_local_generation is False
    with pytest.raises(VTONConfigurationError, match=missing):
        router.resolve_backend()


def test_the_graphics_card_model_is_refused_even_with_a_graphics_card() -> None:
    router = HybridVTONRouter(preferred_backend="local", cuda_override=True)

    assert router.status().ready_for_photoreal_tryon is False
    with pytest.raises(VTONConfigurationError, match="garment photo"):
        router.resolve_backend()


@pytest.mark.parametrize("url", ["http://demo.hf.space/run", "https://example.com/run", "demo.hf.space"])
def test_a_wrong_hugging_face_address_is_reported_before_a_video_is_ordered(url: str) -> None:
    status = HybridVTONRouter(preferred_backend="hf_space", hf_token="hf-tok", hf_vton_url=url).status()

    assert status.active_backend == "unconfigured"
    assert status.configured_cloud_providers == []
    assert "VM_HF_VTON_URL" in status.guidance


def test_the_model_weights_are_pinned_to_one_exact_version() -> None:
    weights = load_model_manifest()["base_vton_weights"].values()

    assert all(re.fullmatch(r"[0-9a-f]{40}", entry["revision"]) for entry in weights)


def test_ssrf_url_allowlist_blocks_unapproved_hosts() -> None:
    check_provider_url("https://api.fashn.ai/v1/run", {"api.fashn.ai"})
    with pytest.raises(VTONProviderError):
        check_provider_url("http://api.fashn.ai/v1/run", {"api.fashn.ai"})
    with pytest.raises(VTONProviderError):
        check_provider_url("https://169.254.169.254/latest/meta-data", {"api.fashn.ai"})


async def test_fashn_backend_with_mock_http(tmp_path: Path, all_dress_fixtures: dict[str, Path]) -> None:
    keys: dict[str, str | None] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        keys[request.url.host] = request.headers.get("authorization")
        if request.url.path.endswith("/v1/run"):
            return httpx.Response(200, json={"id": "pred_123"})
        if request.url.path.endswith("/v1/status/pred_123"):
            return httpx.Response(
                200, json={"status": "completed", "output": ["https://cdn.fashn.ai/out.png"]}
            )
        return httpx.Response(200, content=_dummy_png_bytes())

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        backend = FashnVTONBackend("ci-fake-fashn-key", client=client)
        request = tryon_request(all_dress_fixtures["two_piece_coord"])
        result = await backend.dress_model(request, tmp_path / "fashn_out.png")

    assert result.backend_used == "fashn"
    assert result.output_path.exists()
    assert keys == {"api.fashn.ai": "Bearer ci-fake-fashn-key", "cdn.fashn.ai": None}


async def test_hf_backend_with_mock_http(tmp_path: Path, all_dress_fixtures: dict[str, Path]) -> None:
    transport = httpx.MockTransport(lambda _request: httpx.Response(200, content=_dummy_png_bytes()))

    async with httpx.AsyncClient(transport=transport) as client:
        backend = HuggingFaceVTONBackend(
            "ci-fake-hf-token", "https://shecozy-vton.hf.space/api", client=client
        )
        result = await backend.dress_model(
            tryon_request(all_dress_fixtures["full_dress"]), tmp_path / "out.png"
        )

    assert result.backend_used == "hf_space"
    assert result.output_path.exists()


async def test_mock_backend_and_quality_gate_pass_for_dressed_avatar(
    tmp_path: Path,
    all_dress_fixtures: dict[str, Path],
) -> None:
    garment = all_dress_fixtures["two_piece_coord"]
    router = HybridVTONRouter(preferred_backend="mock", cuda_override=False)
    plan = parse_instruction("video", garment_case_override="two_piece_coord")

    results = await router.dress_model_poses(plan, garment, tmp_path / "dressed")

    assert set(results) == {scene.avatar_id for scene in plan.scenes}
    for result in results.values():
        report = evaluate_tryon_output(garment, result.output_path, torso_box=result.placed_box)
        assert result.is_mock is True
        assert report.passed is True, report.reasons
