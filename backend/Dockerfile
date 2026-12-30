FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PORT=8000
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends build-essential libpq-dev curl && rm -rf /var/lib/apt/lists/*
COPY pyproject.toml ./
COPY app ./app
COPY alembic ./alembic
COPY alembic.ini ./
COPY entrypoint.sh ./
COPY scripts ./scripts
RUN chmod +x /app/entrypoint.sh /app/scripts/catalog_sync.sh
RUN pip install --no-cache-dir ".[scraper]" && apt-get purge -y build-essential libpq-dev && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*
COPY datastored ./datastored
RUN useradd -m shecozy && mkdir -p /app/data /app/uploads /app/media && chown -R shecozy /app
USER shecozy
EXPOSE ${PORT}
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s CMD curl -sf http://localhost:${PORT}/healthz || exit 1
CMD ["/app/entrypoint.sh"]
