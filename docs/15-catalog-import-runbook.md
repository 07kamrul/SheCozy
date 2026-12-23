# 15. Catalog import runbook (brashopbd.com → SheCozy production)

Loads the brashopbd.com catalog (categories, brands, products, size/colour variants, images, banners,
blogs, policy pages) and its image files into a SheCozy server. Imports never duplicate rows: products
match by slug, variants by SKU, images by path.

## 1. Automatic: on every deploy (default)

Every time the `api` container starts, `backend/entrypoint.sh` runs `backend/scripts/catalog_sync.sh` in
the background, so the API is available immediately. The script:

1. scrapes brashopbd.com into `/app/data/scraped/*.json` and downloads images into the media volume
   (`$SC_MEDIA_ROOT/scraped/...`, served at `/media/...`). Images already on disk are skipped, so later
   deploys only fetch new ones;
2. checks that every referenced image file exists, then imports everything in one transaction.
   If anything fails, nothing is imported and the current catalog stays as it is.

Deploy as usual and watch it:

```bash
docker compose up -d --build
docker compose logs -f api | grep catalog-sync
```

The first run on an empty server downloads about 2,700 images (~100 MB); in testing it took about 5 minutes.
The last line is `[catalog-sync] ... finished` or `[catalog-sync] ... FAILED (exit N) ...`.

| Variable (api service) | Default | Effect |
|---|---|---|
| `SC_CATALOG_SYNC_ON_START` | `true` | `false` disables the sync on start |
| `SC_CATALOG_SYNC_UPDATE_EXISTING` | `false` | `false`: only add products, blog posts and pages that don't exist yet; admin edits (names, prices, archived products) are kept. `true`: overwrite existing ones from brashopbd.com |
| `SC_CATALOG_SYNC_CONCURRENCY` | `4` | parallel requests to brashopbd.com |
| `SC_CATALOG_SYNC_DRY_RUN` | `false` | `true`: import inside a transaction, then roll back |

Stock is set only for newly created variants (in stock → 20, out of stock → 0) and is never overwritten.
Set real stock in the admin.

Run a sync by hand at any time (only one runs at a time):

```bash
docker compose exec api sh scripts/catalog_sync.sh
```

## 2. Manual alternative: build a bundle locally and install it

Use this if the server can't reach brashopbd.com.

```bash
cd backend
.venv/bin/pip install -e '.[scraper]'
.venv/bin/python -m scripts.scrape_brashopbd --concurrency 4
SC_MEDIA_ROOT=./media .venv/bin/python -m scripts.catalog_bundle verify
SC_MEDIA_ROOT=./media .venv/bin/python -m scripts.catalog_bundle build --out ../shecozy-catalog.tar.gz

scp ../shecozy-catalog.tar.gz <user>@<server>:/tmp/
# on the server, in the compose project directory (infra/):
docker compose cp /tmp/shecozy-catalog.tar.gz api:/tmp/catalog.tar.gz
docker compose exec api python -m scripts.catalog_bundle install /tmp/catalog.tar.gz --dry-run
docker compose exec api python -m scripts.catalog_bundle install /tmp/catalog.tar.gz
```

`install` and `import` accept `--update-existing` with the same meaning as the variable above.

## 3. Verify

```bash
infra/catalog_check.sh https://shecozy.anshintech.dpdns.org 400 20
```

Read-only: checks the product total, categories/brands, variants on sampled product pages, and that every
sampled image URL returns 200. Then spot-check the storefront: home banners, a category page, a product
page (sizes, colours, gallery, size chart) and the blog.

## 4. Back up and roll back

Before a deploy that uses `SC_CATALOG_SYNC_UPDATE_EXISTING=true`:

```bash
docker compose exec db pg_dump -U shecozy shecozy | gzip > ~/shecozy-$(date +%F).sql.gz
```

Restore with:

```bash
gunzip -c ~/shecozy-<date>.sql.gz | docker compose exec -T db psql -U shecozy shecozy
```

Imported images live only under `$SC_MEDIA_ROOT/scraped/`.
