"""Limits on how much the service may do. Kept in memory, so they are right for exactly one process."""

from __future__ import annotations

import math
import time
from collections import deque
from collections.abc import Callable, Iterator
from contextlib import contextmanager

HOUR = 3600
DAY = 24 * HOUR
BUSY_RETRY_SECONDS = 30

Clock = Callable[[], float]


class LimitReached(Exception):
    """A limit is used up. The message may be shown to the user."""

    def __init__(self, message: str, retry_after: int) -> None:
        super().__init__(message)
        self.retry_after = retry_after


class SlidingWindow:
    """At most `limit` uses in any period of `seconds`."""

    def __init__(self, limit: int, *, seconds: int, message: str, clock: Clock = time.monotonic) -> None:
        self._limit = limit
        self._seconds = seconds
        self._message = message
        self._clock = clock
        self._uses: deque[float] = deque()

    def wait(self, count: int = 1) -> int:
        """Seconds until `count` more uses fit; 0 when they fit now."""
        now = self._clock()
        while self._uses and self._uses[0] + self._seconds <= now:
            self._uses.popleft()
        too_many = len(self._uses) + count - self._limit
        if too_many <= 0:
            return 0
        if count > self._limit:
            return self._seconds
        return max(1, math.ceil(self._uses[too_many - 1] + self._seconds - now))

    def take(self, count: int = 1) -> None:
        """Use the window `count` times, or raise LimitReached and use nothing."""
        wait = self.wait(count)
        if wait:
            raise LimitReached(self._message, wait)
        self._uses.extend([self._clock()] * count)

    def give_back(self, count: int) -> None:
        """Return uses that were taken but not needed."""
        for _ in range(min(count, len(self._uses))):
            self._uses.pop()


class UsageLimits:
    """Everything that costs computer time or money."""

    def __init__(self, *, parallel_jobs: int, reels_per_hour: int, paid_calls_per_day: int) -> None:
        self._parallel_jobs = parallel_jobs
        self._running = 0
        self.reels = SlidingWindow(
            reels_per_hour, seconds=HOUR, message="The limit of videos per hour is reached. Please try later."
        )
        self.paid_calls = SlidingWindow(
            paid_calls_per_day,
            seconds=DAY,
            message="Today's limit for the paid try-on service is reached. Please try again tomorrow.",
        )

    @contextmanager
    def one_video(self) -> Iterator[None]:
        """Hold one of the places for videos that are being made at the same time."""
        if self._running >= self._parallel_jobs:
            raise LimitReached(
                "Other videos are being made right now. Please try again in a minute.", BUSY_RETRY_SECONDS
            )
        self._running += 1
        try:
            yield
        finally:
            self._running -= 1
