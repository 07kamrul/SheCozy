"""Serve public GET endpoints from the response cache: pre-rendered JSON, gzip and ETag revalidation.

Only for responses that are identical for every visitor. Anything that depends on the user, the cart or
an admin permission must not go through here.
"""

import gzip
import hashlib
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from fastapi import Request
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionFactory
from app.core.response_cache import Loaded, Policy, response_cache

GZIP_MIN_BYTES = 1000
GZIP_LEVEL = 5
JSON_MEDIA_TYPE = "application/json"
# Browsers keep a copy but must ask before reusing it, so admin edits show up immediately.
REVALIDATE = "public, no-cache"

Load = Callable[[AsyncSession], Awaitable[Any]]
ExpiresIn = Callable[[AsyncSession], Awaitable[float | None]]


@dataclass(frozen=True)
class CachedBody:
    raw: bytes
    gzipped: bytes | None
    etag: str


def cache_key(path: str, *params: Any) -> str:
    """Key on validated parameters only, so tracking parameters in the URL cannot split the cache."""
    values = [
        p.model_dump(mode="json", exclude_defaults=True) if isinstance(p, BaseModel) else p for p in params
    ]
    return f"{path}?{json.dumps(values, sort_keys=True)}"


def _compress(raw: bytes) -> bytes | None:
    return gzip.compress(raw, GZIP_LEVEL, mtime=0) if len(raw) >= GZIP_MIN_BYTES else None


def _render(model: type[BaseModel], content: Any) -> CachedBody:
    raw = model.model_validate(content, from_attributes=True).model_dump_json().encode()
    return CachedBody(raw=raw, gzipped=_compress(raw), etag=f'W/"{hashlib.sha256(raw).hexdigest()[:32]}"')


def _accepts_gzip(request: Request) -> bool:
    for item in request.headers.get("accept-encoding", "").lower().split(","):
        coding, _, quality = item.replace(" ", "").partition(";q=")
        if coding == "gzip":
            return quality not in ("0", "0.0", "0.00", "0.000")
    return False


def _is_unchanged(request: Request, etag: str) -> bool:
    known = {tag.strip() for tag in request.headers.get("if-none-match", "").split(",")}
    return "*" in known or etag in known


def json_response(request: Request, raw: bytes, gzipped: bytes | None, headers: dict[str, str]) -> Response:
    if gzipped is not None and _accepts_gzip(request):
        return Response(gzipped, media_type=JSON_MEDIA_TYPE,
                        headers={**headers, "Vary": "Accept-Encoding", "Content-Encoding": "gzip"})
    return Response(raw, media_type=JSON_MEDIA_TYPE, headers={**headers, "Vary": "Accept-Encoding"})


def uncached_json(request: Request, content: Any, cache_status: str) -> Response:
    """For bodies assembled per request (e.g. live counters) around cached data."""
    raw = json.dumps(content, ensure_ascii=False, separators=(",", ":")).encode()
    return json_response(request, raw, _compress(raw), {"X-Cache": cache_status, "Cache-Control": REVALIDATE})


async def cached_json(
    request: Request,
    policy: Policy,
    model: type[BaseModel],
    load: Load,
    *params: Any,
    expires_in: ExpiresIn | None = None,
) -> Response:
    """Answer from the cache, or run `load` in its own session and cache the rendered `model`.

    The load gets its own session because it may outlive this request (shared or background loads).
    """

    async def _load() -> Loaded:
        limit = None
        if expires_in is not None:
            async with SessionFactory() as db:  # closed first, so `load` never waits while holding two
                limit = await expires_in(db)
        async with SessionFactory() as db:
            body = _render(model, await load(db))
        return Loaded(body, len(body.raw) + len(body.gzipped or b""), limit)

    found = await response_cache.get(cache_key(request.url.path, *params), policy, _load)
    body: CachedBody = found.value
    headers = {"ETag": body.etag, "Cache-Control": REVALIDATE, "X-Cache": found.status}
    if _is_unchanged(request, body.etag):
        return Response(status_code=304, headers={**headers, "Vary": "Accept-Encoding"})
    return json_response(request, body.raw, body.gzipped, headers)
