"""Making one video: limits, clear errors, and no picture left behind. Rendering is replaced by a stand-in."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest

from app.config import Settings
from app.main import create_app
from app.services import reel_service
from app.services.reel_composer import FinishedReel
from model.vton_engine import VTONProviderError
from tests.helpers import client_for, settings_for

GENERATE = "/api/v1/reels/generate"


class FakeRenderer:
    """Writes a tiny file instead of a video and remembers which files existed at that moment."""

    def __init__(self) -> None:
        self.calls = 0
        self.files_while_rendering: list[str] = []
        self.before_finish: Callable[[], Any] = lambda: None

    async def __call__(self, plan: Any, pictures: Any, output: Path, **_options: Any) -> FinishedReel:
        self.calls += 1
        self.files_while_rendering = [path.name for path in output.parent.rglob("*") if path.is_file()]
        waiting = self.before_finish()
        if waiting is not None:
            await waiting
        output.write_bytes(b"video")
        return FinishedReel(
            path=output,
            scene_seconds=[2.5] * len(plan.scenes),
            voice_problem="No voice here.",
            silent_scenes=4,
        )


@pytest.fixture
def renderer(monkeypatch: pytest.MonkeyPatch) -> FakeRenderer:
    fake = FakeRenderer()
    monkeypatch.setattr(reel_service, "compose_reel", fake)
    return fake


@pytest.fixture
def form(all_dress_fixtures: dict[str, Path]) -> dict[str, Any]:
    picture = all_dress_fixtures["full_dress"].read_bytes()
    return {
        "files": {"garment_image": ("dress.png", picture, "image/png")},
        "data": {"garment_case": "full_dress"},
    }


def left_over_files(settings: Settings) -> list[str]:
    return sorted(path.name for path in settings.tmp_path.rglob("*") if path.is_file())


def test_only_the_video_is_kept_after_rendering(
    tmp_path: Path, renderer: FakeRenderer, form: dict[str, Any]
) -> None:
    settings = settings_for(tmp_path)
    client = client_for(settings)

    answer = client.post(GENERATE, **form).json()

    assert "garment.png" in renderer.files_while_rendering
    assert left_over_files(settings) == ["reel.mp4"]
    assert client.get(answer["video_url"]).content == b"video"
    assert answer["total_duration_sec"] == 11.8


def test_the_answer_says_that_the_video_has_no_voice(
    tmp_path: Path, renderer: FakeRenderer, form: dict[str, Any]
) -> None:
    answer = client_for(settings_for(tmp_path)).post(GENERATE, **form).json()

    assert answer["voice_note"] == "No voice here."
    assert answer["scenes_without_voice"] == 4


def test_the_answer_names_the_engine_and_the_pictures(
    tmp_path: Path, renderer: FakeRenderer, form: dict[str, Any]
) -> None:
    client = client_for(settings_for(tmp_path, vm_vton_backend="local_studio_fit"))

    dress = client.post(GENERATE, **form).json()
    form["data"] = {"garment_case": "inner_bra"}
    underwear = client.post(GENERATE, **form).json()
    form["data"] = {"instruction": "maxi dress, no model"}
    photo_only = client.post(GENERATE, **form).json()

    assert dress["engine"] == underwear["engine"] == "Built-in studio"
    assert photo_only["engine"] == "Only your photo"
    assert dress["dressed_previews"][0]["label"] == "Studio Full Front"
    labels = [preview["label"] for preview in underwear["dressed_previews"]]
    assert labels == ["Display card 1", "Display card 2", "Display card 3"]


def test_the_hourly_limit_counts_videos_and_not_refused_pictures(
    tmp_path: Path, renderer: FakeRenderer, form: dict[str, Any]
) -> None:
    client = client_for(settings_for(tmp_path, vm_max_reels_per_hour=1))
    bad = {**form, "files": {"garment_image": ("a.png", b"no picture", "image/png")}}
    assert client.post(GENERATE, **bad).status_code == 400
    assert client.post(GENERATE, **form).status_code == 200

    refused = client.post(GENERATE, **form)

    assert refused.status_code == 429
    assert int(refused.headers["retry-after"]) > 3000
    assert "per hour" in refused.json()["detail"]
    assert renderer.calls == 1


async def test_a_second_video_at_the_same_time_is_refused(
    tmp_path: Path, renderer: FakeRenderer, form: dict[str, Any]
) -> None:
    settings = settings_for(tmp_path, vm_max_parallel_jobs=1)
    started, may_finish = asyncio.Event(), asyncio.Event()

    def pause() -> Any:
        started.set()
        return may_finish.wait()

    renderer.before_finish = pause
    transport = httpx.ASGITransport(create_app(settings_override=settings), client=("127.0.0.1", 50000))
    async with httpx.AsyncClient(transport=transport, base_url="http://localhost") as client:
        first = asyncio.create_task(client.post(GENERATE, **form))
        await started.wait()
        second = await client.post(GENERATE, **form)
        may_finish.set()

        assert (await first).status_code == 200
    assert second.status_code == 429
    assert "right now" in second.json()["detail"]


async def test_a_cancelled_request_leaves_nothing_behind(
    tmp_path: Path, renderer: FakeRenderer, form: dict[str, Any]
) -> None:
    settings = settings_for(tmp_path)
    started = asyncio.Event()

    def never_finish() -> Any:
        started.set()
        return asyncio.Event().wait()

    renderer.before_finish = never_finish
    transport = httpx.ASGITransport(create_app(settings_override=settings), client=("127.0.0.1", 50000))
    async with httpx.AsyncClient(transport=transport, base_url="http://localhost") as client:
        request = asyncio.create_task(client.post(GENERATE, **form))
        await started.wait()
        assert left_over_files(settings) != []

        request.cancel()
        with pytest.raises(asyncio.CancelledError):
            await request

    assert list(settings.tmp_path.iterdir()) == []


@pytest.mark.parametrize(
    ("problem", "status"),
    [(RuntimeError("secret path C:/keys"), 500), (VTONProviderError("host 10.0.0.1 failed"), 502)],
)
def test_a_failure_is_cleaned_up_and_tells_strangers_nothing(
    tmp_path: Path, renderer: FakeRenderer, form: dict[str, Any], problem: Exception, status: int
) -> None:
    def fail() -> None:
        raise problem

    renderer.before_finish = fail
    settings = settings_for(tmp_path)

    response = client_for(settings).post(GENERATE, **form)

    assert response.status_code == status
    assert str(problem) not in response.text
    assert list(settings.tmp_path.iterdir()) == []


@pytest.mark.parametrize("problem", [httpx.ConnectTimeout("slow"), httpx.ConnectError("no route")])
def test_a_provider_that_does_not_answer_is_a_502(
    tmp_path: Path,
    renderer: FakeRenderer,
    form: dict[str, Any],
    monkeypatch: pytest.MonkeyPatch,
    problem: httpx.HTTPError,
) -> None:
    async def fail(*_args: Any, **_kwargs: Any) -> httpx.Response:
        raise problem

    monkeypatch.setattr(httpx.AsyncClient, "request", fail)
    monkeypatch.setattr("model.vton_engine.cuda_available", lambda: False)
    settings = settings_for(tmp_path, vm_fashn_api_key="ci-only-key")

    response = client_for(settings).post(GENERATE, **form)

    assert response.status_code == 502
    assert renderer.calls == 0


def test_the_daily_limit_for_paid_calls_is_checked_before_the_first_call(
    tmp_path: Path, renderer: FakeRenderer, form: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[str] = []

    async def remember(_self: Any, _method: str, url: str, **_options: Any) -> httpx.Response:
        calls.append(url)
        return httpx.Response(500)

    monkeypatch.setattr(httpx.AsyncClient, "request", remember)
    monkeypatch.setattr("model.vton_engine.cuda_available", lambda: False)
    settings = settings_for(tmp_path, vm_fashn_api_key="ci-only-key", vm_max_paid_calls_per_day=2)

    response = client_for(settings).post(GENERATE, **form)  # a dress needs three pictures

    assert response.status_code == 429
    assert calls == []


def test_an_engine_that_is_not_set_up_is_a_503_with_the_missing_setting(
    tmp_path: Path, renderer: FakeRenderer, form: dict[str, Any]
) -> None:
    response = client_for(settings_for(tmp_path, vm_vton_backend="fashn")).post(GENERATE, **form)

    assert response.status_code == 503
    assert "VM_FASHN_API_KEY" in response.json()["detail"]


def test_underwear_never_reaches_a_provider_even_when_all_are_set_up(
    tmp_path: Path, renderer: FakeRenderer, form: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    async def refuse(*_args: Any, **_kwargs: Any) -> httpx.Response:
        pytest.fail("a request was sent")

    monkeypatch.setattr(httpx.AsyncClient, "request", refuse)
    keys = {"vm_fashn_api_key": "ci-only", "vm_replicate_api_token": "ci-only", "vm_hf_token": "ci-only"}
    client = client_for(settings_for(tmp_path, **keys, vm_hf_vton_url="https://ci-only.hf.space/run"))

    for instruction in ("make a video of this satin bra", "bra video, no model, flat lay only"):
        form["data"] = {"instruction": instruction}
        answer = client.post(GENERATE, **form).json()
        assert answer["garment_case"] == "inner_bra"
        assert answer["backend_used"] == "local_studio_fit"
        assert answer["presentation_mode"] == "boutique_mannequin"


@pytest.mark.parametrize(
    "wrong",
    [
        {"garment_case": "swimwear"},
        {"voice": "robot"},
        {"aspect_ratio": "4:3"},
        {"speed": "warp"},
        {"instruction": "x" * 4001},
    ],
)
def test_a_wrong_choice_is_refused(
    tmp_path: Path, renderer: FakeRenderer, form: dict[str, Any], wrong: dict[str, str]
) -> None:
    form["data"] = {"garment_case": "full_dress", **wrong}

    assert client_for(settings_for(tmp_path)).post(GENERATE, **form).status_code == 422
    assert renderer.calls == 0
