# 15. Copied catalog runbook: take it off the live shop, load it only for development

`backend/datastored/` holds a catalog that was collected from brashopbd.com: names, descriptions, prices and
2,669 images. They belong to that shop, so they are for trying out the software, not for selling.

- It is only ever loaded as **unpublished drafts**, and in production not at all unless you ask for it.
- A product with a copied photo or description **cannot be published** until you replace both with your own.
- The clean-up below takes everything copied off a shop that already shows it.

Run all commands on the server, in the `infra/` folder.

## 1. Take the copied content off the live shop (once)

Add your own products first (step 4), so the shop is never empty. Steps 5 to 7 take a few minutes. Step 6 is optional.

### Step 1: back up

```bash
mkdir -p backups && chmod 700 backups   # only you can open it
docker compose exec -T db pg_dump -U shecozy shecozy | gzip > backups/shecozy-$(date +%F).sql.gz
docker compose run --rm -T --user root -v "$PWD/backups:/backups" api \
  tar -cf /backups/uploads-$(date +%F).tar -C /app/uploads .
ls -lh backups
```

Copy the `backups` folder to another computer too. It contains customer data, so keep it private. Git ignores it.

### Step 2: deploy this version

Delete `SC_CATALOG_SYNC_ON_START=true` from the server's settings if it is there, then:

```bash
docker compose up -d --build
```

### Step 3: save your own details

Admin > Store settings: name, logo, hotline, WhatsApp, email and address. The whole website, the SMS texts and the
search results use them. The clean-up in step 5 fills in contacts that are still empty with the ones in
`backend/app/core/brand.py`, once. The WhatsApp button stays hidden while no number is saved.

### Step 4: add your own products

Admin > Products > **Upload many** (a list plus photos) or **+ New product**. Use photos you took, or ones your
supplier allows you to use in writing. A product may have the same name as a copied one.

### Step 5: preview the clean-up, then apply it

```bash
docker compose exec api python -m scripts.refresh_store           # shows what would change, changes nothing
docker compose exec api python -m scripts.refresh_store --apply
```

| What | After the clean-up |
|---|---|
| Copied products | Drafts. Nothing is deleted, but shoppers cannot see them |
| Their stock and "sold" numbers | The import made them up. Stock becomes 0, except what open orders need. Sold becomes what customers really received |
| Old prices copied from the other shop | Removed, so no false discount is shown |
| Copied banners, category pictures, brand logos | Off or removed. Brands with nothing on sale are hidden |
| Copied pages and FAQs | Rewritten in place with original texts. The old texts are in Admin > Audit log |
| Copied blog posts | Drafts. Original posts are added |
| Hotline, WhatsApp, email, address | Filled in where empty or made up. Contacts you saved stay |
| Home page of the website | The new sections (Admin > Homepage sections). The mobile app keeps its own |
| Orders, customers, payments | **Unchanged.** The command compares every order before and after, and stops if one differs |
| Your own products, texts and settings | Unchanged |

Read the new pages (Admin > Pages), above all the return, privacy and terms pages. They are a careful starting
point, not legal advice: change whatever does not match how you really work.

The drafts keep the copied **price**. Set your own when you turn a draft into a product of yours.

### Step 6 (optional): remove the copied image files

After step 5 no page shows them any more, but someone who knows the link of a copied image can still open it. This
step closes those links too. If you skip it, the check in step 7 reports the open links.

```bash
docker compose exec api python -m scripts.remove_copied_images    # shows what would be removed
docker compose run --rm --user root -v "$PWD/backups:/backups" api \
  python -m scripts.remove_copied_images --backup-dir /backups --apply
```

The command first writes all images to `backups/copied-images-<date>.tar`, reads that file back and compares it.
Only then does it remove them. It refuses to run without a backup folder, and while the website still shows a
copied image. From then on every link under `/media/scraped/` answers 404, even if a later load copies the
images back. Old orders and drafts show a placeholder picture instead.

### Step 7: empty the cache, then check

If you use Cloudflare or another CDN, purge its cache now. Browsers may keep an image for up to 7 days.

```bash
./catalog_check.sh https://shecozy.anshintech.dpdns.org
```

It only reads. It fails if a copied product, photo or text is still public, or if a copied image still opens, and
it opens up to 20 of your products and all their images. Give it a number to also require that many products on sale:
`./catalog_check.sh https://shecozy.anshintech.dpdns.org 30`.

The images also stay in this git repository and in the API's Docker image (`/app/datastored`). The website does
not serve them from there, but keep both private.

## 2. Undo

**One text:** copy the old one from Admin > Audit log.

**The images** (their links work again after this):

```bash
docker compose run --rm --user root -v "$PWD/backups:/backups" api sh -c \
  'tar -xf /backups/copied-images-<date>.tar -C /app/uploads scraped && rm /app/uploads/scraped/.closed'
```

**The whole database.** This also loses every order placed since the backup, so use it only right after step 5.
The database must be empty before the backup goes in:

```bash
docker compose stop web admin api worker
docker compose exec -T db dropdb -U shecozy shecozy
docker compose exec -T db createdb -U shecozy -T template0 -E UTF8 shecozy
gunzip -c backups/shecozy-<date>.sql.gz | docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U shecozy shecozy
docker compose start api worker web admin
```

## 3. How copied content is recognised

- **Photos:** by their folder, `/media/scraped/`.
- **Texts:** by a fingerprint of their words, stored when they are loaded. It is still found after a product is
  renamed, or when the text is pasted into another product.

It cannot recognise a copied picture that someone saves and uploads again as a new file, and it does not judge
prices. That part is up to you.

## 4. Load the copied catalog for development

`backend/entrypoint.sh` loads it on every start, unless `SC_ENV=production`. By hand:

```bash
cd backend
python -m scripts.catalog_bundle --data-dir datastored/data --media-root datastored/media verify
sh scripts/catalog_sync.sh
```

### What happens when the `api` container starts

`backend/entrypoint.sh`:

1. creates missing tables, runs `alembic upgrade head`, then `python3 -m app.core.schema_sync` adds any
   column the models define but the database lacks. It only adds; renames, type changes and drops still
   need an Alembic migration. If a required column has no default and its table has rows, the start stops
   with the column's name;
2. runs `python3 -m app.seed --base-only` (fast, can run again and again): Bangladesh divisions, districts,
   areas and shipping zones, roles and permissions, settings, notification templates, sizes and colours, the
   first super admin, and, in a new shop, original pages, FAQs, blog posts and the home page;
3. runs `backend/scripts/catalog_sync.sh`, but only if `SC_CATALOG_SYNC_ON_START` is `true`. If the load fails,
   the reason and a `WARNING: catalog load failed` line are logged and the API starts anyway.

`catalog_sync.sh` copies new or changed images into `$UPLOAD_DIR/scraped/`, checks that every image named in the
JSON exists, and loads all rows in one transaction: products, pages and posts as unpublished drafts. It never
duplicates rows (products match by slug, variants by SKU, images by path). What was loaded once is recorded in
`imported_items`, so something you delete or rename in the admin does not come back. Progress and errors are in
the `catalog_sync_runs` table and in the log: `docker compose logs api | grep catalog-sync`.

| Variable (api service) | Default | Effect |
|---|---|---|
| `SC_CATALOG_SYNC_ON_START` | `false` in production, otherwise `true` | `true`: load the copied catalog on every start, as drafts |
| `SC_CATALOG_SYNC_SCRAPE` | `false` | `true`: also collect brashopbd.com again after loading `datastored` |
| `SC_CATALOG_SYNC_UPDATE_EXISTING` | `false` | `true`: overwrite existing copied items from `datastored`, and restore deleted ones. Edits made in the admin are lost |
| `SC_CATALOG_SYNC_CONCURRENCY` | `4` | parallel requests to brashopbd.com |
| `SC_CATALOG_SYNC_DRY_RUN` | `false` | `true`: load inside a transaction, then roll back |
| `SC_MEDIA_URL` | `/media` | Public URL prefix for stored media (relative `/media` works behind storefront/admin proxies) |

### Other ways to load it

- Admin API, for staff with `catalog.write`: `GET /api/v1/admin/catalog-sync/status` and
  `POST /api/v1/admin/catalog-sync/trigger?update_existing=false`.
- A freshly collected bundle:

```bash
cd backend
python -m scripts.scrape_brashopbd --concurrency 6
python -m scripts.catalog_bundle verify
python -m scripts.catalog_bundle build --out ../shecozy-catalog.tar.gz
python -m scripts.catalog_bundle install ../shecozy-catalog.tar.gz --dry-run
python -m scripts.catalog_bundle install ../shecozy-catalog.tar.gz
```

CI checks the data on every push. It also deploys the real image to an empty server with the load switched on, and
runs steps 5 to 7 there (`deploy-rehearsal` in `.github/workflows/backend.yml`).

## 5. Troubleshooting

| What you see | What to do |
|---|---|
| A command stops with "Insecure production settings" or "Set SC_COURIER_WEBHOOK_SECRET" | The server uses secrets that its start script made. Put `JWT_SECRET` and `SC_COURIER_WEBHOOK_SECRET` in `infra/.env`, then deploy again |
| `remove_copied_images` says the website still shows a copied image | Run step 5 with `--apply` first. If it names something you added yourself, give that item your own picture |
| `catalog_check.sh` says a copied image still opens, but step 6 went through | A CDN still has it. Purge its cache, then check again |
| Publishing a product is refused | It still has a copied photo or text. Replace both, then publish |
| Images uploaded in the admin are gone after a deploy | `/app/uploads` (`UPLOAD_DIR`) needs a persistent volume. When moving from `/app/media`, change the mount path of the **existing** volume in the same deploy: a new empty volume would lose earlier uploads |
