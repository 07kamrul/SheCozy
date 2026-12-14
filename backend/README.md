# SheCozy backend

FastAPI + SQLAlchemy (async) + PostgreSQL API powering the SheCozy storefront, admin and (future) Flutter app.

## Local setup

```bash
# 1. Postgres 16 running locally (any host/port; see SC_DATABASE_URL below)
# 2. Install (uses uv; any pip workflow works too)
uv sync --link-mode=copy          # venv at .venv or $UV_PROJECT_ENVIRONMENT
# 3. Configure
cp .env.example .env              # fill SC_DATABASE_URL and SC_JWT_SECRET
# 4. Schema + seed data
alembic upgrade head
python -m app.seed                # idempotent: roles, BD locations, demo catalog, super admin
# 5. Run
uvicorn app.main:create_app --factory --reload
# Swagger UI: http://localhost:8000/api/docs
```

Default super admin after seeding: phone `+8801700000000`, password `ChangeMe!2026` — **reset immediately**.

## Tests

```bash
SC_ENV=test pytest -q                       # needs a postgres DB reachable at SC_DATABASE_URL
SC_ENV=test pytest -q --cov=app --cov-report=term
```

The test suite creates its schema at session start (adds `citext`/`pg_trgm`) and truncates tables between tests. Don't run two pytest processes against the same test database — the per-test TRUNCATE collides with open sessions.

## Background tasks

Without `SC_REDIS_URL`, tasks run in-process after the response (same behavior, no durability). With Redis configured, `enqueue` sends to Celery:

```bash
celery -A app.workers.celery_app worker -l info
```

Beat schedule expires unpaid orders every 5 minutes.

## Layout

- `app/core/` — config, db, security, errors, responses, rate limit, cache, storage, audit, crud helpers
- `app/modules/<domain>/` — `models.py`, `schemas.py`, `service.py`, `router.py` per domain
- `app/api.py` — mounts all routers under `/api/v1`
- `alembic/` — migrations (`alembic revision --autogenerate -m "..."`)
- `tests/` — pytest + httpx ASGI tests, factories in `tests/factories.py`

## Key business rules

- BD phones normalized to `+8801XXXXXXXXX`; order codes `SC{100000+id}`.
- Stock reserved at placement, deducted on ship, released on cancel, restocked on return.
- High-risk COD orders auto-hold; COD ≥ ৳3000 requires checkout OTP.
- Payment callbacks are idempotent; Idempotency-Key supported on order placement.
- Discreet wording in all customer-facing messages; invoice lines show SKU/option only.
