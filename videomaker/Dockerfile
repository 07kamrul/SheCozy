# First stage: exactly the packages from uv.lock, in a virtual environment.
FROM python:3.12-slim AS packages

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never

WORKDIR /app
RUN pip install --no-cache-dir uv==0.14.0
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --extra voice --no-install-project

# Second stage: the service. In production mode it does not start without a staff password.
FROM python:3.12-slim

ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    VM_ENV=production \
    VM_HOST=0.0.0.0 \
    VM_PORT=8010

# fonts-noto-core has the Bangla and Latin caption fonts. Pillow needs libfribidi0 to join Bangla letters.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg fonts-noto-core libfribidi0 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --user-group --create-home videomaker

WORKDIR /app
COPY --from=packages /app/.venv ./.venv
COPY app ./app
COPY model ./model
COPY scripts ./scripts
COPY static ./static
COPY entrypoint.sh ./

# The service may only write to its work folder and to the model cache, not to its own code.
RUN sed -i 's/\r$//' entrypoint.sh \
    && chmod 755 entrypoint.sh \
    && mkdir -p tmp .model_cache \
    && chown videomaker:videomaker tmp .model_cache

USER videomaker
EXPOSE 8010

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD ["python", "-c", "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ['VM_PORT'] + '/api/v1/health', timeout=4)"]

ENTRYPOINT ["/app/entrypoint.sh"]
