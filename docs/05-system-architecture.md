# 05 — System Architecture

## 1. Principles
- **One backend, many clients.** The storefront, admin and Flutter apps all call the same versioned REST API (`/api/v1`) with the same auth and business rules. Clients hold no business logic beyond UX validation.
- **Modular monolith first.** One FastAPI deployable split into domain modules with clear boundaries. A module can be pulled out into its own service later (e.g. image search, notifications) without rewriting the rest.
- **Async work goes through a queue.** SMS, email, push, courier booking, embeddings, reports and webhook retries run in Celery workers. The API stays fast.
- **Postgres is the source of truth.** Redis holds only disposable data: cache, sessions, rate limits and the queue broker.
- **Everything is containerized.** Dev, staging and prod run the same images. Config comes from environment variables.

## 2. Context diagram

```mermaid
flowchart LR
  subgraph Clients
    W[Angular Storefront SSR<br/>shecozybd.com]
    AD[Angular Admin SPA<br/>shecozybd.com/admin]
    M[Flutter App<br/>Android / iOS]
  end
  CDN[Cloudflare CDN + WAF]
  W & AD & M --> CDN
  CDN --> NGINX[Nginx / Traefik reverse proxy]
  NGINX --> SSR[Node SSR server<br/>Angular storefront + admin files]
  NGINX --> API[FastAPI API<br/>api.shecozybd.com/api/v1]
  SSR --> API
  API --> PG[(PostgreSQL 16<br/>+ pgvector, pg_trgm)]
  API --> R[(Redis<br/>cache, rate limit, broker)]
  API --> S3[(Object storage S3-compatible<br/>product images, invoices)]
  R --> WK[Celery workers + beat]
  WK --> PG
  WK --> S3
  WK --> EXT
  API --> EXT
  subgraph EXT[External services]
    BK[bKash PGW]
    SSL[SSLCommerz]
    NG[Nagad]
    CR[Couriers: Steadfast / Pathao / RedX]
    SMS[SMS gateway BD]
    MAIL[Email: SES / Resend]
    FCM[Firebase Cloud Messaging]
    GA[GA4 / Meta CAPI]
  end
  BK & SSL & CR -.webhooks/IPN.-> API
```

## 3. Mapping of the 10 required components

| # | Component | Where it lives |
|---|---|---|
| 1 | Angular customer website | `web/apps/storefront` (SSR, Tailwind) |
| 2 | Flutter app | `mobile/` (BLoC) |
| 3 | FastAPI backend | `backend/app` (modular monolith) |
| 4 | PostgreSQL | managed or containerized Postgres, migrations through Alembic |
| 5 | Admin dashboard | `web/apps/admin` (Angular Material) → `/api/v1/admin/*` |
| 6 | Inventory & product mgmt | backend modules `catalog`, `inventory`, `purchasing` |
| 7 | Order & payment mgmt | modules `cart`, `orders`, `payments` (provider adapters) |
| 8 | Delivery & shipping | module `shipping` (zones, fees, courier adapters, tracking webhooks) |
| 9 | Notifications | module `notifications` + Celery (SMS, email, push, in-app) through templates |
| 10 | Analytics & reporting | module `reports` (SQL views / materialized views, refreshed nightly) + GA4/Meta events |

## 4. Backend module boundaries

```mermaid
flowchart TB
  auth[auth & users / RBAC] --> customers
  catalog --> inventory
  purchasing --> inventory
  cart --> catalog
  cart --> promotions
  orders --> cart
  orders --> inventory
  orders --> promotions
  orders --> payments
  orders --> shipping
  orders -. domain events .-> notifications
  returns --> orders
  returns --> inventory
  returns --> payments
  reviews --> orders
  content
  search --> catalog
  reports -. read-only .-> orders & inventory & payments
```

Rules:
- Modules talk to each other through **service interfaces**, never through each other's tables.
- Cross-cutting side effects (send SMS when an order ships) go through **domain events** (an in-process event bus that pushes to Celery tasks), with a DB **outbox table** so no event is lost.

## 5. Key cross-cutting designs

### 5.1 Authentication & authorization
- **Customers:** phone + OTP (6 digits, 5-minute TTL, max 5 attempts, rate-limited per phone and per IP), or email/password (Argon2id).
- **Tokens:**
  - Access JWT (15 min, RS256 or EdDSA).
  - Refresh token (30 days, opaque, rotated, stored hashed with family ID). Reuse is detected and revokes the whole family.
  - Web storefront and admin: refresh token in an `HttpOnly; Secure; SameSite=Lax` cookie, access token in memory.
  - App: tokens in `flutter_secure_storage`.
- **Staff:** a separate login with a `staff` audience claim. Optional TOTP 2FA for Admin roles.
- **RBAC:** `roles` ↔ `permissions` (e.g. `orders.read`, `orders.update_status`, `products.write`, `reports.finance`). Endpoints declare the permissions they need through a FastAPI dependency.

### 5.2 Inventory consistency
- **Reserve at placement:** inside one DB transaction, lock the inventory rows (`SELECT … FOR UPDATE`) in a fixed order to avoid deadlocks, check `on_hand - reserved >= qty`, and increment `reserved`.
- Unpaid prepaid orders release their reservation after 30 minutes (beat task). COD reservations hold until the order is confirmed or cancelled.
- **At dispatch:** `on_hand -= qty; reserved -= qty`, and write a stock movement.

### 5.3 Payments
- Provider adapter interface: `initiate()`, `verify()`, `refund()`, `handle_webhook()`.
- **Never trust the client redirect.** A payment is marked as paid only after a server-to-server verify or query call.
- **Idempotency:** a unique constraint on `(provider, provider_txn_id)`, and an `Idempotency-Key` header on order placement.
- A reconciliation job runs every night against the provider settlement reports.

### 5.4 Shipping
- Zone → fee table (Inside Dhaka, Sub-urban Dhaka (Savar, Gazipur, Narayanganj, Keraniganj), Outside Dhaka), plus weight surcharge.
- Courier adapter interface: `create_consignment()`, `get_status()`, `cancel()`, `parse_webhook()`.
- Courier status → internal shipment status mapping table.
- COD remittance import: when the courier pays out, mark orders as `paid`.

### 5.5 Caching
- Redis caches the category tree, home layout, settings and product detail (TTL 5 min). Cache entries are cleared on admin writes.
- HTTP `Cache-Control` + Cloudflare for images (immutable, hashed names) and SSR HTML of catalog pages (`s-maxage=60, stale-while-revalidate`).

### 5.6 Media pipeline
- Admin uploads → direct to S3 through a presigned URL → a worker creates webp/avif in 3 sizes (300, 600, 1200 px) plus a blur placeholder → (Phase 4) image embeddings.
- Customer review photos go through the same pipeline, with EXIF data stripped.

### 5.7 Observability
- `structlog` JSON logs with `request_id`, `user_id`, `route`, `latency_ms`. Logs never contain PII values: phone numbers are masked (`017******89`).
- Sentry (API, Angular, Flutter), Prometheus `/metrics` + Grafana, uptime monitor, and Celery queue-depth alerts.

## 6. Environments

| Env | Purpose | Infra |
|---|---|---|
| local | developer machines | `docker compose up` (postgres, redis, minio, mailpit, api, worker, web) |
| staging | QA, payment sandbox | 1 small VPS, sandbox credentials |
| production | live | VPS (8 GB) + managed Postgres (or self-hosted with WAL backups to S3), Cloudflare |

## 7. Scaling path

1. **Launch:** one VPS running everything (Docker Compose), with Postgres backed up to S3.
2. **~500 orders/day:** move Postgres to a managed service; run 2 API containers behind the proxy; put the worker on its own node.
3. **Beyond that:**
   - read replica for reports
   - move image search into its own service
   - consider Meilisearch/OpenSearch for search if `pg_trgm` hits its limits
   - Kubernetes only if the team and traffic justify it.
