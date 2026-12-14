"""Celery worker entrypoint. Only used when SC_REDIS_URL is set; otherwise tasks run in-process.

Run: celery -A app.workers.celery_app worker -l info
"""

import asyncio

from celery import Celery
from kombu import Queue

from app import api  # noqa: F401 - imports every module so all @task registrations run
from app.core import tasks as task_registry
from app.core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "shecozy",
    broker=settings.redis_url or "redis://localhost:6379/0",
    backend=settings.redis_url or "redis://localhost:6379/0",
)
celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    task_queues=[Queue("shecozy")],
    task_default_queue="shecozy",
    task_routes={"shecozy.run": {"queue": "shecozy"}},
    beat_schedule={
        "expire-unpaid-orders": {
            "task": "shecozy.run",
            "schedule": 300.0,
            "kwargs": {"name": "payments.expire_unpaid"},
        },
    },
    timezone="Asia/Dhaka",
)


@celery_app.task(name="shecozy.run")
def run(name: str, **kwargs) -> dict:
    """Generic bridge: executes a registered in-app task by name."""
    try:
        task_fn = task_registry.get_task(name)
    except KeyError:
        return {"ok": False, "error": f"unknown task {name}"}
    result = asyncio.run(task_fn(**kwargs))
    return {"ok": True, "result": result}
