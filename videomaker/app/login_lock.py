"""Counts wrong logins, so that nobody finds the password by trying. Kept in memory, for one process."""

from __future__ import annotations

import logging
import time

from app.limits import DAY, Clock, SlidingWindow

logger = logging.getLogger("videomaker.security")

LOCK_SECONDS = 15 * 60
MAX_WRONG_LOGINS = 10
MAX_WRONG_LOGINS_PER_SENDER = 100  # more, because all visitors from the internet share our proxy as sender
MAX_WATCHED_NAMES = 10_000
STAFF_SECONDS = 7 * DAY
MAX_STAFF_ADDRESSES = 1_000


class _WrongLogins:
    """Wrong logins by name: an address or a sender. The oldest name is forgotten when there are too many."""

    def __init__(self, limit: int, clock: Clock) -> None:
        self._limit = limit
        self._clock = clock
        self._windows: dict[str, SlidingWindow] = {}

    def wait(self, name: str) -> int:
        window = self._windows.get(name)
        return window.wait() if window else 0

    def count(self, name: str) -> None:
        if name not in self._windows:
            if len(self._windows) >= MAX_WATCHED_NAMES:
                self._windows.pop(next(iter(self._windows)))
            self._windows[name] = SlidingWindow(
                self._limit, seconds=LOCK_SECONDS, message="", clock=self._clock
            )
        window = self._windows[name]
        if window.wait():  # locked already
            return
        window.take()
        if window.wait():
            logger.warning("Login locked for %s after %d wrong tries", name, self._limit)


class LoginLock:
    """Locks an address after 10 wrong logins, and a direct sender after 100, whatever addresses it names.

    Callers in our private networks can name a new address for every try (X-Forwarded-For), but they cannot
    change who sent the request. Strangers from the internet could use the second limit to lock out the staff,
    so it does not hold back an address where staff have logged in during the last week.
    """

    def __init__(self, clock: Clock = time.monotonic) -> None:
        self._clock = clock
        self._addresses = _WrongLogins(MAX_WRONG_LOGINS, clock)
        self._senders = _WrongLogins(MAX_WRONG_LOGINS_PER_SENDER, clock)
        self._staff_until: dict[str, float] = {}

    def wait(self, address: str, sender: str) -> int:
        """Seconds until a login from here is looked at again; 0 when it is looked at now."""
        is_staff_address = self._staff_until.get(address, 0.0) > self._clock()
        return max(self._addresses.wait(address), 0 if is_staff_address else self._senders.wait(sender))

    def count_wrong_login(self, address: str, sender: str) -> None:
        self._addresses.count(address)
        self._senders.count(sender)

    def remember_staff(self, address: str) -> None:
        self._staff_until.pop(address, None)  # moves it to the end: the address used last is kept longest
        self._staff_until[address] = self._clock() + STAFF_SECONDS
        if len(self._staff_until) > MAX_STAFF_ADDRESSES:
            self._staff_until.pop(next(iter(self._staff_until)))
