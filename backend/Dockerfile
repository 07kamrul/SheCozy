FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PORT=8000
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends build-essential libpq-dev curl && rm -rf /var/lib/apt/lists/*
COPY pyproject.toml ./
COPY app ./app
COPY alembic ./alembic
COPY alembic.ini ./
RUN pip install --no-cache-dir . && apt-get purge -y build-essential libpq-dev && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*
RUN useradd -m shecozy && mkdir -p /app/media && chown -R shecozy /app
USER shecozy
EXPOSE ${PORT}
HEALTHCHECK --interval=30s --timeout=5s CMD curl -sf http://localhost:${PORT}/healthz || exit 1
CMD ["sh", "-c", "exec uvicorn app.main:create_app --factory --host 0.0.0.0 --port ${PORT}"]
