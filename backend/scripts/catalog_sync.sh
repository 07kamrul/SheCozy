#!/bin/sh
# Load backend/datastored (categories, brands, products, variants, images, banners, blogs, FAQs,
# policy pages) into THIS server's database and media volume. Optionally scrape brashopbd.com afterwards
# for anything newer.
#
# This data was copied from another shop. It is loaded as unpublished drafts, and in production only when
# SC_CATALOG_SYNC_ON_START=true (see entrypoint.sh). To run it by hand:
#   docker compose exec api sh scripts/catalog_sync.sh
#
# Environment:
#   UPLOAD_DIR                       media folder (older name: SC_MEDIA_ROOT; default <app>/media)
#   SC_DATASTORED_DIR                folder with data/ and media/ (default <app>/datastored)
#   SC_CATALOG_SYNC_SOURCE           startup | manual | scrape (default startup)
#   SC_CATALOG_SYNC_SCRAPE           true = also scrape brashopbd.com after datastored (default false)
#   SC_CATALOG_SYNC_UPDATE_EXISTING  true  = overwrite existing products, prices, blogs and pages from
#                                            the source (admin edits to those are lost)
#                                    false = only add products/posts/pages that don't exist yet (default)
#   SC_CATALOG_SYNC_CONCURRENCY      parallel requests to brashopbd.com (default 4)
#   SC_CATALOG_SYNC_DRY_RUN          true = import inside a transaction, then roll back (default false)
set -eu

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
MEDIA_ROOT="${UPLOAD_DIR:-${SC_MEDIA_ROOT:-$APP_DIR/media}}"
DATASTORED_DIR="${SC_DATASTORED_DIR:-$APP_DIR/datastored}"
SYNC_SOURCE="${SC_CATALOG_SYNC_SOURCE:-startup}"
TMP_BASE="${TMPDIR:-/tmp}"
LOCK_DIR="$TMP_BASE/shecozy-catalog-sync.lock"
LOG_FILE="$TMP_BASE/shecozy-catalog-sync.log"
STALE_LOCK_MINUTES=180
FAILURE_LOG_LINES=20
CONCURRENCY="${SC_CATALOG_SYNC_CONCURRENCY:-4}"
PYTHON="${PYTHON:-$(command -v python3 || command -v python)}"
STAGE="init"
RUN_ID=""

log() { echo "[catalog-sync] $(date -u '+%Y-%m-%dT%H:%M:%SZ') $*"; }
is_true() { case "$1" in true | TRUE | 1 | yes) return 0 ;; *) return 1 ;; esac; }

write_status() {
  state="$1"
  exit_code="$2"
  message="$3"
  if [ -n "$RUN_ID" ]; then
    "$PYTHON" -m scripts.catalog_bundle --media-root "$MEDIA_ROOT" record-status \
      --run-id "$RUN_ID" --state "$state" --stage "$STAGE" --source "$SYNC_SOURCE" \
      --exit-code "$exit_code" --message "$message" --log-file "$LOG_FILE" >/dev/null 2>&1 || true
  else
    out="$("$PYTHON" -m scripts.catalog_bundle --media-root "$MEDIA_ROOT" record-status \
      --state "$state" --stage "$STAGE" --source "$SYNC_SOURCE" \
      --exit-code "$exit_code" --message "$message" --log-file "$LOG_FILE" 2>/dev/null || true)"
    case "$out" in
      ''|*[!0-9]*) ;;
      *) RUN_ID="$out" ;;
    esac
  fi
}

# One sync at a time per container. Put lock in /tmp so media volume permissions never mask errors.
mkdir -p "$TMP_BASE"
if [ -d "$LOCK_DIR" ] && [ -n "$(find "$LOCK_DIR" -maxdepth 0 -mmin +"$STALE_LOCK_MINUTES" 2>/dev/null || true)" ]; then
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
    write_status "succeeded" 0 "Catalog sync completed successfully"
    log "finished"
  else
    write_status "failed" "$status" "Catalog sync failed during stage: $STAGE"
    tail -n "$FAILURE_LOG_LINES" "$LOG_FILE" 2>/dev/null || true
    log "FAILED (exit $status, stage=$STAGE); this stage changed nothing in the database"
  fi
}
trap on_exit EXIT

# Verify writable media directory explicitly so permission errors are clearly logged.
if ! mkdir -p "$MEDIA_ROOT/scraped" 2>/dev/null || [ ! -w "$MEDIA_ROOT/scraped" ]; then
  STAGE="media_check"
  log "ERROR: MEDIA_ROOT ($MEDIA_ROOT/scraped) is not writable by $(id -un 2>/dev/null || echo current user)"
  exit 1
fi

cd "$APP_DIR"
export UPLOAD_DIR="$MEDIA_ROOT"

: > "$LOG_FILE" 2>/dev/null || true

set --
if is_true "${SC_CATALOG_SYNC_UPDATE_EXISTING:-false}"; then set -- "$@" --update-existing; fi
if is_true "${SC_CATALOG_SYNC_DRY_RUN:-false}"; then set -- "$@" --dry-run; fi

if [ -d "$DATASTORED_DIR" ]; then
  STAGE="datastored"
  write_status "running" 0 "Loading $DATASTORED_DIR into the media folder and database"
  log "loading $DATASTORED_DIR into $MEDIA_ROOT and the database $*"
  "$PYTHON" -u -m scripts.catalog_bundle --media-root "$MEDIA_ROOT" install-dir "$DATASTORED_DIR" "$@" >>"$LOG_FILE" 2>&1
elif ! is_true "${SC_CATALOG_SYNC_SCRAPE:-false}"; then
  STAGE="datastored"
  log "ERROR: $DATASTORED_DIR not found and SC_CATALOG_SYNC_SCRAPE is off; nothing to load"
  exit 1
fi

if is_true "${SC_CATALOG_SYNC_SCRAPE:-false}"; then
  STAGE="scrape"
  write_status "running" 0 "Scraping https://brashopbd.com"
  log "scraping https://brashopbd.com (concurrency $CONCURRENCY) into $MEDIA_ROOT/scraped"
  "$PYTHON" -u -m scripts.scrape_brashopbd --concurrency "$CONCURRENCY" --media-root "$MEDIA_ROOT" >>"$LOG_FILE" 2>&1

  STAGE="import"
  write_status "running" 0 "Verifying scraped files and importing into database"
  log "importing scraped data into the database $*"
  "$PYTHON" -u -m scripts.catalog_bundle --media-root "$MEDIA_ROOT" import "$@" >>"$LOG_FILE" 2>&1
fi
STAGE="done"
