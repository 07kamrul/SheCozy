# AGENTS.md — SheCozy Monorepo Engineering Guide

This file is the root instruction manual for AI coding agents working in **SheCozy**, a Bangladesh-focused full-stack D2C e-commerce platform (BDT `৳`, women's lingerie, nightwear, and shapewear with discreet delivery).

All detailed, file-scoped coding and security standards live in [`rules/`](./rules/README.md). **Always read the matching `rules/*.mdc` files before modifying code in that area.**

---

## 1. Monorepo Layout & Tech Stack

| Directory | Surface | Stack & Key Tooling |
| :--- | :--- | :--- |
| `backend/` | REST API & Workers (`shecozy-api`) | Python 3.12+, FastAPI `>=0.115`, SQLAlchemy 2.0 (async), PostgreSQL 16 (`psycopg`), Alembic, Pydantic v2, Redis 7, Celery 5, `argon2-cffi`, `nh3`, `structlog`, Pytest, Ruff, Mypy, `uv` (`uv.lock`) |
| `web/projects/storefront/` | Public Storefront (SSR + PWA) | Angular 22, TypeScript 6, Express 5 SSR, Tailwind CSS v4 (`@tailwindcss/postcss`), Angular Service Worker (`ngsw-config.json`), Vitest 5 (`sc-` selector prefix) |
| `web/projects/admin/` | Staff Admin Dashboard (SPA) | Angular 22, TypeScript 6, Tailwind CSS v4, served at `/admin` by the storefront's Express server (`web/projects/storefront/src/admin-site.ts`), Vitest 5 (`sca-` selector prefix) |
| `mobile/` | Mobile App (`shecozy_app`) | Flutter, Dart `^3.14.0`, `flutter_bloc ^9`, `equatable`, `http`, `cached_network_image`, `shared_preferences`, `flutter_lints ^6`, `flutter_test` |
| `infra/` | Containers & Ops Scripts | Docker Compose (`infra/docker-compose.yml`), `infra/.env.example`, `infra/smoke.sh`, `infra/catalog_check.sh` |
| `.github/workflows/` | CI/CD Pipelines | GitHub Actions (`backend.yml`: Ruff, Pytest ≥80% coverage, full Docker Compose deploy rehearsal) |
| `docs/` | Specs & Runbooks | Architecture (`05`–`11`), catalog import runbook (`15-catalog-import-runbook.md`), `docs/openapi.json` |
| `rules/` | Modular AI Rule Suite | 17 scoped `.mdc` rule files covering architecture, stack conventions, testing, and security |

---

## 2. Rule Index (`rules/*.mdc`)

Read global rules for every task, plus the area-specific rules matching the files you touch:

| When Touching | Read These Rule Files First |
| :--- | :--- |
| **Any file (Global)** | `rules/00-shecozy-architecture.mdc`, `rules/01-security-and-auth.mdc`, `rules/02-git-and-workflow.mdc` |
| `backend/**/*.py` | `rules/10-python-fastapi.mdc`, `rules/50-security-api-backend.mdc` |
| `backend/app/**/*.py`, `backend/alembic/**/*` | `rules/11-database-sqlalchemy-postgres.mdc` |
| `backend/app/workers/**`, `cache*`, `response_cache.py`, `rate_limit.py`, `tasks.py` | `rules/12-redis-and-celery.mdc` |
| `backend/tests/**/*.py` | `rules/13-backend-testing-pytest.mdc` |
| `web/projects/**/*.ts`, `web/projects/**/*.html` | `rules/20-angular-typescript.mdc`, `rules/51-security-web-frontend.mdc` |
| `web/projects/**/*.html`, `web/projects/**/*.css` | `rules/21-tailwind-css-styling.mdc` |
| `web/projects/**/*.spec.ts`, `**/test-setup.ts` | `rules/22-web-testing-vitest.mdc` |
| `mobile/lib/**/*.dart`, `mobile/android/**`, `mobile/ios/**` | `rules/30-flutter-dart-bloc.mdc`, `rules/52-security-mobile-flutter.mdc` |
| `mobile/test/**/*.dart` | `rules/31-mobile-testing-flutter.mdc` |
| `**/Dockerfile*`, `infra/**`, `.github/workflows/**`, `web/nginx-*.conf`, `backend/entrypoint.sh`, `backend/nixpacks.toml`, manifests/lockfiles | `rules/40-docker-devops-ci.mdc`, `rules/53-security-supply-chain-infra.mdc` |

---

## 3. Core Domain Invariants (Never Violate)

1. **Currency & Money (BDT `৳`)**: Never use IEEE-754 floating-point math for money. Store all prices, discounts, shipping fees, and totals as `Numeric(12, 2)` / `Decimal` on the backend and serialize amounts as strings (e.g., `"1250.00"`).
2. **Bangladesh Phone Normalization**: Normalize BD phone numbers to E.164 (`+8801XXXXXXXXX`, ASCII digits only) at API boundaries using `normalize_phone()`.
3. **API Contracts & Envelopes**:
   - Storefront routes live under `/api/v1/*`; staff/admin routes live under `/api/v1/admin/*`.
   - Use the established response and error envelopes (`success`, `data`, `error`, `meta`) in `backend/app/core/responses.py` and `backend/app/core/errors.py`.
   - Keep `docs/openapi.json`, web API clients, and mobile models in sync whenever contracts change.
4. **Order, Stock & Privacy Rules**:
   - Order codes follow `SC{100000+id}`. Reserve stock at placement, deduct on ship, release on cancel, restock on return.
   - High-risk COD orders auto-hold; COD ≥ ৳3000 requires checkout OTP.
   - Customer-facing messages, notifications, and shipping labels/invoices must use discreet wording (invoice lines show SKU/option only).
5. **Catalog Sync Safety**: Any scraped or copied catalog loaded via `SC_CATALOG_SYNC_ON_START` or `backend/scripts/` MUST arrive as `draft` (never auto-published) and comply with `docs/15-catalog-import-runbook.md` and `infra/catalog_check.sh`.
6. **Idempotency**: Order placement (`Idempotency-Key`), payment initiation/callbacks, courier webhooks, and catalog sync must be safely retryable without duplicate side effects.
7. **Response Cache Invalidation**: Any backend mutation changing public storefront catalog/content data must call `invalidate_catalog_cache()` or `invalidate_content_cache()` **after** `db.commit()`.

---

## 4. Non-Negotiable Security Baselines (OWASP-Aligned)

- **Zero-Trust Auth, RBAC & IDOR**: Enforce authentication, RBAC permissions (`backend/app/core/deps.py`), and explicit resource ownership checks (`resource.user_id == current_user.id` or verified staff permission) strictly server-side. Never bind raw request bodies to ORM models; allowlist fields via Pydantic v2 schemas.
- **Cryptography & Tokens**:
  - Passwords: `argon2-cffi` exclusively (`hash_password`, `verify_password`).
  - CSPRNG: `secrets` module + `hmac.compare_digest` for OTPs, refresh tokens, CSRF tokens, and webhook secrets (never `random` or `==`/`!=`).
  - JWT: Enforce `issuer="shecozy-api"`, explicit `audience` (`"staff"` vs `"customer"`), and pinned `algorithms=[settings.jwt_algorithm]`. Store only SHA-256 hashes of rotating opaque refresh tokens.
- **Injection, Uploads & Webhooks**:
  - SQL: SQLAlchemy 2.0 ORM queries or bound parameters only — never interpolate untrusted input into raw SQL.
  - XSS/HTML: Sanitize all rich-text fields (products, blog, CMS pages, FAQs) on write via `nh3`.
  - Uploads: Enforce `MAX_UPLOAD_MB` *before* buffering/writing to memory or disk, verify images with Pillow, and generate server-controlled storage paths.
  - Proxy Trust & Rate Limits: Always derive client IP via `client_ip(request)` (right-to-left `X-Forwarded-For` trusting only `SC_TRUSTED_PROXIES`). Rate-limit auth, OTP, checkout, tracking, forms, and image search.
  - Webhooks & SSRF: Verify webhook signatures with `hmac.compare_digest`, then re-query the upstream payment/courier provider API before mutating order/payment/shipment state. Never pass unvalidated user URLs to `httpx`.
  - Audit Trail: Record sensitive admin mutations via `backend/app/core/audit.py`.
- **Secrets & Privacy Hygiene**: Never hardcode or commit real secrets, `.env` files, or `*.pem`/`*.key` files. Never log passwords, JWTs, refresh tokens, OTPs, payment details, or raw phone/address PII (`mask_phone()` where needed). Never expose stack traces, SQL, or paths to clients.

---

## 5. Stack-Specific Conventions

### Backend (`backend/`)
- Follow clean layering: thin routers (`Depends(...)`, envelopes) → services (business rules, transactions) → Pydantic v2 schemas (`ConfigDict(from_attributes=True)`).
- Use Python 3.12 type hints (`list[str]`, `str | None`), `async def` for async I/O (never block the event loop), explicit `httpx` timeouts, and FastAPI `lifespan` context manager.
- Use SQLAlchemy 2.0 (`select()`, `Mapped[]`, `mapped_column()`), eager loading (`selectinload`/`joinedload`) to prevent N+1s, `with_for_update()` for stock/coupon/order-state concurrency, and register models in `backend/app/models_registry.py`.
- Schema changes require reversible Alembic revisions (`upgrade()` + `downgrade()`) keeping `tests/test_schema_sync.py` green.
- Redis keys must be colon-namespaced (`sc:cache:*`, `sc:ratelimit:*`, etc.) with mandatory TTLs, incremental `SCAN` (never `KEYS *`), and graceful degradation for non-critical read caches.
- Celery tasks must accept primitive/JSON-serializable payloads only, be idempotent, define explicit time limits and bounded backoff retries, isolate DB sessions per task, and log via `structlog`/Sentry.

### Web (`web/projects/storefront` & `web/projects/admin`)
- Keep `storefront` (`sc-`) and `admin` (`sca-`) strictly isolated — never leak admin code, permissions, or endpoints into `storefront`.
- Angular 22 standalone components only, `ChangeDetectionStrategy.OnPush`, Signals first (`signal`, `computed`, `input`, `output`), `inject()` DI, modern control flow (`@if`, `@for` with `track`, `@switch`, `@defer`), `takeUntilDestroyed()` for manual subscriptions, typed Reactive Forms, strict TypeScript 6 (no `any`, `enum`, or `var`).
- Guard all browser globals (`window`, `document`, `localStorage`) with `isPlatformBrowser(inject(PLATFORM_ID))` or `afterNextRender()` for SSR safety, and keep Express SSR (`server.ts`) free of per-request module-level state.
- **PWA (`ngsw-config.json`)**: Never cache authenticated user, cart, checkout, order, or account API responses.
- **Web Security & Headers**: Pair `target="_blank"` with `rel="noopener noreferrer"`; enforce HttpOnly/Secure/SameSite cookies + double-submit CSRF; clear auth state and redirect to login on 401 refresh failure; set `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, CSP (no `unsafe-eval`), and `X-Robots-Tag: noindex, nofollow` on admin.
- **Styling & A11y**: Tailwind CSS v4 utilities directly in templates (respect 4kB/8kB component style and 500kB/1MB initial bundle budgets), reuse self-hosted fonts (`Plus Jakarta Sans`, `Noto Sans Bengali`, `cozy-display`, `taka`), WCAG AA contrast, semantic HTML, keyboard focus rings, and `alt` attributes on images.

### Mobile (`mobile/`)
- Follow feature-first architecture (`lib/app`, `lib/core`, `lib/data`, `lib/features/<feature>`).
- Use `Bloc` for multi-step event flows (`AuthBloc`, `CartBloc`) and `Cubit` for screen state; extend `Equatable` on all events/states.
- Use `const` constructors, lazy list builders (`ListView.builder`/`Sliver*`), `cached_network_image`, proper controller disposal, and `if (!context.mounted) return;` after `await`.
- Enforce HTTPS-only in release builds (no `usesCleartextTraffic` / `NSAllowsArbitraryLoads`), no embedded secrets, clear session/profile/checkout storage on logout or account deletion, guard debug logs with `kDebugMode` (never log tokens/OTPs/PII), validate `https://` + domain allowlists for payment WebViews/`url_launcher`, validate deep links, and adhere to Play/App Store policies (non-explicit imagery, in-app account deletion, Sign in with Apple when offering third-party social login on iOS).

### Infrastructure, Docker & CI (`infra/`, `.github/`)
- Use multi-stage Dockerfiles, pinned base image versions (never `:latest`), dependency-manifest-first layer caching, non-root runtime users, JSON-array `CMD`/`ENTRYPOINT`, and tight `.dockerignore` files.
- In `infra/docker-compose.yml`: declare healthchecks on dependencies, inject secrets with `${VAR:?message}` + separate `PGPASSWORD`, bind internal ports to `127.0.0.1` (never expose Postgres `5432` or Redis `6379`).
- Shell scripts: `#!/usr/bin/env sh` + `set -eu` (or `#!/usr/bin/env bash` + `set -euo pipefail`), quote `"$VAR"`, keep startup/sync scripts idempotent, and never echo secrets.
- Commit and maintain all lockfiles (`backend/uv.lock`, `web/package-lock.json`, `mobile/pubspec.lock`) and use least-privilege `permissions:` in GitHub Actions.

---

## 6. Verification & Quality Gates

Run the relevant checks for every area you touch before finishing or opening a PR:

### Backend (`cd backend`)
```bash
ruff check app tests
mypy app
SC_ENV=test pytest -q --cov=app --cov-report=term --cov-fail-under=80
```

### Web (`cd web`)
```bash
npm run build -- storefront
npm run build -- admin
npx ng test storefront --watch=false
npx ng test admin --watch=false
```

### Mobile (`cd mobile`)
```bash
flutter analyze
flutter test
```

### Infrastructure (`repo root`)
```bash
docker compose -f infra/docker-compose.yml config
```

---

## 7. Git & PR Hygiene

- **Conventional Commits**: `<type>(<scope>): <concise imperative summary>`
  - Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `ci`
  - Scopes: `backend`, `storefront`, `admin`, `mobile`, `infra`, `catalog`, `orders`, `payments`, `auth`, `rules`
- Keep commits atomic and scoped to one logical change.
- Never commit `.env` files, private keys (`*.pem`, `*.key`), or build/test artifacts (`dist/`, `.angular/`, `__pycache__/`, `.coverage`, `.pytest_cache/`, `node_modules/`).
- Preserve CI deploy-rehearsal invariants in `.github/workflows/backend.yml` (special-char `PGPASSWORD`, scraped catalog strictly `draft` and non-duplicated across container recreations).
