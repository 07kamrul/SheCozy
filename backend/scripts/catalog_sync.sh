#!/bin/sh
# Load backend/datastored (categories, brands, products, variants, images, banners, blogs, FAQs,
# policy pages) into THIS server's database and media volume. Optionally scrape brashopbd.com afterwards
# for anything newer.
#
# Runs automatically in the background on every API container start (see entrypoint.sh) unless
# SC_CATALOG_SYNC_ON_START=false. To run it by hand:
#   docker compose exec api sh scripts/catalog_sync.sh
#
# Environment:
#   SC_DATASTORED_DIR                folder with data/ and media/ (default <app>/datastored)
#   SC_CATALOG_SYNC_SCRAPE           true = also scrape brashopbd.com after datastored (default false)
#   SC_CATALOG_SYNC_UPDATE_EXISTING  true  = overwrite existing products, prices, blogs and pages from
#                                            the source (admin edits to those are lost)
#                                    false = only add products/posts/pages that don't exist yet (default)
#   SC_CATALOG_SYNC_CONCURRENCY      parallel requests to brashopbd.com (default 4)
#   SC_CATALOG_SYNC_DRY_RUN          true = import inside a transaction, then roll back (default false)
#   SC_SYNC_STATUS_FILE              path to JSON status file (default /tmp/shecozy-catalog-sync-status.json)
set -eu

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
MEDIA_ROOT="${SC_MEDIA_ROOT:-$APP_DIR/media}"
DATASTORED_DIR="${SC_DATASTORED_DIR:-$APP_DIR/datastored}"
TMP_BASE="${TMPDIR:-/tmp}"
LOCK_DIR="$TMP_BASE/shecozy-catalog-sync.lock"
STATUS_FILE="${SC_SYNC_STATUS_FILE:-$TMP_BASE/shecozy-catalog-sync-status.json}"
LOG_FILE="$TMP_BASE/shecozy-catalog-sync.log"
STALE_LOCK_MINUTES=180
FAILURE_LOG_LINES=20
CONCURRENCY="${SC_CATALOG_SYNC_CONCURRENCY:-4}"
PYTHON="${PYTHON:-$(command -v python3 || command -v python)}"
STARTED_AT="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
STAGE="init"

log() { echo "[catalog-sync] $(date -u '+%Y-%m-%dT%H:%M:%SZ') $*"; }
is_true() { case "$1" in true | TRUE | 1 | yes) return 0 ;; *) return 1 ;; esac; }

write_status() {
  state="$1"
  exit_code="$2"
  message="$3"
  "$PYTHON" -c '
import json, pathlib, sys
status_path = pathlib.Path(sys.argv[1])
report_path = pathlib.Path(sys.argv[6]) / "data" / "scraped" / "scrape_report.json"
log_path = pathlib.Path(sys.argv[10])
report = None
if report_path.is_file():
    try:
        report = json.loads(report_path.read_text(encoding="utf-8"))
    except Exception:
        report = None
log_tail = None
if log_path.is_file():
    try:
        lines = log_path.read_text(encoding="utf-8", errors="replace").splitlines()
        log_tail = "\n".join(lines[-40:])
    except Exception:
        log_tail = None
payload = {
    "state": sys.argv[2],
    "stage": sys.argv[3],
    "exit_code": int(sys.argv[4]),
    "message": sys.argv[5],
    "started_at": sys.argv[7],
    "updated_at": sys.argv[8],
    "media_root": sys.argv[9],
    "scrape_report": report,
    "log_tail": log_tail,
}
status_path.parent.mkdir(parents=True, exist_ok=True)
status_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
' "$STATUS_FILE" "$state" "$STAGE" "$exit_code" "$message" "$APP_DIR" "$STARTED_AT" "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$MEDIA_ROOT" "$LOG_FILE" 2>/dev/null || true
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
export SC_MEDIA_ROOT="$MEDIA_ROOT"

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
