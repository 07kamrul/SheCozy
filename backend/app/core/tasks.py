"""Background task dispatch.

With Redis configured, tasks are sent to Celery. Without it (local/test) they run in-process
after the response via an asyncio task, so behavior is identical minus durability.
"""

import asyncio
from collections.abc import Awaitable, Callable
from typing import Any

import structlog

from app.core.config import get_settings

log = structlog.get_logger()
_REGISTRY: dict[str, Callable[..., Awaitable[None]]] = {}
_pending: set[asyncio.Task[None]] = set()


def task(name: str) -> Callable[[Callable[..., Awaitable[None]]], Callable[..., Awaitable[None]]]:
    def _register(fn: Callable[..., Awaitable[None]]) -> Callable[..., Awaitable[None]]:
        _REGISTRY[name] = fn
        return fn

    return _register


def get_task(name: str) -> Callable[..., Awaitable[None]]:
    return _REGISTRY[name]


async def _run_safely(name: str, kwargs: dict[str, Any]) -> None:
    try:
        await _REGISTRY[name](**kwargs)
    except Exception:
        log.exception("task_failed", task=name)


def enqueue(name: str, **kwargs: Any) -> None:
    if name not in _REGISTRY:
        log.warning("task_not_registered", task=name)
        return
    settings = get_settings()
    if settings.redis_url and settings.env != "test":
        from app.workers.celery_app import celery_app

        celery_app.send_task("shecozy.run", args=[name], kwargs=kwargs)
        return
    t = asyncio.get_event_loop().create_task(_run_safely(name, kwargs))
    _pending.add(t)
    t.add_done_callback(_pending.discard)


async def drain() -> None:
    """Wait for in-process tasks (used by tests)."""
    while _pending:
        await asyncio.gather(*list(_pending), return_exceptions=True)
