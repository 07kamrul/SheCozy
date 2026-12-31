"""Who may use the service: staff login, lock-out, own-computer rule, cross-site check and safety headers."""

from __future__ import annotations

import base64
import hmac
import logging
from ipaddress import IPv4Address, IPv6Address, ip_address
from urllib.parse import urlsplit

from starlette.datastructures import MutableHeaders
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config import Network, Settings
from app.limits import SlidingWindow

logger = logging.getLogger("videomaker.security")

HEALTH_PATH = "/api/v1/health"
DOCS_PATHS = frozenset({"/docs", "/redoc"})  # these pages load their scripts from another site
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
LOCAL_NAMES = frozenset({"localhost", "127.0.0.1", "::1"})
MAX_WRONG_LOGINS = 10
LOCK_SECONDS = 15 * 60
MAX_WATCHED_ADDRESSES = 10_000

SAFETY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    # Not "no-referrer": browsers would then hide the Origin that the cross-site check needs.
    "Referrer-Policy": "same-origin",
    "Cache-Control": "no-store",
}
PAGE_POLICY = (
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self'; "
    "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
)


def _parse_ip(raw: str) -> IPv4Address | IPv6Address | None:
    try:
        ip = ip_address(raw.strip())
    except ValueError:
        return None
    return getattr(ip, "ipv4_mapped", None) or ip


def _peer(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def client_ip(request: Request, trusted: tuple[Network, ...]) -> str:
    """The nearest address that is not one of our proxies (same rule as backend/app/core/rate_limit.py).

    Each proxy appends the address it saw to X-Forwarded-For, so the header is read from the right and only
    while the sender is trusted; anything further left was written by the caller and can be forged.
    """
    ip = _parse_ip(_peer(request))
    if ip is None:
        return _peer(request)
    hops = ",".join(request.headers.getlist("x-forwarded-for")).split(",")
    while hops and any(ip in network for network in trusted):
        previous = _parse_ip(hops.pop())
        if previous is None:
            break
        ip = previous
    return str(ip)


def _split_url(url: str) -> tuple[str, str | None]:
    """Host with port, and host name alone; empty when the URL is broken."""
    try:
        parts = urlsplit(url)
        return parts.netloc.lower(), parts.hostname
    except ValueError:
        return "", None


def _is_from_another_site(request: Request) -> bool:
    """True for a request another website made with the login the browser has stored for ours."""
    if request.headers.get("sec-fetch-site", "none") not in {"same-origin", "none"}:
        return True
    origin = request.headers.get("origin")
    return origin is not None and _split_url(origin)[0] != request.headers.get("host", "").lower()


def _refusal(status: int, message: str, headers: dict[str, str] | None = None) -> Response:
    return JSONResponse({"detail": message}, status_code=status, headers=headers)


def _ask_for_login() -> Response:
    challenge = 'Basic realm="SheCozy VideoMaker", charset="UTF-8"'
    return _refusal(401, "Please log in with the staff account.", {"WWW-Authenticate": challenge})


class StaffAccessMiddleware:
    """Refuses strangers before the request body is read, so they cannot make the service do any work."""

    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        self._app = app
        self._username = settings.vm_staff_username.encode()
        self._password = settings.vm_staff_password.get_secret_value().encode()
        self._trusted = settings.trusted_networks
        self._wrong_logins: dict[str, SlidingWindow] = {}

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return
        request = Request(scope)
        is_health_check = request.method == "GET" and scope["path"] == HEALTH_PATH
        refusal = None if is_health_check else self._refuse(request)
        await (self._app if refusal is None else refusal)(scope, receive, send)

    def _refuse(self, request: Request) -> Response | None:
        refusal = self._check_login(request) if self._password else self._check_own_computer(request)
        if refusal is None and request.method not in SAFE_METHODS and _is_from_another_site(request):
            return _refusal(403, "Requests from another website are not allowed.")
        return refusal

    def _check_own_computer(self, request: Request) -> Response | None:
        """Without a password, both the sender and every address before it must be this computer."""
        addresses = (_parse_ip(_peer(request)), _parse_ip(client_ip(request, self._trusted)))
        # The name is checked too, because a website can point its own name at 127.0.0.1.
        name = _split_url(f"//{request.headers.get('host', '')}")[1]
        if name in LOCAL_NAMES and all(ip is not None and ip.is_loopback for ip in addresses):
            return None
        return _refusal(403, "Only this computer may use the service until VM_STAFF_PASSWORD is set.")

    def _check_login(self, request: Request) -> Response | None:
        given = request.headers.get("authorization")
        if given is None:
            return _ask_for_login()
        address = client_ip(request, self._trusted)
        watched = self._wrong_logins.get(address)
        wait = watched.wait() if watched else 0
        if wait:
            return _refusal(429, "Too many wrong logins. Please try later.", {"Retry-After": str(wait)})
        if self._is_staff(given):
            return None
        self._count_wrong_login(address)
        return _ask_for_login()

    def _is_staff(self, header: str) -> bool:
        scheme, _, token = header.partition(" ")
        try:
            decoded = base64.b64decode(token, validate=True)
        except ValueError:
            return False
        username, _, password = decoded.partition(b":")
        # Both are always compared, so the time taken does not tell which one was wrong.
        is_name_right = hmac.compare_digest(username, self._username)
        is_password_right = hmac.compare_digest(password, self._password)
        return scheme.lower() == "basic" and is_name_right and is_password_right

    def _count_wrong_login(self, address: str) -> None:
        if address not in self._wrong_logins:
            if len(self._wrong_logins) >= MAX_WATCHED_ADDRESSES:
                self._wrong_logins.pop(next(iter(self._wrong_logins)))
            self._wrong_logins[address] = SlidingWindow(MAX_WRONG_LOGINS, seconds=LOCK_SECONDS, message="")
        watched = self._wrong_logins[address]
        watched.take()
        if watched.wait():
            logger.warning("Login locked for %s after %d wrong tries", address, MAX_WRONG_LOGINS)


class SafetyHeadersMiddleware:
    """Adds the safety headers to every answer, refusals included."""

    def __init__(self, app: ASGIApp) -> None:
        self._app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.update(SAFETY_HEADERS)
                if scope["path"] not in DOCS_PATHS:
                    headers["Content-Security-Policy"] = PAGE_POLICY
            await send(message)

        await self._app(scope, receive, send_with_headers)
