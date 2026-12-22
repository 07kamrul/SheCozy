#!/bin/sh
set -e

export PORT="${PORT:-8080}"
export SC_API_ORIGIN="${SC_API_ORIGIN:-http://api:8000}"

echo "Starting SheCozy storefront on 0.0.0.0:${PORT} (SC_API_ORIGIN=${SC_API_ORIGIN})"
exec node dist/storefront/server/server.mjs
