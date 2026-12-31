"""Outside try-on services: FASHN, Replicate and Hugging Face.

They send the garment and the studio model's picture away, so underwear, and any photo that staff have not
confirmed, is refused before the first request. Requests go only to the provider's own hosts over HTTPS,
redirects are not followed, and every problem on the provider's side becomes a VTONProviderError.
"""

from __future__ import annotations

import asyncio
import base64
import io
import json
import re
from abc import ABC, abstractmethod
from collections.abc import Iterable
from pathlib import Path
from typing import Any

import httpx
from PIL import Image

from model.pictures import PictureError, read_picture
from model.threads import in_thread
from model.tryon_types import (
    TryOnRequest,
    TryOnResult,
    VTONProviderError,
    load_model_manifest,
    refuse_unconfirmed_photo,
    refuse_underwear,
)

TIMEOUT_SECONDS = 90.0
POLL_SECONDS = 2.0
MAX_POLLS = 60
MAX_ANSWER_BYTES = 30 * 1024 * 1024  # a 1080p picture is a few MB
FINISHED = frozenset({"completed", "succeeded"})
FAILED = frozenset({"failed", "canceled", "aborted", "time_out"})
JOB_ID = re.compile(r"[A-Za-z0-9_-]{1,128}")


def check_provider_url(url: object, hosts: Iterable[str], suffixes: Iterable[str] = ()) -> str:
    """Return the URL if it is plain HTTPS to a known host. `suffixes` also allow the names below them.

    The URL is read with the parser that httpx uses for the request, so both see the same host.
    """
    try:
        parsed = httpx.URL(url) if isinstance(url, str) else None
    except httpx.InvalidURL:
        parsed = None
    if parsed is None or parsed.scheme != "https" or parsed.userinfo or parsed.port is not None:
        raise VTONProviderError("Blocked a provider address that is not plain HTTPS.")
    host = parsed.raw_host.decode("ascii").lower()
    is_below = any(host == suffix or host.endswith(f".{suffix}") for suffix in suffixes)
    if host not in set(hosts) and not is_below:
        raise VTONProviderError(f"Blocked an unknown provider host: {host}")
    return str(parsed)


def is_hugging_face_url(url: str) -> bool:
    provider = load_model_manifest()["cloud_providers"]["hf_space"]
    try:
        check_provider_url(url, provider["allowed_hosts"], provider["allowed_host_suffixes"])
    except VTONProviderError:
        return False
    return True


def _as_data_uri(path: Path) -> str:
    with Image.open(path) as image:
        buffer = io.BytesIO()
        image.convert("RGB").save(buffer, format="JPEG", quality=92)
    return f"data:image/jpeg;base64,{base64.b64encode(buffer.getvalue()).decode('ascii')}"


def _store_picture(raw: bytes, output_path: Path) -> None:
    try:
        read_picture(raw).save(output_path, format="PNG", compress_level=1)
    except PictureError as exc:
        raise VTONProviderError(f"The provider sent no usable picture: {exc}") from exc


class CloudBackend(ABC):
    """What all providers have in common. Subclasses only describe their own API."""

    name: str
    is_paid = True

    def __init__(self, key: str, *, client: httpx.AsyncClient | None, poll_seconds: float) -> None:
        self._provider: dict[str, Any] = load_model_manifest()["cloud_providers"][self.name]
        self._headers = {"Authorization": f"Bearer {key}"}
        self._client = client
        self._poll_seconds = poll_seconds

    async def dress_model(self, req: TryOnRequest, output_path: Path) -> TryOnResult:
        refuse_underwear(req, self.name)
        refuse_unconfirmed_photo(self.name, photo_shows_only_clothes=req.photo_shows_only_clothes)
        try:
            if self._client is not None:
                picture = await self._order(self._client, req)
            else:
                async with httpx.AsyncClient(timeout=httpx.Timeout(TIMEOUT_SECONDS)) as client:
                    picture = await self._order(client, req)
        except httpx.HTTPError as exc:
            raise VTONProviderError(f"{self.name} could not be reached: {type(exc).__name__}") from exc
        await in_thread(_store_picture, picture, output_path)
        return TryOnResult(
            avatar_id=req.avatar_id,
            output_path=output_path,
            backend_used=self.name,
            placed_box=req.body_box,
        )

    @abstractmethod
    async def _order(self, client: httpx.AsyncClient, req: TryOnRequest) -> bytes:
        """Ask for the picture and return its bytes."""

    async def _call(self, client: httpx.AsyncClient, method: str, url: object, **options: Any) -> bytes:
        checked = check_provider_url(
            url, self._provider["allowed_hosts"], self._provider.get("allowed_host_suffixes", ())
        )
        answer = bytearray()
        async with client.stream(method, checked, follow_redirects=False, **options) as response:
            if response.status_code >= 300:
                raise VTONProviderError(f"{self.name} answered with status {response.status_code}")
            async for part in response.aiter_bytes():
                answer += part
                if len(answer) > MAX_ANSWER_BYTES:
                    raise VTONProviderError(f"{self.name} sent an answer that is too big")
        return bytes(answer)

    async def _call_json(
        self, client: httpx.AsyncClient, method: str, url: str, **options: Any
    ) -> dict[str, Any]:
        raw = await self._call(client, method, url, headers=self._headers, **options)
        try:
            answer = json.loads(raw)
        except ValueError as exc:
            raise VTONProviderError(f"{self.name} sent an answer that is not JSON") from exc
        if not isinstance(answer, dict):
            raise VTONProviderError(f"{self.name} sent an unexpected answer")
        return answer

    async def _run_job(
        self, client: httpx.AsyncClient, start_url: str, jobs_url: str, payload: dict[str, Any]
    ) -> bytes:
        """Start a job, wait until it is finished and fetch its picture."""
        job_id = (await self._call_json(client, "POST", start_url, json=payload)).get("id")
        if not isinstance(job_id, str) or not JOB_ID.fullmatch(job_id):
            raise VTONProviderError(f"{self.name} did not return a job number")
        for _ in range(MAX_POLLS):
            answer = await self._call_json(client, "GET", f"{jobs_url}/{job_id}")
            if answer.get("status") in FINISHED:
                output = answer.get("output")
                url = output[0] if isinstance(output, list) and output else output
                return await self._call(client, "GET", url)  # without the key
            if answer.get("status") in FAILED:
                raise VTONProviderError(f"{self.name}: the job has {answer['status']}")
            await asyncio.sleep(self._poll_seconds)
        raise VTONProviderError(f"{self.name}: the job took too long")


class FashnVTONBackend(CloudBackend):
    """FASHN AI Virtual Try-On API."""

    name = "fashn"

    def __init__(
        self, api_key: str, *, client: httpx.AsyncClient | None = None, poll_seconds: float = POLL_SECONDS
    ) -> None:
        super().__init__(api_key, client=client, poll_seconds=poll_seconds)

    async def _order(self, client: httpx.AsyncClient, req: TryOnRequest) -> bytes:
        payload = {
            "model_name": self._provider["model_name"],
            "inputs": {
                "model_image": await in_thread(_as_data_uri, req.avatar_path),
                "garment_image": await in_thread(_as_data_uri, req.garment_path),
                "category": req.vton_category_fashn,
                "mode": "quality",
            },
        }
        base = self._provider["base_url"]
        return await self._run_job(client, f"{base}/run", f"{base}/status", payload)


class ReplicateVTONBackend(CloudBackend):
    """IDM-VTON hosted by Replicate."""

    name = "replicate"

    def __init__(
        self, api_token: str, *, client: httpx.AsyncClient | None = None, poll_seconds: float = POLL_SECONDS
    ) -> None:
        super().__init__(api_token, client=client, poll_seconds=poll_seconds)

    async def _order(self, client: httpx.AsyncClient, req: TryOnRequest) -> bytes:
        payload = {
            "version": self._provider["model_version"].split(":")[-1],
            "input": {
                "human_img": await in_thread(_as_data_uri, req.avatar_path),
                "garm_img": await in_thread(_as_data_uri, req.garment_path),
                "garment_des": req.garment_prompt,
                "category": req.vton_category_replicate,
                "crop": False,
                "steps": 30,
            },
        }
        jobs_url = f"{self._provider['base_url']}/predictions"
        return await self._run_job(client, jobs_url, jobs_url, payload)


class HuggingFaceVTONBackend(CloudBackend):
    """A Hugging Face inference endpoint or Space that answers with the picture itself."""

    name = "hf_space"

    def __init__(self, token: str, endpoint_url: str, *, client: httpx.AsyncClient | None = None) -> None:
        super().__init__(token, client=client, poll_seconds=POLL_SECONDS)
        self._endpoint_url = endpoint_url

    async def _order(self, client: httpx.AsyncClient, req: TryOnRequest) -> bytes:
        payload = {
            "inputs": {
                "model_image": await in_thread(_as_data_uri, req.avatar_path),
                "garment_image": await in_thread(_as_data_uri, req.garment_path),
                "category": req.vton_category_local,
                "prompt": req.garment_prompt,
            }
        }
        return await self._call(client, "POST", self._endpoint_url, headers=self._headers, json=payload)
