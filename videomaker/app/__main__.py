"""Start the service: python -m app"""

from __future__ import annotations

import logging

import uvicorn
from pydantic import ValidationError

from app.config import Settings, get_settings
from app.main import create_app


def _read_settings() -> Settings:
    try:
        return get_settings()
    except ValidationError as error:
        # Only names and reasons: the values may be secret.
        problems = [
            ": ".join(
                [*(str(name).upper() for name in item["loc"]), item["msg"].removeprefix("Value error, ")]
            )
            for item in error.errors(include_url=False, include_input=False)
        ]
        raise SystemExit(f"The service cannot start. {' '.join(problems)}") from None


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)  # it would log the addresses of private pictures
    settings = _read_settings()
    # Exactly one process: the limits and the list of finished videos are kept in memory.
    # Forwarded addresses are worked out in app/security.py, so uvicorn must not change them first.
    uvicorn.run(
        create_app(settings),
        host=settings.vm_host,
        port=settings.vm_port,
        workers=1,
        proxy_headers=False,
        server_header=False,
    )


if __name__ == "__main__":
    main()
