"""Test fixtures: real Postgres test DB, schema reset per session, table truncation per test."""

import os

os.environ.setdefault("SC_ENV", "test")
os.environ.setdefault("SC_OTP_DEBUG", "true")
os.environ.setdefault(
    "SC_DATABASE_URL", "postgresql+psycopg://postgres@/shecozy_test?host=/tmp&port=5433"
)
os.environ.setdefault("SC_MEDIA_ROOT", "/tmp/shecozy-test-media")

from collections.abc import AsyncIterator  # noqa: E402

import pytest  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402
from sqlalchemy import text  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: E402

from app.core.cache import MemoryCache, cache  # noqa: E402
from app.core.db import SessionFactory, engine  # noqa: E402
from app.core.response_cache import response_cache  # noqa: E402
from app.core.tasks import drain  # noqa: E402
from app.main import app  # noqa: E402
from app.models_registry import Base  # noqa: E402
from app.modules.catalog.views import view_counter  # noqa: E402
from app.modules.notifications.providers import SENT_MESSAGES  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
async def _schema() -> AsyncIterator[None]:
    async with engine.begin() as conn:
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS citext"))
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS pg_trgm"))
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    yield
    await engine.dispose()


@pytest.fixture(autouse=True)
async def _clean() -> AsyncIterator[None]:
    yield
    await drain()
    tables = ", ".join(f'"{t.name}"' for t in Base.metadata.sorted_tables)
    async with engine.begin() as conn:
        await conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
    if isinstance(cache, MemoryCache):
        cache.clear()
    response_cache.clear()
    view_counter.clear()
    SENT_MESSAGES.clear()


@pytest.fixture
async def db() -> AsyncIterator[AsyncSession]:
    async with SessionFactory() as session:
        yield session


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
