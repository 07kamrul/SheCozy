"""Sentry set-up. Errors are reported; what customers typed, sent or are called is not."""

from typing import TYPE_CHECKING

import sentry_sdk

from app.core.config import Settings

if TYPE_CHECKING:
    from sentry_sdk.types import Event, Hint

TRACES_SAMPLE_RATE = 0.1
# The messages of these packages repeat the values they refuse, such as "Key (phone)=(01...) exists".
QUOTING_PACKAGES = frozenset({"sqlalchemy", "psycopg", "pydantic", "pydantic_core", "fastapi"})
REMOVED = "[message removed: it may contain customer data]"


def _without_quoted_values(event: "Event", _hint: "Hint") -> "Event":
    """Keeps the type and the place of every error in the chain, but not messages that repeat data."""
    chain = event.get("exception", {}).get("values", [])
    cleaned = [
        {**error, "value": REMOVED}
        if str(error.get("module")).split(".")[0] in QUOTING_PACKAGES
        else error
        for error in chain
    ]
    return {**event, "exception": {"values": cleaned}} if chain else event


def start_error_tracking(settings: Settings) -> None:
    """Does nothing without a DSN.

    Sentry 3 collects request bodies, cookies, headers and local variables unless told otherwise,
    and its own filter knows passwords and tokens but not phone numbers, names or addresses.
    """
    if not settings.sentry_dsn:
        return
    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        environment=settings.env,
        traces_sample_rate=TRACES_SAMPLE_RATE,
        before_send=_without_quoted_values,
        data_collection={
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_headers": {"request": {"mode": "off"}},
            "http_bodies": [],
            "url_query_params": {"mode": "off"},
            "database_query_data": False,
            "queues": False,
            "stack_frame_variables": False,
        },
    )
