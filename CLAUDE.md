# CLAUDE.md

@AGENTS.md

## Claude Code Operating Instructions

This repository uses modular AI coding and security rules under `rules/*.mdc`. Before editing files in any surface, read the corresponding rule files in full so every change complies with SheCozy's architecture, security, and testing standards.

### Scoped Rule Loading Map
- **Always apply**: `@rules/00-shecozy-architecture.mdc`, `@rules/01-security-and-auth.mdc`, `@rules/02-git-and-workflow.mdc`
- **Backend (`backend/`)**: `@rules/10-python-fastapi.mdc`, `@rules/11-database-sqlalchemy-postgres.mdc`, `@rules/12-redis-and-celery.mdc`, `@rules/13-backend-testing-pytest.mdc`, `@rules/50-security-api-backend.mdc`
- **Web (`web/projects/storefront`, `web/projects/admin`)**: `@rules/20-angular-typescript.mdc`, `@rules/21-tailwind-css-styling.mdc`, `@rules/22-web-testing-vitest.mdc`, `@rules/51-security-web-frontend.mdc`
- **Mobile (`mobile/`)**: `@rules/30-flutter-dart-bloc.mdc`, `@rules/31-mobile-testing-flutter.mdc`, `@rules/52-security-mobile-flutter.mdc`
- **Infra, Docker & CI (`infra/`, `.github/`, `Dockerfile*`, `nginx-admin.conf`)**: `@rules/40-docker-devops-ci.mdc`, `@rules/53-security-supply-chain-infra.mdc`

### Quick Verification Commands
- **Backend** (from `backend/`):
  - Lint & types: `ruff check app tests && mypy app`
  - Tests & coverage gate (≥80%, requires test Postgres): `SC_ENV=test pytest -q --cov=app --cov-report=term --cov-fail-under=80`
  - Migrations: `alembic upgrade head` / `alembic revision --autogenerate -m "<msg>"`
- **Web** (from `web/`):
  - Build both apps: `npx ng build storefront && npx ng build admin`
  - Unit tests (Vitest): `npx ng test storefront --watch=false && npx ng test admin --watch=false`
- **Mobile** (from `mobile/`):
  - Analyze & test: `flutter analyze && flutter test`
- **Infra** (from repo root):
  - Compose validation: `docker compose -f infra/docker-compose.yml config`

### Hard Guardrails
- **Never** use floating-point math for BDT (`৳`) money; use `Decimal` / `Numeric(12, 2)` and serialize as strings.
- **Never** auto-publish scraped or copied catalog items (`SC_CATALOG_SYNC_ON_START` and `backend/scripts/` must stay `draft` per `docs/15-catalog-import-runbook.md`).
- **Never** rely solely on frontend guards for auth/RBAC; enforce auth, permissions, and IDOR ownership checks on the FastAPI backend (`backend/app/core/deps.py`).
- **Never** import `admin` code into `storefront` or expose staff endpoints/URLs in public bundles.
- **Never** cache authenticated user, cart, checkout, order, or account API endpoints in `web/projects/storefront/ngsw-config.json`.
- **Never** read or commit real `.env` secrets, private keys (`*.pem`, `*.key`), or build/cache artifacts (`__pycache__/`, `.coverage`, `dist/`, `node_modules/`).
- **Never** alter database schema without a reversible Alembic migration and verifying `backend/tests/test_schema_sync.py`.
- **Always** call `invalidate_catalog_cache()` or `invalidate_content_cache()` after `db.commit()` when mutating public storefront data, and record sensitive admin mutations via `backend/app/core/audit.py`.

### Reference Documentation
- System architecture: `docs/05-system-architecture.md`
- Database schema & ER: `docs/09-database-schema.md`
- API specification: `docs/10-api-endpoints.md` and `docs/openapi.json`
- Admin dashboard spec: `docs/11-admin-dashboard.md`
- Copied catalog safety runbook: `docs/15-catalog-import-runbook.md`
