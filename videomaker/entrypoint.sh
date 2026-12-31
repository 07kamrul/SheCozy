#!/usr/bin/env sh
# Starts the video service in the container. It can safely run again after every restart.
set -eu

cd "${APP_DIR:-/app}"

for program in "${VM_FFMPEG_BIN:-ffmpeg}" "${VM_FFPROBE_BIN:-ffprobe}"; do
  if ! command -v "$program" >/dev/null 2>&1; then
    echo "[videomaker] ERROR: $program was not found." >&2
    exit 1
  fi
done

check_every_garment_type() {
  if python -m scripts.verify_all_cases; then
    echo "[videomaker] The start-up check passed."
  else
    echo "[videomaker] WARNING: the start-up check failed, see the lines above. The service runs anyway." >&2
  fi
}

# Optional: one test video for every garment type. It runs beside the service, so it never delays the start.
if [ "${VM_RUN_VERIFY_ON_START:-false}" = "true" ]; then
  echo "[videomaker] The start-up check is running in the background."
  check_every_garment_type &
fi

exec python -m app
