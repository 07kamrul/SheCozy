# 15. Catalog import runbook (brashopbd.com → SheCozy production)

Loads the complete brashopbd.com catalog (categories with Bengali names, brands with logos, all products
across categories + `/search` + `/sitemap.xml`, featured & best-selling rankings, size/colour variants,
images, responsive desktop/mobile hero banners, blogs, FAQs, policy pages + About Us) and its image files
into a SheCozy server. Imports never duplicate rows: products match by slug, variants by SKU, images by path.

## 1. Automatic: on every deploy (default)

Every time the `api` container starts, `backend/entrypoint.sh`:

1. bootstraps the database schema and runs `alembic upgrade head`;
2. runs `python3 -m app.seed --base-only` synchronously (fast, idempotent) to ensure Bangladesh
   divisions/districts/areas/shipping zones, roles/permissions, store & public settings, notification
   templates, and the initial super admin exist without creating fake demo products;
3. launches `backend/scripts/catalog_sync.sh` in the background so the API is available immediately.

`catalog_sync.sh`:
- scrapes `https://brashopbd.com` into `/app/data/scraped/*.json` and downloads images into the media volume
  (`$SC_MEDIA_ROOT/scraped/...`, served at `/media/...`). Already-downloaded files are skipped;
- verifies every referenced local media file exists, imports everything atomically in one transaction,
  and invalidates storefront/home caches;
- writes structured sync progress & errors to `$SC_SYNC_STATUS_FILE`
  (default `/tmp/shecozy-catalog-sync-status.json`).

Deploy as usual and watch it:

```bash
docker compose up -d --build
docker compose logs -f api | grep catalog-sync
```

The first run on an empty server downloads about 2,700 images (~100 MB); in testing it took about 3–5 minutes.
The last line is `[catalog-sync] ... finished` or `[catalog-sync] ... FAILED (exit N, stage=...) ...`.

| Variable (api service) | Default | Effect |
|---|---|---|
| `SC_CATALOG_SYNC_ON_START` | `true` | `false` disables the sync on start |
| `SC_CATALOG_SYNC_UPDATE_EXISTING` | `false` | `false`: only add products, blog posts, FAQs, and pages that don't exist yet; admin edits (names, prices, archived products) are kept. `true`: overwrite existing ones from brashopbd.com |
| `SC_CATALOG_SYNC_CONCURRENCY` | `4` | parallel requests to brashopbd.com |
| `SC_CATALOG_SYNC_DRY_RUN` | `false` | `true`: import inside a transaction, then roll back |
| `SC_SYNC_STATUS_FILE` | `/tmp/shecozy-catalog-sync-status.json` | JSON status file read by the admin status endpoint |

Stock is set only for newly created variants (in stock → 20, out of stock → 0) and is never overwritten.
Set real stock in the admin.

### Inspect status or trigger sync via Admin API (no SSH required)

Authenticated staff with `catalog.write` permission can check live progress/errors and live DB counts:

```bash
curl -H "Authorization: Bearer <ADMIN_JWT>" \
  https://shecozy.anshintech.dpdns.org/api/v1/admin/catalog-sync/status
```

Trigger a background sync at any time (pass `?update_existing=true` to refresh existing rows):

```bash
curl -X POST -H "Authorization: Bearer <ADMIN_JWT>" \
  "https://shecozy.anshintech.dpdns.org/api/v1/admin/catalog-sync/trigger?update_existing=false"
```

Or run a sync by hand in Docker Compose (only one runs at a time):

```bash
docker compose exec api sh scripts/catalog_sync.sh
```

## 2. Manual alternative: build a bundle locally and install it

Use this if the server cannot reach brashopbd.com or you want to pre-scrape locally.

```bash
cd backend
python -m scripts.scrape_brashopbd --concurrency 6
SC_MEDIA_ROOT=./media python -m scripts.catalog_bundle verify
SC_MEDIA_ROOT=./media python -m scripts.catalog_bundle build --out ../shecozy-catalog.tar.gz

scp ../shecozy-catalog.tar.gz <user>@<server>:/tmp/
# on the server, in the compose project directory (infra/):
docker compose cp /tmp/shecozy-catalog.tar.gz api:/tmp/catalog.tar.gz
docker compose exec api python3 -m scripts.catalog_bundle install /tmp/catalog.tar.gz --dry-run
docker compose exec api python3 -m scripts.catalog_bundle install /tmp/catalog.tar.gz
```

`install` and `import` accept `--update-existing` with the same meaning as the variable above.

## 3. Verify

```bash
infra/catalog_check.sh https://shecozy.anshintech.dpdns.org 400 20
```

Read-only: checks the product total, categories/brands, variants on sampled product pages, and that every
sampled image URL returns 200. Then spot-check the storefront: home banners, category bar & Top Categories
tiles, Featured & Best Sellers carousels, a product page (sizes, colours, discount badge, gallery, size
chart), `/blog`, `/faq`, and `/pages/about-us`.

## 4. Troubleshooting empty production catalog

If `https://shecozy.anshintech.dpdns.org/` shows empty data after deploy:
1. Check `GET /api/v1/admin/catalog-sync/status` (or `docker compose logs api | grep catalog-sync`).
2. Verify `$SC_MEDIA_ROOT` (`/app/media`) is mounted and writable by container user `shecozy`.
3. Verify outbound HTTPS from the API container to `https://brashopbd.com` succeeds; if blocked, use
   Section 2 (`shecozy-catalog.tar.gz` bundle install).

## 5. Back up and roll back

Before a deploy that uses `SC_CATALOG_SYNC_UPDATE_EXISTING=true`:

```bash
docker compose exec db pg_dump -U shecozy shecozy | gzip > ~/shecozy-$(date +%F).sql.gz
```

Restore with:

```bash
gunzip -c ~/shecozy-<date>.sql.gz | docker compose exec -T db psql -U shecozy shecozy
```

Imported images live only under `$SC_MEDIA_ROOT/scraped/`.
