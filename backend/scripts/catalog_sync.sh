#!/bin/sh
# Scrape brashopbd.com and import everything (categories, brands, products, variants, images,
# banners, blogs, policy pages) into THIS server's database and media volume.
#
# Runs automatically in the background on every API container start (see entrypoint.sh) unless
# SC_CATALOG_SYNC_ON_START=false. To run it by hand:
#   docker compose exec api sh scripts/catalog_sync.sh
#
# Environment:
#   SC_CATALOG_SYNC_UPDATE_EXISTING  true  = overwrite existing products, prices, blogs and pages from
#                                            the source (admin edits to those are lost)
#                                    false = only add products/posts/pages that don't exist yet (default)
#   SC_CATALOG_SYNC_CONCURRENCY      parallel requests to brashopbd.com (default 4)
#   SC_CATALOG_SYNC_DRY_RUN          true = import inside a transaction, then roll back (default false)
set -eu

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
MEDIA_ROOT="${SC_MEDIA_ROOT:-$APP_DIR/media}"
LOCK_DIR="$MEDIA_ROOT/.catalog-sync.lock"
STALE_LOCK_MINUTES=180
CONCURRENCY="${SC_CATALOG_SYNC_CONCURRENCY:-4}"
PYTHON="${PYTHON:-python}"

log() { echo "[catalog-sync] $(date -u '+%Y-%m-%dT%H:%M:%SZ') $*"; }
is_true() { case "$1" in true | TRUE | 1 | yes) return 0 ;; *) return 1 ;; esac; }

# One sync at a time across containers sharing the media volume. mkdir is atomic; a lock left
# behind by a killed container is ignored once it is older than STALE_LOCK_MINUTES.
mkdir -p "$MEDIA_ROOT"
if [ -d "$LOCK_DIR" ] && [ -n "$(find "$LOCK_DIR" -maxdepth 0 -mmin +"$STALE_LOCK_MINUTES")" ]; then
  log "removing stale lock $LOCK_DIR"
  rmdir "$LOCK_DIR" 2>/dev/null || true
fi
if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  log "another sync is already running ($LOCK_DIR); skipping"
  exit 0
fi

on_exit() {
  status=$?
  rmdir "$LOCK_DIR" 2>/dev/null || true
  if [ "$status" -eq 0 ]; then
    log "finished"
  else
    log "FAILED (exit $status); the catalog in the database was left unchanged"
  fi
}
trap on_exit EXIT

cd "$APP_DIR"

log "step 1/2: scraping https://brashopbd.com (concurrency $CONCURRENCY) into $MEDIA_ROOT/scraped"
"$PYTHON" -m scripts.scrape_brashopbd --concurrency "$CONCURRENCY"

set --
if is_true "${SC_CATALOG_SYNC_UPDATE_EXISTING:-false}"; then set -- "$@" --update-existing; fi
if is_true "${SC_CATALOG_SYNC_DRY_RUN:-false}"; then set -- "$@" --dry-run; fi

log "step 2/2: verifying files and importing into the database $*"
"$PYTHON" -m scripts.catalog_bundle --media-root "$MEDIA_ROOT" import "$@"
