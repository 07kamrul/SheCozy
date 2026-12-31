"""Outside try-on providers: only known hosts, clear errors, and no key or picture sent anywhere else."""

from __future__ import annotations

import contextlib
import io
from collections.abc import AsyncIterator, Callable
from pathlib import Path
from typing import Any

import httpx
import pytest
from PIL import Image

from model.instruction_parser import parse_instruction
from model.vton_engine import (
    FashnVTONBackend,
    HuggingFaceVTONBackend,
    HybridVTONRouter,
    ReplicateVTONBackend,
    VTONProviderError,
)
from tests.helpers import tryon_request

Handler = Callable[[httpx.Request], httpx.Response]
SPACE_URL = "https://ci-only.hf.space/run"


def picture_bytes(size: tuple[int, int] = (512, 768)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, (20, 110, 125)).save(buffer, format="PNG")
    return buffer.getvalue()


def replicate_answers(output: Any, picture: bytes = b"") -> Handler:
    """A provider that finishes at once and says its picture is at `output`."""

    def answer(request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            return httpx.Response(201, json={"id": "abc", "status": "starting"})
        if request.url.path == "/v1/predictions/abc":
            return httpx.Response(200, json={"status": "succeeded", "output": output})
        return httpx.Response(200, content=picture)

    return answer


async def dress_with_replicate(handler: Handler, garment: Path, folder: Path) -> list[httpx.Request]:
    seen: list[httpx.Request] = []

    def remember(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(remember)) as client:
        backend = ReplicateVTONBackend("ci-only-key", client=client, poll_seconds=0)
        await backend.dress_model(tryon_request(garment), folder / "out.png")
    return seen


@pytest.fixture
def garment(all_dress_fixtures: dict[str, Path]) -> Path:
    return all_dress_fixtures["full_dress"]


@pytest.mark.parametrize("host", ["replicate.delivery", "pbxt.replicate.delivery", "xezq.replicate.delivery"])
async def test_pictures_from_replicates_own_hosts_are_accepted(
    host: str, garment: Path, tmp_path: Path
) -> None:
    seen = await dress_with_replicate(
        replicate_answers([f"https://{host}/out.png"], picture_bytes()), garment, tmp_path
    )

    assert (tmp_path / "out.png").exists()
    assert "authorization" not in seen[-1].headers  # the key goes to the API only


@pytest.mark.parametrize(
    "url",
    [
        "https://evilreplicate.delivery/out.png",
        "https://replicate.delivery.evil.example/out.png",
        "https://replicate.delivery@evil.example/out.png",
        "https://staff@pbxt.replicate.delivery/out.png",
        "https://pbxt.replicate.delivery:8443/out.png",
        "http://pbxt.replicate.delivery/out.png",
        "https://169.254.169.254/latest/meta-data",
        "https:///out.png",
        "not a url",
        "",
        None,
        [],
        {"url": "https://replicate.delivery/out.png"},
    ],
)
async def test_a_picture_from_anywhere_else_is_never_fetched(url: Any, garment: Path, tmp_path: Path) -> None:
    fetched: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        fetched.append(request.url.host)
        return replicate_answers(url, picture_bytes())(request)

    with pytest.raises(VTONProviderError):
        await dress_with_replicate(answer, garment, tmp_path)

    assert set(fetched) == {"api.replicate.com"}


async def test_a_redirect_is_not_followed(garment: Path, tmp_path: Path) -> None:
    hosts: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        hosts.append(request.url.host)
        if request.url.host == "replicate.delivery":
            return httpx.Response(302, headers={"location": "http://169.254.169.254/"})
        return replicate_answers("https://replicate.delivery/out.png")(request)

    with pytest.raises(VTONProviderError):
        await dress_with_replicate(answer, garment, tmp_path)

    assert "169.254.169.254" not in hosts


@pytest.mark.parametrize(
    "problem",
    [httpx.ConnectError("no route"), httpx.ReadTimeout("slow"), httpx.RemoteProtocolError("cut off")],
)
@pytest.mark.parametrize("engine", ["fashn", "replicate", "hf_space"])
async def test_network_problems_are_reported_as_provider_errors(
    problem: httpx.HTTPError, engine: str, garment: Path, tmp_path: Path
) -> None:
    def fail(_request: httpx.Request) -> httpx.Response:
        raise problem

    async with httpx.AsyncClient(transport=httpx.MockTransport(fail)) as client:
        backends = {
            "fashn": FashnVTONBackend("ci-only-key", client=client),
            "replicate": ReplicateVTONBackend("ci-only-key", client=client),
            "hf_space": HuggingFaceVTONBackend("ci-only-key", SPACE_URL, client=client),
        }
        with pytest.raises(VTONProviderError):
            await backends[engine].dress_model(tryon_request(garment), tmp_path / "out.png")


@pytest.mark.parametrize(
    "answer",
    [
        httpx.Response(200, content=b"<html>maintenance</html>"),
        httpx.Response(200, json=["not", "an", "object"]),
        httpx.Response(200, json={"id": "../../account"}),
        httpx.Response(200, json={}),
        httpx.Response(401, json={"detail": "wrong key"}),
    ],
)
@pytest.mark.parametrize("engine", [FashnVTONBackend, ReplicateVTONBackend])
async def test_an_odd_first_answer_is_reported_as_a_provider_error(
    answer: httpx.Response,
    engine: type[FashnVTONBackend] | type[ReplicateVTONBackend],
    garment: Path,
    tmp_path: Path,
) -> None:
    calls: list[str] = []

    def reply(request: httpx.Request) -> httpx.Response:
        calls.append(request.method)
        return answer

    async with httpx.AsyncClient(transport=httpx.MockTransport(reply)) as client:
        with pytest.raises(VTONProviderError):
            await engine("ci-only-key", client=client).dress_model(
                tryon_request(garment), tmp_path / "out.png"
            )

    assert calls == ["POST"]


@pytest.mark.parametrize("picture", [b"", b"<html>gone</html>", picture_bytes()[:200]])
async def test_a_broken_picture_is_reported_as_a_provider_error(
    picture: bytes, garment: Path, tmp_path: Path
) -> None:
    with pytest.raises(VTONProviderError):
        await dress_with_replicate(
            replicate_answers("https://replicate.delivery/out.png", picture), garment, tmp_path
        )


@pytest.mark.parametrize("status", ["failed", "canceled"])
async def test_a_failed_job_is_reported_as_a_provider_error(
    status: str, garment: Path, tmp_path: Path
) -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            return httpx.Response(201, json={"id": "abc"})
        return httpx.Response(200, json={"status": status})

    with pytest.raises(VTONProviderError, match=status):
        await dress_with_replicate(answer, garment, tmp_path)


async def test_a_huge_answer_is_cut_off(
    garment: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("model.cloud_backends.MAX_ANSWER_BYTES", 1000)
    received = 0

    async def endless() -> AsyncIterator[bytes]:
        nonlocal received
        while True:
            received += 400
            yield b"x" * 400

    def answer(request: httpx.Request) -> httpx.Response:
        if request.url.host == "replicate.delivery":
            return httpx.Response(200, content=endless())
        return replicate_answers("https://replicate.delivery/out.png")(request)

    with pytest.raises(VTONProviderError, match="too big"):
        await dress_with_replicate(answer, garment, tmp_path)

    assert received <= 1200


async def test_a_job_that_never_finishes_is_given_up(garment: Path, tmp_path: Path) -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"id": "abc", "status": "processing"})

    with pytest.raises(VTONProviderError, match="too long"):
        await dress_with_replicate(answer, garment, tmp_path)


class Budget:
    """Remembers how many paid calls were reserved."""

    def __init__(self) -> None:
        self.used = 0

    def take(self, count: int = 1) -> None:
        self.used += count

    def give_back(self, count: int) -> None:
        self.used -= count


@pytest.mark.parametrize(("broken_after", "expected"), [(99, 3), (0, 1), (1, 2)])
async def test_only_paid_calls_that_were_made_are_counted(
    broken_after: int, expected: int, garment: Path, tmp_path: Path
) -> None:
    posts = 0

    def answer(_request: httpx.Request) -> httpx.Response:
        nonlocal posts
        posts += 1
        return httpx.Response(200, content=picture_bytes()) if posts <= broken_after else httpx.Response(500)

    budget = Budget()
    async with httpx.AsyncClient(transport=httpx.MockTransport(answer)) as client:
        router = HybridVTONRouter(
            preferred_backend="hf_space",
            hf_token="ci-only-key",
            hf_vton_url=SPACE_URL,
            cuda_override=False,
            http_client=client,
            paid_calls=budget,
        )
        plan = parse_instruction("video", garment_case_override="full_dress")
        assert len({scene.avatar_id for scene in plan.scenes}) == 3
        with contextlib.suppress(VTONProviderError):
            await router.dress_model_poses(plan, garment, tmp_path)

    assert budget.used == expected


async def test_the_built_in_studio_uses_no_paid_calls(garment: Path, tmp_path: Path) -> None:
    budget = Budget()
    router = HybridVTONRouter(cuda_override=False, paid_calls=budget)

    await router.dress_model_poses(
        parse_instruction("video", garment_case_override="full_dress"), garment, tmp_path
    )

    assert budget.used == 0
