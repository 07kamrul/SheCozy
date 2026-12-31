"""Ask the source shop for its pages, patiently: a request that fails is tried again after a pause."""

from __future__ import annotations

import asyncio
import contextlib

import httpx

from scripts.scrape_source import BASE_URL


async def fetch_text_with_status(
    client: httpx.AsyncClient, url: str, sem: asyncio.Semaphore, retries: int = 3
) -> tuple[str | None, int | None, str | None]:
    """Fetch URL text and return (text, status_code, error_reason)."""
    last_status: int | None = None
    last_reason: str | None = None
    for attempt in range(retries):
        delay = 0.5 * (2**attempt)
        try:
            async with sem:
                resp = await client.get(url)
            last_status = resp.status_code
            if resp.status_code == 200:
                return resp.text, 200, None
            if resp.status_code == 404:
                return None, 404, "http_404"
            if resp.status_code == 429 or resp.status_code >= 500:
                last_reason = f"http_{resp.status_code}"
                retry_after = resp.headers.get("Retry-After")
                if retry_after:
                    with contextlib.suppress(ValueError):
                        delay = min(float(retry_after), 10.0)
            else:
                return None, resp.status_code, f"http_{resp.status_code}"
        except httpx.TimeoutException:
            last_status = None
            last_reason = "timeout"
        except Exception as exc:
            last_status = None
            last_reason = type(exc).__name__
        if attempt + 1 < retries:
            await asyncio.sleep(delay)
    return None, last_status, last_reason or "unknown_error"


async def fetch_text(
    client: httpx.AsyncClient, url: str, sem: asyncio.Semaphore, retries: int = 3
) -> str | None:
    text, _, _ = await fetch_text_with_status(client, url, sem, retries=retries)
    return text


async def post_home_section(
    client: httpx.AsyncClient,
    section: str,
    csrf: str | None,
    sem: asyncio.Semaphore,
) -> str | None:
    if not csrf:
        return None
    for attempt in range(2):
        try:
            async with sem:
                resp = await client.post(
                    f"{BASE_URL}/home/section/{section}",
                    data={"_token": csrf},
                    headers={"X-Requested-With": "XMLHttpRequest", "Referer": f"{BASE_URL}/"},
                )
            if resp.status_code == 200 and resp.text:
                return resp.text
        except Exception:
            pass
        await asyncio.sleep(0.4 * (attempt + 1))
    return None
