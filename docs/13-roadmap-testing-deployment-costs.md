# 13 — Roadmap, Testing, Deployment, Time & Cost

## 1. Repository & workflow
```
shecozy/
├── backend/         FastAPI
├── web/             Nx workspace: apps/storefront, apps/admin, libs/*
├── mobile/          Flutter
├── infra/           docker-compose.*.yml, nginx/traefik, terraform (optional), scripts/
├── docs/            this blueprint + ADRs (docs/adr/0001-*.md)
└── .github/workflows/  ci-backend.yml, ci-web.yml, ci-mobile.yml, deploy.yml
```
- Git: trunk-based with short-lived `feat/*` branches, PRs with required CI + review, Conventional Commits, tags `vX.Y.Z`.
- **API contract first:** a backend PR exports `openapi.json`, and CI regenerates the TS and Dart clients. Generated-client drift fails the build.

## 2. Development roadmap

Estimates are in **person-weeks (pw)** for an experienced developer working with AI assistance. In calendar time, assume 1 full-stack dev + 1 Flutter dev (or 1 dev doing everything sequentially).

| Phase | Scope | Exit criteria | Effort |
|---|---|---|---|
| **0. Foundation** | Monorepo, Docker Compose dev env, CI pipelines, FastAPI skeleton (config, DB, errors, logging, auth/RBAC), Alembic, Nx apps, design tokens + base UI kit, seed data (locations, roles, attributes) | `docker compose up` gives a working API, storefront and admin shell; CI green; 80% coverage gate on backend | 3 pw |
| **1. Catalog & storefront core** | Categories, brands, attributes, products/variants, media pipeline, size charts; storefront home, listing + facets, search typeahead, PDP; admin product editor, category tree, banners, home builder; SSR + SEO basics | Admin can create a product with variants and images; it shows up on SSR pages with correct meta | 6 pw |
| **2. Cart, checkout, orders (COD)** | Cart (guest/merge), quote, zones/fees, coupons, order placement with stock reservation, idempotency, risk score v1, OTP; order confirmation; track order; admin order management, phone orders, invoices/labels, status machine; SMS notifications | A guest can place a COD order on web; staff can confirm → ship → deliver; stock stays correct under concurrent tests | 6 pw |
| **3. Payments, shipping, accounts** | bKash + SSLCommerz adapters (sandbox → live), reconciliation; Steadfast + Pathao integration + webhooks, bulk booking, COD remittance; customer accounts (OTP login, history, addresses, wishlist, reviews, returns request), notifications center; inventory module (adjustments, movements, low stock) | Prepaid end-to-end in sandbox; courier booking live; returns flow working | 6 pw |
| **🚀 Web launch (soft)** | Content pages, policies, GA4/GTM/Pixel/CAPI, sitemap, performance pass, security review, load test, backups, monitoring | Lighthouse ≥ 90 mobile on PDP/listing; OWASP checklist passed; restore drill done | 2 pw |
| **4. Flutter app** | All customer features through the shared API; push; deep links; payments via WebView; store listings | Play Store + App Store approved | 8 pw (can run in parallel from Phase 3 with a 2nd dev) |
| **5. Back office depth** | Suppliers, POs, goods receipts, cycle counts, expenses, reports + P&L, audit log UI, roles editor, CSV import/export, blog | Owner can run purchasing and the monthly P&L inside the system | 4 pw |
| **6. Growth features** | Image search (CLIP + pgvector), recommendations, back-in-stock/price-drop, abandoned cart, loyalty points, affiliates, Nagad, compare, Meta/Google product feed | Feature flags on; A/B measure | 5 pw |
| **Hardening (continuous)** | Bug fixes, UX polish, a11y, monitoring tuning | | ~15% buffer |

**Totals:**
- about **40 pw** of build plus a ~15% buffer → **about 46 pw**
- one developer working sequentially: about 10–11 months
- 1 full-stack + 1 Flutter developer in parallel: web launch in about **5–6 months**, app about 1.5 months later, growth features by month 8–9
- 3-person team (backend, Angular, Flutter): web launch in about 3.5–4 months.

**Fast path to revenue (recommended):** sell through Facebook/WhatsApp with manual order entry right after Phase 2, using the admin phone-order tool, while Phases 3–4 continue.

## 3. Testing strategy
| Level | Backend | Web | Mobile |
|---|---|---|---|
| Unit | pytest on services (pricing, coupons, risk, state machine, stock math) with fake repos/adapters | Jest/Vitest: stores, pipes, validators | `bloc_test`, use-case tests with `mocktail` |
| Integration | API tests with httpx AsyncClient + real Postgres/Redis (testcontainers); Alembic upgrade/downgrade test | Component tests (Angular Testing Library) | Widget + golden tests |
| Contract | Recorded sandbox responses for bKash/SSLCommerz/couriers; OpenAPI schema check (schemathesis fuzzing) | Generated client compiles against spec | Generated client compiles |
| E2E | — | Playwright: browse → PDP → cart → COD checkout → admin confirm → track; coupon; login OTP (test OTP provider) | `integration_test` on emulator: login, add to cart, checkout COD |
| Concurrency | Parallel order placement on the last unit → exactly one succeeds | | |
| Performance | k6: 200 RPS catalog, 20 orders/s checkout; p95 targets from doc 03 | Lighthouse CI budgets | Flutter DevTools profiling |
| Security | bandit, pip-audit, Trivy, OWASP ZAP baseline on staging; manual authz tests (customer A ≠ order B; staff permission matrix) | npm audit, CSP check | MobSF scan |

Coverage gate: **80%** lines on backend services and web libs, enforced in CI. TDD for business rules (pricing, coupons, stock, state transitions).

## 4. Deployment strategy

**CI/CD (GitHub Actions):**
1. Every PR: lint → type-check → tests → build images.
2. Merge to `main`: push images to GHCR → deploy to staging automatically → smoke tests.
3. Tag `v*`: manual approval → deploy to production.

Migrations run as a one-off container before new API containers start (expand/contract keeps them safe). The previous image tag stays ready for one-command rollback.

**Production topology (launch):**
```
Cloudflare (DNS, CDN, WAF, TLS) ──► VPS 4 vCPU / 8 GB (Docker Compose)
                                      ├─ traefik (TLS origin certs, routing)
                                      ├─ storefront-ssr (Node) ×2
                                      ├─ admin (static, nginx)
                                      ├─ api (uvicorn workers) ×2
                                      ├─ worker (celery) + beat
                                      ├─ redis
                                      └─ postgres 16 (+ WAL-G to S3)  ← or managed Postgres
Object storage (Cloudflare R2 / DO Spaces) for media + backups
Monitoring: Sentry, Grafana Cloud (free tier) / Uptime Kuma, log shipping
```
- Secrets: kept in the `.env` on the server (root-only, 0600) or Doppler/Infisical. Never committed. A `.env.example` lives in the repo.
- Mobile: Fastlane + GitHub Actions to build and upload to Play Console internal track / TestFlight. Flavors dev/staging/prod.
- Domains: `shecozy.com.bd` (storefront), `admin.`, `api.`, `cdn.`. A `.com.bd` domain is registered through BTCL or a reseller. Also secure `shecozy.com` if available.

## 5. Operational cost estimate (monthly, after launch, est.)

| Item | Low (start) | Growth (~300 orders/day) |
|---|---|---|
| VPS (Hetzner/DigitalOcean/Vultr Singapore) | $24–48 | $96–160 (2–3 nodes) |
| Managed Postgres (optional) | $0 (self-hosted) | $60–120 |
| Object storage + CDN (R2/Spaces) | $5 | $15–30 |
| Email (SES/Resend) | $0–10 | $20 |
| Sentry / monitoring | $0 (free tiers) | $26–50 |
| SMS (~৳0.30–0.45 per SMS; 3 SMS per order + OTP) | ৳3,000–6,000 | ৳45,000–70,000 |
| Domain(s) | ~৳150/mo (amortized) | same |
| Google Play (one-time $25) / Apple Developer ($99/yr) | ~$8/mo amortized | same |
| **Infra subtotal** | **≈ ৳10,000–16,000** | **≈ ৳80,000–1,20,000** |

**Variable costs per order (est.):**
- Courier: inside Dhaka ৳60–70, outside ৳110–130, plus 1% COD fee.
- Gateways: bKash about 1.5–1.85%; SSLCommerz about 2–2.5% (negotiable).
- Packaging: ৳15–30.

Payroll (not software) is the biggest operating line. A typical start: owner + 1 order/support executive + 1 packer, plus a part-time photographer and ads manager.

## 6. Development cost reference (if outsourced in Bangladesh, est.)
| Option | Cost |
|---|---|
| Freelance/agency rates for this scope (~46 pw) | ৳12–25 lakh |
| In-house: 1 mid/senior full-stack (৳1.2–2 lakh/mo) + 1 Flutter (৳0.8–1.5 lakh/mo) for 6–7 months | ৳13–24 lakh |
| Off-the-shelf alternative for comparison: licensed Laravel e-commerce CMS (like the reference uses) + customization | ৳1–3 lakh, but it doesn't meet the requested stack and is harder to scale or own |

## 7. Top risks
| Risk | Impact | Mitigation |
|---|---|---|
| COD refusals and fake orders | High margin loss | Risk scoring, OTP, call-confirm, courier history, advance for high risk |
| Meta ad / app-store content rejection for lingerie | Acquisition blocked | Modest imagery guidelines, comfort-led creatives, correct age/content ratings |
| Scope creep (huge feature list) | Late launch | Phase gates; web COD MVP first; feature flags |
| Payment gateway onboarding delays | No prepaid at launch | Apply in week 1; COD-only launch is acceptable |
| Stock data drift | Overselling, angry customers | Movement ledger, reservation locks, cycle counts |
| Single-VPS outage | Downtime during Eid | Off-site backups, documented rebuild script (< 1h), upgrade to 2 nodes before peak season |
| Clone-like branding | Legal or brand confusion | Own palette, logo, photos and copy (doc 00) |
| Bus factor (solo dev) | Stalled operations | ADRs, runbooks, IaC, generated API docs |
