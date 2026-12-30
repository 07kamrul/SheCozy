"""One-time cleanup of customer logins that a stranger may have set.

Before registering required an SMS code, anyone could register someone else's number, and their password
kept working after the owner signed in by SMS. Such an account looks like any other, so for all customer
accounts from before that update this clears every login that is not proven, and signs the customer out:

- Number confirmed by SMS: the password and the Google/Facebook links. The owner signs in with an SMS
  code.
- Number never confirmed, Google/Facebook linked: the password only. The link is proven, and it is the only
  way back in if the number was mistyped.

A never confirmed number with only a password is left alone: auth.service clears it at the first SMS login.

Run: python -m app.clear_old_logins            (shows the numbers, changes nothing)
     python -m app.clear_old_logins --apply    (cannot be undone)
"""

import argparse
import asyncio
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import ColumnElement, and_, delete, false, func, not_, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import get_settings
from app.core.db import SessionFactory
from app.modules.users.models import AuditLog, RefreshToken, User, UserIdentity

CODES_REQUIRED = "phone_codes_required"
CLEARED = "clear_old_logins"


@dataclass(frozen=True)
class Group:
    label: str
    accounts: ColumnElement[bool]
    clears_password: bool = False
    clears_links: bool = False


async def _first_time(db: AsyncSession, action: str) -> datetime | None:
    entries = select(func.min(AuditLog.created_at)).where(
        AuditLog.entity_type == "users", AuditLog.action == action
    )
    return (await db.execute(entries)).scalar_one()


async def record_codes_required(db: AsyncSession) -> None:
    """Log when registering began to require an SMS code. Called on every start; only the first one counts."""
    if await _first_time(db, CODES_REQUIRED) is None:
        note = "Registering requires an SMS code from now on"
        record_audit(db, None, CODES_REQUIRED, "users", None, note=note)


def _groups(updated_at: datetime, is_first_run: bool, include_unconfirmed: bool) -> list[Group]:
    has_password = User.password_hash.is_not(None)
    has_link = User.id.in_(select(UserIdentity.user_id))
    has_phone = and_(User.kind == "customer", User.phone.is_not(None))
    confirmed = and_(
        has_phone, User.is_phone_verified, User.created_at < updated_at, or_(has_password, has_link)
    )
    # The update confirms the number whenever it sets a password, so these are all from before it.
    unconfirmed = and_(has_phone, not_(User.is_phone_verified))
    google_only = and_(User.kind == "customer", User.phone.is_(None), User.status != "deleted", has_link)
    if include_unconfirmed:
        others = [
            Group(
                "number never confirmed: password and Google/Facebook links",
                and_(unconfirmed, or_(has_password, has_link)),
                clears_password=True,
                clears_links=True,
            )
        ]
    else:
        others = [
            Group(
                "number never confirmed, but Google/Facebook linked: password only",
                and_(unconfirmed, has_password, has_link),
                clears_password=True,
            ),
            Group("number never confirmed, only a password", and_(unconfirmed, has_password, not_(has_link))),
        ]
    return [
        Group(
            "number confirmed by SMS: password and Google/Facebook links",
            # Later runs must not clear the passwords these customers have set since.
            confirmed if is_first_run else false(),
            clears_password=True,
            clears_links=True,
        ),
        *others,
        Group("no phone number, only Google/Facebook", google_only),
    ]


async def _clear(db: AsyncSession, group: Group) -> None:
    ids = select(User.id).where(group.accounts)
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id.in_(ids), RefreshToken.revoked_at.is_(None))
        .values(revoked_at=func.now())
    )
    if group.clears_links:
        await db.execute(delete(UserIdentity).where(UserIdentity.user_id.in_(ids)))
    await db.execute(update(User).where(group.accounts).values(password_hash=None))


def _print_numbers(
    counts: list[tuple[Group, int]], updated_at: datetime, cleared_at: datetime | None
) -> None:
    print(f"Customer accounts from before the update ({updated_at.astimezone(UTC):%Y-%m-%d %H:%M} UTC)")
    for title, is_cleared in (("To clear and sign out:", True), ("Left alone:", False)):
        print(f"\n{title}")
        for group, count in counts:
            if group.clears_password == is_cleared:
                print(f"{count:>7}  {group.label}")
    if cleared_at:
        print(f"\nConfirmed numbers were already cleared on {cleared_at.astimezone(UTC):%Y-%m-%d}.")
    print()


async def main(apply: bool = False, include_unconfirmed: bool = False) -> None:
    settings = get_settings()
    can_text = settings.sms_provider != "console" and settings.sms_api_key and settings.sms_sender_id
    if apply and not can_text:
        raise SystemExit(
            "Nothing was changed. Set up SMS first (SC_SMS_PROVIDER, SC_SMS_API_KEY, SC_SMS_SENDER_ID): "
            "these customers need a code to get back in."
        )
    async with SessionFactory() as db:
        updated_at, cleared_at = await _first_time(db, CODES_REQUIRED), await _first_time(db, CLEARED)
        if updated_at is None:
            raise SystemExit(
                "Nothing was changed. The time of the update is not recorded yet: "
                "run `python -m app.seed --base-only`, then try again."
            )
        groups = _groups(updated_at, cleared_at is None, include_unconfirmed)
        counts = [
            (group, (await db.execute(select(func.count(User.id)).where(group.accounts))).scalar_one())
            for group in groups
        ]
        _print_numbers(counts, updated_at, cleared_at)
        if not apply:
            print("Nothing was changed. Back up the database, then run this again with --apply.")
            return
        for group in groups:
            if group.clears_password:
                await _clear(db, group)
        cleared = {group.label: count for group, count in counts if group.clears_password}
        record_audit(db, None, CLEARED, "users", None, after=cleared)
        await db.commit()
    print(f"Done. Anyone still signed in is out within {settings.access_token_seconds // 60} minutes.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Clear customer logins that a stranger may have set.")
    parser.add_argument("--apply", action="store_true", help="Make the changes. This cannot be undone.")
    parser.add_argument(
        "--include-unconfirmed",
        action="store_true",
        help="Also clear every account whose number was never confirmed by SMS. "
        "Customers who mistyped their number cannot get back in.",
    )
    args = parser.parse_args()
    asyncio.run(main(apply=args.apply, include_unconfirmed=args.include_unconfirmed))
