"""Limits: videos at once, videos per hour and paid provider calls per day."""

from __future__ import annotations

import pytest

from app.limits import LimitReached, SlidingWindow, UsageLimits


class Clock:
    """A clock the test moves by hand."""

    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_a_window_allows_its_limit_and_then_says_how_long_to_wait() -> None:
    clock = Clock()
    window = SlidingWindow(2, seconds=60, message="full", clock=clock)
    window.take()
    clock.now += 10
    window.take()

    with pytest.raises(LimitReached, match="full") as refused:
        window.take()

    assert refused.value.retry_after == 50


def test_a_window_opens_again_when_the_oldest_use_has_passed() -> None:
    clock = Clock()
    window = SlidingWindow(1, seconds=60, message="full", clock=clock)
    window.take()

    clock.now += 60

    window.take()


def test_a_refused_request_uses_nothing() -> None:
    window = SlidingWindow(3, seconds=60, message="full", clock=Clock())
    window.take(2)

    with pytest.raises(LimitReached):
        window.take(2)

    window.take(1)


def test_calls_that_were_not_made_are_given_back() -> None:
    window = SlidingWindow(3, seconds=60, message="full", clock=Clock())
    window.take(3)

    window.give_back(2)

    window.take(2)


def test_more_than_the_whole_limit_never_fits() -> None:
    window = SlidingWindow(0, seconds=60, message="full", clock=Clock())

    with pytest.raises(LimitReached) as refused:
        window.take()

    assert refused.value.retry_after == 60


def test_only_so_many_videos_are_made_at_once() -> None:
    limits = UsageLimits(parallel_jobs=1, reels_per_hour=10, paid_calls_per_day=10)

    with limits.one_video(), pytest.raises(LimitReached), limits.one_video():
        pytest.fail("a second video was started")


def test_a_failed_video_frees_its_place() -> None:
    limits = UsageLimits(parallel_jobs=1, reels_per_hour=10, paid_calls_per_day=10)

    with pytest.raises(RuntimeError), limits.one_video():
        raise RuntimeError("rendering failed")

    with limits.one_video():
        pass
