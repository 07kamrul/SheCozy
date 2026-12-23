#!/bin/sh
set -e

# Ensure SC_JWT_SECRET is at least 32 characters (auto-generate and persist if missing/empty)
if [ "${#SC_JWT_SECRET}" -lt 32 ]; then
  SECRET_DIR="${SC_DATA_DIR:-/app/data}"
  SECRET_FILE="${SECRET_DIR}/.jwt_secret"
  if [ -r "$SECRET_FILE" ] && [ "$(wc -c < "$SECRET_FILE")" -ge 32 ]; then
    SC_JWT_SECRET="$(cat "$SECRET_FILE")"
  else
    SC_JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
    mkdir -p "$SECRET_DIR" 2>/dev/null || true
    printf '%s' "$SC_JWT_SECRET" > "$SECRET_FILE" 2>/dev/null && chmod 600 "$SECRET_FILE" 2>/dev/null || true
  fi
  export SC_JWT_SECRET
  echo "WARNING: SC_JWT_SECRET was unset or shorter than 32 chars; using auto-generated secret."
fi

# Ensure SC_COURIER_WEBHOOK_SECRET is set in production
if [ -z "${SC_COURIER_WEBHOOK_SECRET:-}" ]; then
  SECRET_DIR="${SC_DATA_DIR:-/app/data}"
  WEBHOOK_FILE="${SECRET_DIR}/.courier_webhook_secret"
  if [ -r "$WEBHOOK_FILE" ] && [ -s "$WEBHOOK_FILE" ]; then
    SC_COURIER_WEBHOOK_SECRET="$(cat "$WEBHOOK_FILE")"
  else
    SC_COURIER_WEBHOOK_SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
    mkdir -p "$SECRET_DIR" 2>/dev/null || true
    printf '%s' "$SC_COURIER_WEBHOOK_SECRET" > "$WEBHOOK_FILE" 2>/dev/null && chmod 600 "$WEBHOOK_FILE" 2>/dev/null || true
  fi
  export SC_COURIER_WEBHOOK_SECRET
fi

if [ "${SC_SKIP_MIGRATIONS:-false}" != "true" ]; then
  echo "Bootstrapping database schema..."
  python3 -c '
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
fi

# Scrape brashopbd.com and import the catalog + images on every deploy/start, in the background so
# the API comes up immediately. Logs are prefixed [catalog-sync]. Disable with SC_CATALOG_SYNC_ON_START=false.
if [ "${SC_CATALOG_SYNC_ON_START:-true}" = "true" ]; then
  echo "Starting catalog sync from brashopbd.com in the background..."
  sh /app/scripts/catalog_sync.sh &
fi

exec uvicorn app.main:create_app --factory --host 0.0.0.0 --port "${PORT:-8000}"
