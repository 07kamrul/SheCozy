# SheCozy AI Coding Rules (`cursorrules.org` Suite)

This directory contains modular, production-grade AI coding rules adapted from [cursorrules.org](https://cursorrules.org/) and tailored specifically to the **SheCozy** full-stack e-commerce monorepo (`backend/`, `web/`, `mobile/`, `infra/`, and `.github/`).

## Rule Index

| File | `cursorrules.org` Category | Scope (`globs`) | `alwaysApply` | Target Area |
| :--- | :--- | :--- | :---: | :--- |
| [00-shecozy-architecture.mdc](./00-shecozy-architecture.mdc) | Clean Code & Architecture | Global | `true` | Whole monorepo |
| [01-security-and-auth.mdc](./01-security-and-auth.mdc) | Security & Auth | Global | `true` | Whole monorepo |
| [02-git-and-workflow.mdc](./02-git-and-workflow.mdc) | Tools & Git Conventions | Global | `true` | Git, PRs & CI |
| [10-python-fastapi.mdc](./10-python-fastapi.mdc) | Language & Backend | `backend/**/*.py` | `false` | FastAPI API & Pydantic v2 |
| [11-database-sqlalchemy-postgres.mdc](./11-database-sqlalchemy-postgres.mdc) | Database & ORM | `backend/app/**/*.py`, `backend/alembic/**/*` | `false` | SQLAlchemy 2.0, PostgreSQL 16, Alembic |
| [12-redis-and-celery.mdc](./12-redis-and-celery.mdc) | Caching & Workers | `backend/app/workers/**/*.py`, `backend/app/core/cache*.py`, `backend/app/core/response_cache.py`, `backend/app/core/rate_limit.py`, `backend/app/core/tasks.py` | `false` | Redis & Celery 5 |
| [13-backend-testing-pytest.mdc](./13-backend-testing-pytest.mdc) | Testing (Backend) | `backend/tests/**/*.py` | `false` | Pytest, pytest-asyncio, Coverage |
| [20-angular-typescript.mdc](./20-angular-typescript.mdc) | Frontend & TypeScript | `web/projects/**/*.ts`, `web/projects/**/*.html` | `false` | Angular 22 (`storefront` SSR + `admin` SPA) |
| [21-tailwind-css-styling.mdc](./21-tailwind-css-styling.mdc) | CSS & Styling | `web/projects/**/*.html`, `web/projects/**/*.css` | `false` | Tailwind CSS v4, Typography, A11y |
| [22-web-testing-vitest.mdc](./22-web-testing-vitest.mdc) | Testing (Frontend) | `web/projects/**/*.spec.ts`, `web/projects/**/test-setup.ts` | `false` | Vitest 5 & Angular TestBed |
| [30-flutter-dart-bloc.mdc](./30-flutter-dart-bloc.mdc) | Mobile & State Management | `mobile/lib/**/*.dart` | `false` | Flutter, Dart 3.14, `flutter_bloc` |
| [31-mobile-testing-flutter.mdc](./31-mobile-testing-flutter.mdc) | Testing (Mobile) | `mobile/test/**/*.dart` | `false` | `flutter_test`, BLoC & Widget tests |
| [40-docker-devops-ci.mdc](./40-docker-devops-ci.mdc) | Tools, DevOps & Cloud | `**/Dockerfile*`, `infra/**/*`, `.github/workflows/**/*`, `web/nginx-*.conf`, `backend/entrypoint.sh`, `backend/nixpacks.toml` | `false` | Docker, Compose, Nginx, GitHub Actions |
| [50-security-api-backend.mdc](./50-security-api-backend.mdc) | Security (Backend & API) | `backend/**/*.py` | `false` | JWT, Argon2, CSPRNG, SQLi/SSRF/Rate-Limit, Webhooks |
| [51-security-web-frontend.mdc](./51-security-web-frontend.mdc) | Security (Web & Headers) | `web/projects/**/*.ts`, `web/projects/**/*.html`, `web/nginx-*.conf` | `false` | XSS, CSRF, CSP, Nginx Headers, SSR Isolation |
| [52-security-mobile-flutter.mdc](./52-security-mobile-flutter.mdc) | Security (Mobile) | `mobile/lib/**/*.dart`, `mobile/android/**/*`, `mobile/ios/**/*` | `false` | HTTPS/TLS, Storage, WebView Payments, Deep Links |
| [53-security-supply-chain-infra.mdc](./53-security-supply-chain-infra.mdc) | Security (Supply Chain & Infra) | `**/Dockerfile*`, `infra/**/*`, `.github/workflows/**/*`, `backend/pyproject.toml`, `web/package.json`, `mobile/pubspec.yaml` | `false` | Lockfiles, Container Hardening, CI Secrets |

## Usage

- **Cursor IDE**: Each `.mdc` file uses standard Cursor YAML frontmatter (`description`, `globs`, `alwaysApply`). Copy or symlink these files into `.cursor/rules/` if your workspace loads Cursor rules from `.cursor/rules/`.
- **Other AI Assistants / Agents**: Reference specific rule files directly (e.g. `@rules/10-python-fastapi.mdc`) or configure your agent's rule loader to ingest `rules/*.mdc`.

## Maintenance

- Keep rules aligned with the **actual codebase** (`backend/pyproject.toml`, `web/package.json`, `web/angular.json`, `mobile/pubspec.yaml`, `infra/docker-compose.yml`, `.github/workflows/backend.yml`).
- Update the corresponding `.mdc` file whenever a major dependency, lint rule, coverage threshold, or architectural boundary changes.
