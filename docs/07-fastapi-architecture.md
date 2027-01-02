# 07 — FastAPI Backend Architecture

## 1. Stack
| Concern | Choice |
|---|---|
| Runtime | Python 3.12+, FastAPI, Uvicorn (Gunicorn-managed workers in prod) |
| ORM / DB | SQLAlchemy 2.0 async + `asyncpg`; Alembic migrations |
| Validation | Pydantic v2 (+ `pydantic-settings` for env config) |
| Auth | PyJWT (EdDSA/RS256), `argon2-cffi`, OTP via Redis |
| Background | Celery 5 + Redis broker; Celery beat for schedules |
| Cache / rate limit | Redis; `slowapi` or custom token-bucket middleware |
| Storage | S3-compatible (boto3/aioboto3); MinIO locally |
| Images | Pillow / pyvips; `open_clip` + `pgvector` (Phase 4) |
| HTTP clients | `httpx` (async) with retries (tenacity) for providers |
| Logging / errors | `structlog`, Sentry SDK, Prometheus instrumentator |
| Quality | `ruff` (lint+format), `mypy --strict` on domain/services, `pytest`, `pytest-asyncio`, `testcontainers` |
| Package mgmt | `uv` |

## 2. Layering (Clean Architecture, pragmatic)

```
HTTP (routers)  →  Services (use cases, business rules)  →  Repositories (SQLAlchemy)  →  DB
      │                     │                                    
  Pydantic schemas     Domain models/value objects, domain events, provider ports (interfaces)
                            │
                      Adapters (bKash, SSLCommerz, Steadfast, SMS…) implement ports
```
- **Routers** handle only parsing, auth dependencies and response mapping. No business logic.
- **Services** own transactions (unit of work), invariants and events.
- **Repositories** return ORM entities or DTOs. Callers never see the session.
- **Ports & adapters** sit around every external provider, so tests use fakes.

## 3. Project layout (feature-based)

```
backend/
├── pyproject.toml   uv.lock   alembic.ini   Dockerfile
├── alembic/versions/
├── app/
│   ├── main.py                    # create_app(): routers, middleware, exception handlers, lifespan
│   ├── core/
│   │   ├── config.py              # Settings (pydantic-settings), validated at startup
│   │   ├── db.py                  # async engine, session factory, UnitOfWork
│   │   ├── security.py            # jwt, hashing, otp
│   │   ├── deps.py                # get_db, current_user, require_permissions(...)
│   │   ├── errors.py              # AppError hierarchy → error envelope
│   │   ├── events.py              # in-process event bus + outbox writer
│   │   ├── pagination.py  logging.py  rate_limit.py  storage.py
│   ├── modules/
│   │   ├── auth/        (router.py, schemas.py, service.py, repository.py, models.py)
│   │   ├── users/       customers + staff + rbac
│   │   ├── catalog/     categories, brands, attributes, products, variants, size charts, media
│   │   ├── inventory/   warehouses, levels, movements, adjustments, stock alerts
│   │   ├── purchasing/  suppliers, purchase orders, goods receipts
│   │   ├── cart/
│   │   ├── promotions/  coupons, campaigns/flash deals, banners
│   │   ├── orders/      orders, status machine, risk scoring
│   │   ├── payments/    service + providers/{cod,bkash,sslcommerz,nagad}.py
│   │   ├── shipping/    zones, fees, providers/{steadfast,pathao,redx}.py, webhooks
│   │   ├── returns/     RMA, refunds
│   │   ├── reviews/     reviews, product questions
│   │   ├── content/     blog, pages, faqs, menus, home layout, settings
│   │   ├── notifications/ templates, channels/{sms,email,push,inapp}.py
│   │   ├── search/      text (pg_trgm/FTS) + image (pgvector)
│   │   ├── reports/     SQL views, exports (CSV/XLSX)
│   │   └── affiliates/  (Phase 4)
│   ├── api/v1.py                  # mounts storefront + admin routers
│   └── workers/
│       ├── celery_app.py
│       └── tasks/ (notifications, shipping, media, embeddings, reports, outbox, cleanup)
└── tests/
    ├── unit/   (services with fake repos/adapters)
    ├── integration/ (API + real Postgres via testcontainers)
    └── contract/  (provider adapters against recorded sandbox responses)
```

## 4. API conventions
- Base path `/api/v1`. Storefront endpoints are public or customer-scoped. Admin endpoints live under `/api/v1/admin/*` and need a staff token and permissions.
- **Response envelope:**
  ```json
  { "success": true, "data": { ... }, "error": null, "meta": { "page": 1, "limit": 24, "total": 312 } }
  ```
  Errors: `{ "success": false, "data": null, "error": { "code": "OUT_OF_STOCK", "message": "…", "message_bn": "…", "details": {...} } }`
- **Languages:** a text that customers read comes twice, in English (`name_en`, `title`, `message`) and in Bangla (`name_bn`, `title_bn`, `message_bn`). The Bangla one is null when nobody wrote it, and the client then shows the English one. The client chooses; `Accept-Language` is not read, so cached responses serve both languages. Error texts are in `app/core/error_texts.py`.
- **HTTP codes:** 200/201/204, 400 validation, 401, 403, 404, 409 conflict (stock, duplicate), 422 (Pydantic), 429, 5xx.
- **Pagination:** `?page=&limit=` (max 100) for admin; cursor-based for infinite scroll in the app.
- **Filtering:** `?filter[status]=confirmed&sort=-created_at`.
- **Idempotency:** `Idempotency-Key` header on `POST /orders` and payment initiation. The response is stored in Redis for 24h.
- **OpenAPI:** auto docs at `/api/docs` (disabled or protected in prod). The spec is exported in CI so the Angular and Dart clients can be generated from it.
- **Money:** `Decimal` serialized as strings ("1250.00") to avoid float errors. Currency is fixed to BDT.

## 5. Error handling
- `AppError(code, message, status, details)`, with subclasses `NotFound`, `Conflict`, `Forbidden`, `ValidationFailed`, `ProviderError`.
- A global handler maps errors to the envelope and logs 5xx with full context (but no PII) to Sentry.
- Provider calls get timeouts (10 s), up to 3 retries for idempotent calls, and a circuit breaker. Failures turn into a clear domain error, such as "bKash is temporarily unavailable, please choose COD".

## 6. Security checklist
- All input goes through Pydantic schemas with strict types and length limits. Phones are normalized to E.164 (`+8801…`).
- SQL only through the ORM or bound parameters.
- HTML (blog/product descriptions) is sanitized with `nh3` on write.
- CORS allows only our origins. The storefront uses cookie + double-submit CSRF token for refresh calls.
- Rate limits:
  - OTP send: 3 per 10 min per phone, 20 per hour per IP
  - login: 10 per 10 min per phone or email, 100 per 10 min per IP
  - SMS code checks: 5 per code, 100 per 10 min per IP
  - order placement: 5 per hour per phone
  - image search: 10 per minute per IP.
- Webhooks: verify the signature or IP allowlist, then **re-query the provider** before changing any state.
- Secrets live only in env/secret manager. App startup fails if a required one is missing.
- Staff actions are written to `audit_logs` (who, what, before/after diff).
- Dependency scanning (`pip-audit`), container scanning (Trivy) in CI.

## 7. Background jobs (Celery beat schedule)
| Job | Schedule |
|---|---|
| Release expired prepaid reservations | every 5 min |
| Poll courier statuses (for couriers without webhooks) | every 30 min |
| Outbox dispatcher | every 10 s (or LISTEN/NOTIFY) |
| Low-stock digest to admin | daily 9 AM |
| Back-in-stock notifications | on stock increase event |
| Refresh report materialized views | nightly 2 AM |
| Payment reconciliation | nightly |
| Abandoned-cart reminder (opt-in) | hourly |
| Sitemap regeneration | nightly + on publish |
| DB backup verification | weekly restore test |
