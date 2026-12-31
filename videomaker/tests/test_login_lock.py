"""Counting wrong logins: per address, per direct sender, with staff known, and without endless memory."""

from __future__ import annotations

import pytest

from app import login_lock
from app.login_lock import LoginLock
from tests.helpers import Clock

PROXY = "172.18.0.2"
STAFF = "203.0.113.7"
QUARTER = 15 * 60
DAY = 24 * 3600


def guess_from(lock: LoginLock, addresses: list[str]) -> None:
    for address in addresses:
        assert lock.wait(address, PROXY) == 0
        lock.count_wrong_login(address, PROXY)


def strangers(count: int) -> list[str]:
    return [f"stranger {number}" for number in range(count)]


def test_an_address_is_locked_after_ten_wrong_logins_and_free_again_after_a_quarter_of_an_hour() -> None:
    clock = Clock()
    lock = LoginLock(clock)
    guess_from(lock, [STAFF] * 10)
    clock.now += 60

    assert lock.wait(STAFF, PROXY) == QUARTER - 60
    assert lock.wait("somebody else", PROXY) == 0
    clock.now += QUARTER - 60
    assert lock.wait(STAFF, PROXY) == 0


def test_a_sender_is_locked_after_a_hundred_wrong_logins_whatever_addresses_it_names() -> None:
    clock = Clock()
    lock = LoginLock(clock)
    guess_from(lock, strangers(100))

    assert lock.wait("one more", PROXY) == QUARTER
    assert lock.wait("one more", "another sender") == 0
    clock.now += QUARTER
    assert lock.wait("one more", PROXY) == 0


def test_the_lock_of_a_sender_does_not_hold_back_an_address_where_staff_logged_in() -> None:
    lock = LoginLock(Clock())
    lock.remember_staff(STAFF)
    guess_from(lock, strangers(100))

    assert lock.wait(STAFF, PROXY) == 0


def test_wrong_logins_from_an_address_of_staff_are_still_counted_while_the_sender_is_locked() -> None:
    lock = LoginLock(Clock())
    lock.remember_staff(STAFF)
    guess_from(lock, [*strangers(100), *[STAFF] * 10])

    assert lock.wait(STAFF, PROXY) == QUARTER


def test_an_address_of_staff_is_forgotten_when_nobody_logs_in_there_for_a_week() -> None:
    clock = Clock()
    lock = LoginLock(clock)
    lock.remember_staff(STAFF)
    clock.now += 6 * DAY
    lock.remember_staff(STAFF)
    clock.now += 6 * DAY
    guess_from(lock, strangers(100))
    assert lock.wait(STAFF, PROXY) == 0

    clock.now += 1 * DAY
    guess_from(lock, strangers(100))

    assert lock.wait(STAFF, PROXY) == QUARTER


def test_the_oldest_names_are_forgotten_so_that_memory_stays_small(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(login_lock, "MAX_WATCHED_NAMES", 3)
    lock = LoginLock(Clock())
    guess_from(lock, ["first"] * 10)
    assert lock.wait("first", PROXY) == QUARTER

    guess_from(lock, ["second", "third", "fourth"])

    assert lock.wait("first", PROXY) == 0


def test_the_address_of_staff_that_was_used_last_is_kept(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(login_lock, "MAX_STAFF_ADDRESSES", 2)
    lock = LoginLock(Clock())
    for address in ("shop", "home", "shop", "phone"):
        lock.remember_staff(address)
    guess_from(lock, strangers(100))

    assert lock.wait("shop", PROXY) == 0
    assert lock.wait("phone", PROXY) == 0
    assert lock.wait("home", PROXY) == QUARTER
