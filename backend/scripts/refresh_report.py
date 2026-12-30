"""What scripts.refresh_store prints: one line for each kind of change."""

from collections.abc import Sequence
from dataclasses import dataclass

MAX_NAMES = 12


@dataclass(frozen=True)
class Change:
    count: int
    what: str
    names: Sequence[str] = ()
    is_note: bool = False  # tells what was left alone, so it is not a change


def note(count: int, what: str, names: Sequence[str] = ()) -> Change:
    return Change(count, what, names, is_note=True)


def _line(change: Change) -> str:
    shown = ", ".join(change.names[:MAX_NAMES])
    more = len(change.names) - MAX_NAMES
    names = f": {shown}{f' and {more} more' if more > 0 else ''}" if shown else ""
    return f"{change.count:>7}  {change.what}{names}"


def report(changes: Sequence[Change]) -> str:
    made = [_line(c) for c in changes if c.count and not c.is_note] or ["  Nothing left to change."]
    notes = [_line(c) for c in changes if c.is_note]
    return "\n".join(["What changes:", *made, "", "Left as it is:", *notes, ""])
