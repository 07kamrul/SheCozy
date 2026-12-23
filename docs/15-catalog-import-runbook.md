# 15. Catalog import runbook (brashopbd.com → SheCozy production)

Loads the scraped catalog (categories, brands, products, variants, images, banners, blogs, policy pages)
and its image files into a SheCozy server. The import is idempotent: re-running updates existing rows
by slug/SKU and never duplicates them.

## 1. Scrape and package (developer machine)

```bash
cd backend
.venv/bin/pip install -e '.[scraper]'
.venv/bin/python -m scripts.scrape_brashopbd --concurrency 4      # → data/scraped/*.json, media/scraped/**
SC_MEDIA_ROOT=./media .venv/bin/python -m scripts.catalog_bundle verify
SC_MEDIA_ROOT=./media .venv/bin/python -m scripts.catalog_bundle build --out ../shecozy-catalog.tar.gz
```

`verify` exits non-zero if any `/media/...` reference has no file, or a product has no image or price.
`build` refuses to package a scrape with missing files.

## 2. Install on the server

The API image must include `scripts/` (Dockerfile `COPY scripts ./scripts`), so rebuild/redeploy `api` first.

```bash
# from the developer machine
scp shecozy-catalog.tar.gz <user>@<server>:/tmp/

# on the server, in the compose project directory (infra/)
docker compose exec db pg_dump -U shecozy shecozy | gzip > ~/shecozy-pre-import-$(date +%F).sql.gz
docker compose exec api tar czf - -C /app media > ~/shecozy-media-pre-import-$(date +%F).tgz

docker compose cp /tmp/shecozy-catalog.tar.gz api:/tmp/catalog.tar.gz
docker compose exec api python -m scripts.catalog_bundle install /tmp/catalog.tar.gz --dry-run
docker compose exec api python -m scripts.catalog_bundle install /tmp/catalog.tar.gz
```

- Media lands in the `media` volume (`/app/media/scraped/...`), served at `/media/...` by the API and
  proxied by the storefront and admin.
- `--dry-run` runs the whole import in one transaction and rolls back; media files are still extracted.
- `--replace-demo` removes `app/seed.py` demo products first. Only use it if those exist.

## 3. Verify

```bash
infra/catalog_check.sh https://shecozy.anshintech.dpdns.org 400 20
```

Read-only: checks the product total, categories/brands, variants on sampled product pages, and that every
sampled image URL returns 200. Then spot-check the storefront in a browser: home banners, a category page,
a product page (sizes, colours, gallery, size chart) and the blog.

## 4. Roll back

```bash
gunzip -c ~/shecozy-pre-import-<date>.sql.gz | docker compose exec -T db psql -U shecozy shecozy
```

Imported media lives only under `/app/media/scraped/`; delete that folder to remove it.

## Notes

- Stock levels from the scrape are placeholders: in-stock variants get 20 units, out-of-stock get 0
  (`scripts/import_scraped.py`). Set real stock in the admin.
- `data/scraped/` and `media/scraped/` are gitignored. Ship them only via the bundle.
