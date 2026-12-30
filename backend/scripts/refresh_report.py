"""What the clean-up commands print: one line for each kind of change."""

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


def named(what: str, names: Sequence[str]) -> str:
    """The text with its first names, such as "banners: Eid sale, New bras and 3 more"."""
    if not names:
        return what
    more = len(names) - MAX_NAMES
    return f"{what}: {', '.join(names[:MAX_NAMES])}{f' and {more} more' if more > 0 else ''}"


def _line(change: Change) -> str:
    return f"{change.count:>7}  {named(change.what, change.names)}"


def report(changes: Sequence[Change]) -> str:
    made = [_line(c) for c in changes if c.count and not c.is_note] or ["  Nothing left to change."]
    notes = [_line(c) for c in changes if c.is_note]
    return "\n".join(["What changes:", *made, "", "Left as it is:", *notes, ""])
