"""The Celery worker runs the same registered tasks that run in-process when there is no Redis."""

from app.core import tasks
from app.workers.celery_app import run


def test_worker_runs_a_registered_task_with_its_arguments(monkeypatch):
    received: list[dict[str, object]] = []

    async def remember(**kwargs: object) -> None:
        received.append(kwargs)

    monkeypatch.setitem(tasks._REGISTRY, "test.remember", remember)

    answer = run("test.remember", order_id=7)

    assert received == [{"order_id": 7}]
    assert answer == {"ok": True, "result": None}


def test_worker_reports_an_unknown_task_instead_of_failing():
    assert run("test.nobody") == {"ok": False, "error": "unknown task test.nobody"}
