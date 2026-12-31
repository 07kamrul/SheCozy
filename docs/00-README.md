# SheCozy — Blueprint Index

**Status:** Draft for approval — no code written yet (2026-12-13)
**Reference studied:** https://brashopbd.com/ (home, category, product, FAQ, return policy, blog, track-order, affiliate pages)

SheCozy is a Bangladesh-focused online store for women's lingerie, nightwear and shapewear. It is modeled on the BraShopBD shopping experience (layout, flows, features) but has its own brand, code, images and copy.

## Deliverables

| # | Deliverable | File |
|---|---|---|
| 1 | Business plan & business model | [01-business-plan.md](01-business-plan.md) |
| 2 | Reference website analysis | [02-reference-analysis.md](02-reference-analysis.md) |
| 3 | Feature specification (+ image-search evaluation) | [03-feature-spec.md](03-feature-spec.md) |
| 4 | Sitemap & navigation | [04-sitemap-navigation.md](04-sitemap-navigation.md) |
| — | System architecture (all components) | [05-system-architecture.md](05-system-architecture.md) |
| 5 | Angular frontend architecture | [06-angular-architecture.md](06-angular-architecture.md) |
| 6 | FastAPI backend architecture | [07-fastapi-architecture.md](07-fastapi-architecture.md) |
| 7 | Flutter mobile architecture | [08-flutter-architecture.md](08-flutter-architecture.md) |
| 8 | ER diagram & database schema | [09-database-schema.md](09-database-schema.md) |
| 9 | API endpoint documentation | [10-api-endpoints.md](10-api-endpoints.md) |
| 10 | Admin dashboard specification | [11-admin-dashboard.md](11-admin-dashboard.md) |
| 11 | Customer & admin workflow diagrams | [12-workflows.md](12-workflows.md) |
| 12–14 | Roadmap, testing, deployment, time & cost | [13-roadmap-testing-deployment-costs.md](13-roadmap-testing-deployment-costs.md) |
| 15 | Reference parity gap analysis & plan (2026-12-15) | [14-reference-gap-analysis.md](14-reference-gap-analysis.md) |
| 16 | Copied catalog runbook: take it off the live shop, load it only for development (2026-12-30) | [15-catalog-import-runbook.md](15-catalog-import-runbook.md) |
| 17 | Licences of fonts, icons and libraries (2026-12-31) | [16-licences.md](16-licences.md) |

## Key decisions (summary)

| Area | Decision |
|---|---|
| Business model | Single-vendor D2C retail; cash on delivery (COD) first, plus bKash, Nagad and cards; discreet delivery |
| Repo layout | Monorepo `shecozy/`: `web/` (Nx: storefront + admin), `backend/`, `mobile/`, `infra/`, `docs/` |
| Storefront | Angular (latest stable) with SSR for SEO, Tailwind CSS + Angular CDK to match the reference look closely |
| Admin | Separate Angular app (Angular Material) sharing libraries with the storefront |
| Backend | FastAPI modular monolith, SQLAlchemy 2.0 (async), Alembic, Pydantic v2, Celery + Redis workers |
| Database | PostgreSQL 16+ with `pgvector` (image search) and `pg_trgm` (fuzzy search) |
| Mobile | Flutter + `flutter_bloc`, clean architecture, same REST API |
| Auth | Phone + OTP (main), email/password, Google; JWT access + rotating refresh tokens; role-based access control (RBAC) |
| Integrations | bKash, SSLCommerz (cards/MFS), Nagad; Steadfast / Pathao / RedX couriers; local SMS gateway; FCM push |
| Hosting | Docker Compose on one VPS at launch → managed Postgres + 2 app nodes as traffic grows |

## Brand & IP boundaries (important)

What we take from the reference: the feature set, the shopping flow and the page addresses. These are common e-commerce patterns. Layout, spacing, cards, header and footer are SheCozy's own.

What we do **not** copy: BraShopBD's logo, name, product photos, written copy (descriptions, policies, blog posts), HTML/CSS/JS code, or exact trade dress. SheCozy needs:
- its own logo and color palette (see the open question in 02 §8)
- original or licensed photos, which we shoot or get from suppliers with usage rights
- its own policy text, adapted from the same *business rules*.

The reference lists third-party brands (Calvin Klein, Victoria's Secret, Zara…) in its brand filter. SheCozy should only list a brand if the goods are genuinely sourced. Selling counterfeits is a legal and Meta-ads risk.

## Open questions for the owner

1. **Brand color:** decided. SheCozy's own palette: berry rose `#9D2F5C` (buttons and links), deep plum `#3F1D38` (headings and footer), blush `#FCEEF1`, white page, text `#2B2028`. Source: `Stitch/stitch_desktop/shecozy_design_system.md`.
2. **Team:** who builds it (solo + AI, or a small team)? This changes the timeline in doc 13.
3. **Launch scope:** launch the web MVP first and then the apps (recommended), or launch everything together?
4. **Business registration:** do you already have a trade license, a TIN/BIN, and merchant accounts for bKash and SSLCommerz? Approval can take 2–6 weeks, so start early.
