# 15. Catalog import runbook (`backend/datastored` → SheCozy production)

`backend/datastored/` is the source of the shop's catalog and is committed to git: `data/*.json` holds the
records and `media/` the image files. It was collected from brashopbd.com. Every deploy loads the complete
catalog (categories with Bengali names, brands with logos, all products
across categories + `/search` + `/sitemap.xml`, featured & best-selling rankings, size/colour variants,
images, responsive desktop/mobile hero banners, blogs, FAQs, policy pages + About Us) and its image files
into a SheCozy server. Imports never duplicate rows: products match by slug, variants by SKU, images by path.

## 1. Automatic: on every deploy (default)

Every time the `api` container starts, `backend/entrypoint.sh`:

1. creates missing tables, runs `alembic upgrade head`, then `python3 -m app.core.schema_sync` adds any
   column the models define but the database lacks. It only adds; renames, type changes and drops still
   need an Alembic migration. If a required column has no default and its table has rows, the start stops
   with the column's name;
2. runs `python3 -m app.seed --base-only` synchronously (fast, idempotent) to ensure Bangladesh
   divisions/districts/areas/shipping zones, roles/permissions, store & public settings, notification
   templates, and the initial super admin exist without creating fake demo products;
3. runs `backend/scripts/catalog_sync.sh` synchronously before Uvicorn starts, so the API only begins
   serving traffic once all catalog data, media metadata, and image files are migrated. If the load fails,
   the reason and a `WARNING: catalog load failed` line are logged and the API starts anyway with the data
   it already has. Fix the cause, then redeploy or run the sync by hand (below).

`catalog_sync.sh`:
- copies new or changed images from `datastored/media` into the media volume (`$UPLOAD_DIR/scraped/...`,
  served at `/media/...`). Nothing is deleted, so images uploaded in the admin are kept;
- verifies every referenced local media file exists, imports all catalog/content rows and `media_assets`
  metadata atomically in one transaction, and invalidates storefront/home caches;
- if `SC_CATALOG_SYNC_SCRAPE=true`, then also scrapes `https://brashopbd.com` and imports anything newer;
- records structured sync progress, errors, and log tails directly in the PostgreSQL `catalog_sync_runs`
  table (read by `GET /api/v1/admin/catalog-sync/status`).

Deploy as usual and watch it:

```bash
docker compose up -d --build
docker compose logs -f api | grep catalog-sync
```

The API container needs persistent storage at `/app/uploads` (`UPLOAD_DIR`); without it, images uploaded in the admin are lost
on redeploy (catalog images are copied back each time). The last line is `[catalog-sync] ... finished` or `[catalog-sync] ... FAILED (exit N, stage=...) ...`.

Moving from `/app/media`: change the mount path of the **existing** volume to `/app/uploads` and set
`UPLOAD_DIR=/app/uploads` in the same deploy. A new empty volume would lose earlier admin uploads.

| Variable (api service) | Default | Effect |
|---|---|---|
| `SC_CATALOG_SYNC_SCRAPE` | `false` | `true`: also scrape brashopbd.com after loading `datastored` |
| `SC_CATALOG_SYNC_ON_START` | `true` | `false` disables the sync on start |
| `SC_CATALOG_SYNC_UPDATE_EXISTING` | `false` | `false`: only add products, blog posts, FAQs, and pages that don't exist yet; admin edits (names, prices, archived products) are kept. `true`: make existing ones match `datastored` |
| `SC_CATALOG_SYNC_CONCURRENCY` | `4` | parallel requests to brashopbd.com |
| `SC_CATALOG_SYNC_DRY_RUN` | `false` | `true`: import inside a transaction, then roll back |
| `SC_MEDIA_URL` | `/media` | Public URL prefix for stored media (relative `/media` works behind storefront/admin proxies) |

### Change the catalog

Edit the files in `backend/datastored/`, commit and deploy. New items are added. A change to an item that is
already in the database is ignored unless `SC_CATALOG_SYNC_UPDATE_EXISTING=true`; edit those in the admin.
Loaded items are recorded in the `imported_items` table, so anything deleted or renamed in the admin is not
added again. `SC_CATALOG_SYNC_UPDATE_EXISTING=true` ignores that record and restores deleted items.
Every image named in the JSON must exist in `datastored/media`; check with:

```bash
cd backend
python -m scripts.catalog_bundle --data-dir datastored/data --media-root datastored/media verify
```

CI runs the same check, and also deploys the real image to an empty server (`deploy-rehearsal`).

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

Use this to load a freshly scraped catalog without deploying.

```bash
cd backend
python -m scripts.scrape_brashopbd --concurrency 6
python -m scripts.catalog_bundle verify
python -m scripts.catalog_bundle build --out ../shecozy-catalog.tar.gz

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
2. Verify `$UPLOAD_DIR` (`/app/uploads`) is mounted and writable by container user `shecozy`.
3. Verify the running image contains `/app/datastored`. If it doesn't, the deployed build is older than this
   feature or was built without `backend/` as its folder.

## 5. Back up and roll back

Before a deploy that uses `SC_CATALOG_SYNC_UPDATE_EXISTING=true`:

```bash
docker compose exec db pg_dump -U shecozy shecozy | gzip > ~/shecozy-$(date +%F).sql.gz
```

Restore with:

```bash
gunzip -c ~/shecozy-<date>.sql.gz | docker compose exec -T db psql -U shecozy shecozy
```

Imported images live only under `$UPLOAD_DIR/scraped/`.
