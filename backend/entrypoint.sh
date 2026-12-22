#!/bin/sh
set -e

if [ "${SC_SKIP_MIGRATIONS:-false}" != "true" ]; then
  echo "Running database migrations..."
  alembic upgrade head
fi

exec uvicorn app.main:create_app --factory --host 0.0.0.0 --port "${PORT:-8000}"
