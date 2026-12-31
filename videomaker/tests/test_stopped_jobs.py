"""A video that takes too long, or that nobody waits for, is stopped: no more paid calls, no left-overs."""

from __future__ import annotations

import asyncio
import sys
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import httpx
import pytest
import uvicorn
from fastapi import FastAPI

from app.config import Settings
from app.main import create_app
from tests.helpers import GENERATE, FakeProvider, FakeRenderer, client_for, settings_for

SOON = 5.0  # seconds; a job that is not stopped runs for much longer
# Stands in for FFmpeg: never ends, and writes to a file every 20 ms as long as it lives.
ENDLESS_PROGRAM = """#!{python}
import time
while True:
    open({beats!r}, "a").write("x")
    time.sleep(0.02)
"""


@pytest.fixture
def confirmed(form: dict[str, Any]) -> dict[str, Any]:
    return {**form, "data": {**form["data"], "photo_shows_only_clothes": "true"}}


def one_job(tmp_path: Path, **overrides: Any) -> Settings:
    """FASHN is the provider, and a second video fits only when the first one has freed its place."""
    return settings_for(tmp_path, vm_fashn_api_key="ci-only-key", vm_max_parallel_jobs=1, **overrides)


def with_time_limit(settings: Settings, seconds: float) -> Settings:
    """Shorter than the setting allows, so that a test does not take a minute."""
    return settings.model_copy(update={"vm_job_timeout_seconds": seconds})


class Pause:
    """Holds back the answer to one order of the provider, or one rendering, until the test is over."""

    def __init__(self, at_order: int = 1) -> None:
        self.reached = asyncio.Event()
        self._at_order = at_order
        self._orders = 0

    def at_provider(self, request: httpx.Request) -> Any:
        if request.method != "POST":
            return None
        self._orders += 1
        return self.at_renderer() if self._orders == self._at_order else None

    def at_renderer(self) -> Any:
        self.reached.set()
        return asyncio.Event().wait()


class Browser:
    """One request to the app, without a server, from a browser that can leave before the answer."""

    def __init__(self, app: FastAPI, form: dict[str, Any]) -> None:
        self._app = app
        self._request = httpx.Request("POST", f"http://localhost{GENERATE}", **form)
        self._body = [self._request.read()]
        self._has_left = asyncio.Event()

    async def _receive(self) -> dict[str, Any]:
        if self._body:
            return {"type": "http.request", "body": self._body.pop(), "more_body": False}
        await self._has_left.wait()
        return {"type": "http.disconnect"}

    async def _send(self, _message: dict[str, Any]) -> None:
        """Nobody reads the answer."""

    def open(self) -> asyncio.Task[None]:
        headers = [(name.lower(), value) for name, value in self._request.headers.raw]
        scope = {
            "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "POST",
            "scheme": "http", "path": GENERATE, "raw_path": GENERATE.encode(), "query_string": b"",
            "root_path": "", "headers": headers, "client": ("127.0.0.1", 50000), "server": ("localhost", 80),
        }  # fmt: skip
        return asyncio.create_task(self._app(scope, self._receive, self._send))

    def leave(self) -> None:
        self._has_left.set()


async def wait_until(is_so: Callable[[], bool], problem: str, *, seconds: float = SOON) -> None:
    deadline = time.monotonic() + seconds
    while not is_so():
        assert time.monotonic() < deadline, problem
        await asyncio.sleep(0.02)


async def test_a_video_that_takes_too_long_is_stopped_with_a_clear_message(
    tmp_path: Path, confirmed: dict[str, Any], provider: FakeProvider, renderer: FakeRenderer
) -> None:
    provider.before_answer = Pause(at_order=2).at_provider
    settings = with_time_limit(one_job(tmp_path), 0.3)
    transport = httpx.ASGITransport(create_app(settings_override=settings), client=("127.0.0.1", 50000))

    async with httpx.AsyncClient(transport=transport, base_url="http://localhost") as client:
        async with asyncio.timeout(SOON):
            response = await client.post(GENERATE, **confirmed)

        assert response.status_code == 504
        assert "was not ready" in response.json()["detail"]
        assert provider.orders == ["api.fashn.ai"] * 2
        assert list(settings.tmp_path.iterdir()) == []

        provider.before_answer = lambda _request: None
        assert (await client.post(GENERATE, **confirmed)).status_code == 200, "the place was not freed"


def test_the_message_names_the_time_limit(
    tmp_path: Path, form: dict[str, Any], renderer: FakeRenderer, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The limit of ten minutes passes at once here."""
    real = asyncio.timeout
    monkeypatch.setattr(asyncio, "timeout", lambda _seconds: real(0.01))
    renderer.before_finish = lambda: asyncio.sleep(SOON)

    response = client_for(settings_for(tmp_path)).post(GENERATE, **form)

    assert response.json()["detail"] == (
        "The video was not ready after 10 minutes, so it was stopped. Please try again later."
    )


def test_a_time_out_of_a_single_step_is_not_reported_as_the_time_limit(
    tmp_path: Path, form: dict[str, Any], renderer: FakeRenderer
) -> None:
    def fail() -> None:
        raise TimeoutError("a step was too slow")

    renderer.before_finish = fail

    response = client_for(settings_for(tmp_path)).post(GENERATE, **form)

    assert response.status_code == 500
    assert "minutes" not in response.json()["detail"]


async def test_no_more_pictures_are_ordered_when_the_browser_has_left(
    tmp_path: Path, confirmed: dict[str, Any], provider: FakeProvider, renderer: FakeRenderer
) -> None:
    pause = Pause(at_order=2)
    provider.before_answer = pause.at_provider
    settings = one_job(tmp_path, vm_max_paid_calls_per_day=5)
    app = create_app(settings_override=settings)
    browser = Browser(app, confirmed)
    job = browser.open()
    await wait_until(pause.reached.is_set, "the second picture was not ordered")

    browser.leave()
    await wait_until(job.done, "the job went on after the browser had left")

    assert provider.orders == ["api.fashn.ai"] * 2
    assert renderer.calls == 0
    assert list(settings.tmp_path.iterdir()) == []
    provider.before_answer = lambda _request: None
    transport = httpx.ASGITransport(app, client=("127.0.0.1", 50000))
    async with httpx.AsyncClient(transport=transport, base_url="http://localhost") as client:
        answer = await client.post(GENERATE, **confirmed)
    assert answer.status_code == 200, "the place or the third, unused call was not given back"


async def test_ffmpeg_is_stopped_when_the_browser_has_left(tmp_path: Path, form: dict[str, Any]) -> None:
    beats = tmp_path / "beats"
    ffmpeg = tmp_path / "endless-ffmpeg"
    ffmpeg.write_text(ENDLESS_PROGRAM.format(python=sys.executable, beats=str(beats)), encoding="utf-8")
    ffmpeg.chmod(0o755)
    settings = settings_for(tmp_path, vm_ffmpeg_bin=str(ffmpeg), vm_vton_backend="mock")
    browser = Browser(create_app(settings_override=settings), form)
    job = browser.open()
    await wait_until(beats.exists, "FFmpeg was not started", seconds=30)

    browser.leave()
    await wait_until(job.done, "the job went on after the browser had left")

    size = beats.stat().st_size
    await asyncio.sleep(0.4)
    assert beats.stat().st_size == size, "FFmpeg is still running"
    assert list(settings.tmp_path.iterdir()) == []


async def test_a_step_in_a_thread_has_ended_before_the_files_are_removed(
    tmp_path: Path, form: dict[str, Any], renderer: FakeRenderer, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A thread cannot be stopped. Left alone, it would write its picture again after the clean-up."""
    started, ended = asyncio.Event(), []
    loop = asyncio.get_running_loop()

    def slow_step(_garment: Path, _avatar: Path, output: Path, **_options: Any) -> Any:
        loop.call_soon_threadsafe(started.set)
        time.sleep(0.5)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_bytes(b"picture of the garment")
        ended.append(output.name)
        return 0.2, 0.2, 0.8, 0.8

    monkeypatch.setattr("model.local_backends.render_local_studio_frame", slow_step)
    settings = settings_for(tmp_path)
    browser = Browser(create_app(settings_override=settings), form)
    job = browser.open()
    await wait_until(started.is_set, "the step was not started")

    job.cancel()
    await wait_until(job.done, "the job was not stopped")
    ended_in_time = list(ended)
    await wait_until(lambda: bool(ended), "the step did not end")

    assert list(settings.tmp_path.iterdir()) == [], "the thread wrote a picture after the clean-up"
    assert ended_in_time == ["dressed_studio_front_full.png"]


@asynccontextmanager
async def running_server(app: FastAPI) -> AsyncIterator[int]:
    """A real server on a free port of this computer."""
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=0, log_level="error"))
    serving = asyncio.create_task(server.serve())
    await wait_until(lambda: server.started, "the server did not start")
    try:
        yield server.servers[0].sockets[0].getsockname()[1]
    finally:
        server.should_exit = True
        server.force_exit = True  # do not wait for a job that was not stopped
        await asyncio.wait_for(serving, SOON)


def raw_post(form: dict[str, Any]) -> bytes:
    request = httpx.Request("POST", f"http://localhost{GENERATE}", **form)
    head = "".join(f"{name}: {value}\r\n" for name, value in request.headers.items())
    return f"POST {GENERATE} HTTP/1.1\r\n{head}\r\n".encode() + request.read()


async def test_a_real_server_stops_the_job_when_the_connection_is_closed(
    tmp_path: Path, confirmed: dict[str, Any], provider: FakeProvider, renderer: FakeRenderer
) -> None:
    pause = Pause(at_order=2)
    provider.before_answer = pause.at_provider
    settings = one_job(tmp_path)
    async with running_server(create_app(settings_override=settings)) as port:
        _, writer = await asyncio.open_connection("127.0.0.1", port)
        writer.write(raw_post(confirmed))
        await writer.drain()
        await wait_until(pause.reached.is_set, "the second picture was not ordered")
        assert list(settings.tmp_path.iterdir()) != []

        writer.close()

        await wait_until(
            lambda: not list(settings.tmp_path.iterdir()), "the job went on after the browser had left"
        )
    assert provider.orders == ["api.fashn.ai"] * 2
