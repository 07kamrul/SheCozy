# SheCozy backend

FastAPI + SQLAlchemy (async) + PostgreSQL API powering the SheCozy storefront, admin and (future) Flutter app.

## Local setup

```bash
# 1. Postgres 16 running locally (any host/port; see SC_DATABASE_URL below)
# 2. Install (uses uv; any pip workflow works too)
uv sync --link-mode=copy          # venv at .venv or $UV_PROJECT_ENVIRONMENT
# 3. Configure
cp .env.example .env              # fill SC_DATABASE_URL and JWT_SECRET
# 4. Schema + seed data
alembic upgrade head
python -m app.seed                # idempotent: roles, BD locations, demo catalog, super admin
# 5. Run
uvicorn app.main:create_app --factory --reload
# Swagger UI: http://localhost:8000/api/docs
```

Set `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` before seeding to create the super admin. Without them no admin is
created. Older versions created one (`admin@shecozy.com.bd`) with a published password. If that password was never changed,
seeding blocks that account as soon as these settings provide a replacement, which may use the same email address.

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

## Response cache

Public storefront GETs (home, categories, brands, products, collections, pages, FAQs, blog, settings) are served from
memory as ready-made JSON. Cart, checkout, account and admin responses never are.

| Data | Fresh | Then served while refreshing |
|---|---|---|
| Products, lists, related, collections, home | 60 s | 4 more min |
| Categories, brands, pages, FAQs, blog, settings | 10 min | 1 more hour |

- **Admin edits show immediately.** Any new code that changes public data must call `invalidate_catalog_cache()` or
  `invalidate_content_cache()` *after* `db.commit()`; `crud_router` takes it as `on_change=`.
- Prices never outlive a campaign: entries expire when the next campaign or banner starts or ends.
- Restocks (adjustments, received purchase orders, returns, cancellations) show immediately. Sales don't clear the
  cache, so a sold-out item can look available for up to 5 minutes; cart and checkout always check the database.
- With `SC_REDIS_URL`, all API processes see an edit within about a second. Without it, a separate process (such as the
  startup catalog import) can't clear the API's memory, so its changes appear as entries expire. Changes made
  directly in SQL behave the same way in both setups.
- `SC_RESPONSE_CACHE_MAX_MB` (default 64, per process) limits memory; `0` turns the cache off.
- Responses carry `X-Cache: hit | stale | miss`. Measure with `python -m scripts.bench_api --base-url http://localhost:8000`.

## Layout

- `app/core/` — config, db, security, errors, responses, rate limit, cache, response cache, storage, audit, crud helpers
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
