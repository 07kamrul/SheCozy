#!/bin/sh
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PYTHON_BIN="${PYTHON:-$(command -v python3 || command -v python)}"

# JWT_SECRET falls back to its older name, SC_JWT_SECRET.
# Ensure it is at least 32 characters (auto-generate and persist if missing/empty)
JWT_SECRET="${JWT_SECRET:-${SC_JWT_SECRET:-}}"
if [ "${#JWT_SECRET}" -lt 32 ]; then
  SECRET_DIR="${SC_DATA_DIR:-$SCRIPT_DIR/data}"
  SECRET_FILE="${SECRET_DIR}/.jwt_secret"
  if [ -r "$SECRET_FILE" ] && [ "$(wc -c < "$SECRET_FILE")" -ge 32 ]; then
    JWT_SECRET="$(cat "$SECRET_FILE")"
  else
    JWT_SECRET="$("$PYTHON_BIN" -c 'import secrets; print(secrets.token_hex(32))')"
    mkdir -p "$SECRET_DIR" 2>/dev/null || true
    printf '%s' "$JWT_SECRET" > "$SECRET_FILE" 2>/dev/null && chmod 600 "$SECRET_FILE" 2>/dev/null || true
  fi
  echo "WARNING: JWT_SECRET was unset or shorter than 32 chars; using auto-generated secret."
fi
export JWT_SECRET

# Ensure SC_COURIER_WEBHOOK_SECRET is set in production
if [ -z "${SC_COURIER_WEBHOOK_SECRET:-}" ]; then
  SECRET_DIR="${SC_DATA_DIR:-$SCRIPT_DIR/data}"
  WEBHOOK_FILE="${SECRET_DIR}/.courier_webhook_secret"
  if [ -r "$WEBHOOK_FILE" ] && [ -s "$WEBHOOK_FILE" ]; then
    SC_COURIER_WEBHOOK_SECRET="$(cat "$WEBHOOK_FILE")"
  else
    SC_COURIER_WEBHOOK_SECRET="$("$PYTHON_BIN" -c 'import secrets; print(secrets.token_hex(32))')"
    mkdir -p "$SECRET_DIR" 2>/dev/null || true
    printf '%s' "$SC_COURIER_WEBHOOK_SECRET" > "$WEBHOOK_FILE" 2>/dev/null && chmod 600 "$WEBHOOK_FILE" 2>/dev/null || true
  fi
  export SC_COURIER_WEBHOOK_SECRET
fi

if [ "${SC_SKIP_MIGRATIONS:-false}" != "true" ]; then
  echo "Bootstrapping database schema..."
  "$PYTHON_BIN" -c '
import asyncio
from app import models_registry  # noqa: F401
from app.core.db import Base, engine, ensure_extensions

async def bootstrap():
    async with engine.begin() as conn:
        await ensure_extensions(conn)
        await conn.run_sync(Base.metadata.create_all)
    await engine.dispose()

asyncio.run(bootstrap())
'
  echo "Running database migrations..."
  alembic upgrade head
  echo "Adding any missing database columns..."
  "$PYTHON_BIN" -m app.core.schema_sync
  echo "Seeding base application data (locations, roles, settings, super admin)..."
  "$PYTHON_BIN" -m app.seed --base-only
fi

# Load datastored/ (catalog data + images) before the API starts serving traffic. That data was copied from
# another shop, so production loads it only with SC_CATALOG_SYNC_ON_START=true, and always as unpublished
# drafts. Existing rows are never overwritten unless SC_CATALOG_SYNC_UPDATE_EXISTING=true.
# A failed load must never keep the store down: log a warning and start the API with the data it has.
if [ "${SC_ENV:-}" = "production" ]; then SYNC_BY_DEFAULT=false; else SYNC_BY_DEFAULT=true; fi
if [ "${SC_CATALOG_SYNC_ON_START:-$SYNC_BY_DEFAULT}" = "true" ]; then
  echo "Auto-migrating datastored catalog and media files..."
  # Nothing else runs yet, so a lock found here was left by a container killed mid-load.
  rmdir "${TMPDIR:-/tmp}/shecozy-catalog-sync.lock" 2>/dev/null || true
  SC_CATALOG_SYNC_SOURCE=startup sh "$SCRIPT_DIR/scripts/catalog_sync.sh" ||
    echo "WARNING: catalog load failed (reason above); starting the API anyway. Retry: sh scripts/catalog_sync.sh"
fi

# Fill in missing descriptions and Bangla titles of imported drafts. These texts were copied from another shop too,
# so they follow the same switch as the catalog above, and published products are never touched.
if [ "${SC_CATALOG_SYNC_ON_START:-$SYNC_BY_DEFAULT}" = "true" ] && [ "${SC_SKIP_MIGRATIONS:-false}" != "true" ] &&
  [ -f "$SCRIPT_DIR/datastored/data/products.json" ]; then
  echo "Backfilling any missing product descriptions into database..."
  if [ "${SC_CATALOG_SYNC_SCRAPE_DESCRIPTIONS:-false}" = "true" ]; then
    "$PYTHON_BIN" -m scripts.backfill_descriptions --scrape-missing --db ||
      echo "WARNING: description backfill failed; continuing API startup."
  else
    "$PYTHON_BIN" -m scripts.backfill_descriptions --db-only ||
      echo "WARNING: description backfill failed; continuing API startup."
  fi
fi

# No access log: it would write the phone numbers of /orders/track?phone=. The app logs every request itself.
exec uvicorn app.main:create_app --factory --host 0.0.0.0 --port "${PORT:-8000}" --no-access-log
