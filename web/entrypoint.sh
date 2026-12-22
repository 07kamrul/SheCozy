#!/bin/sh
set -e

export PORT="${PORT:-8080}"
export SC_API_ORIGIN="${SC_API_ORIGIN:-http://api:8000}"
export SC_ALLOWED_HOSTS="${SC_ALLOWED_HOSTS:-shecozy.anshintech.dpdns.org,*.anshintech.dpdns.org}"
export SC_TRUST_PROXY_HEADERS="${SC_TRUST_PROXY_HEADERS:-true}"

echo "Starting SheCozy storefront on 0.0.0.0:${PORT} (SC_API_ORIGIN=${SC_API_ORIGIN}, SC_ALLOWED_HOSTS=${SC_ALLOWED_HOSTS})"
exec node dist/storefront/server/server.mjs
