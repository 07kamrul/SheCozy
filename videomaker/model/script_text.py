"""Finds the user's own script in the instruction and splits it over the scenes."""

from __future__ import annotations

import re

# script: "..." | “...” | '...' | ‘...’ | the rest of the line. A ' inside a word or before more text of the
# script is an apostrophe, so the single quotes end at the last one that is not followed by a letter.
SCRIPT = re.compile(
    r"""\bscript\s*:\s*(?:"([^"]+)"|“([^”]+)”|'(.+)'(?!\w)|‘(.+)’(?!\w)|([^\n]+))""",
    re.IGNORECASE | re.DOTALL,
)
# A dot ends a sentence only when a space follows (not in 1,250.50), and never after "Tk".
SENTENCE_END = re.compile(r"\s*[|\n]\s*|(?<=।)\s*|(?<!\btk\.)(?<=[.!?])\s+", re.IGNORECASE)


def take_script(instruction: str) -> tuple[str, str]:
    """Return the instruction without the script, and the script (empty when there is none)."""
    match = SCRIPT.search(instruction)
    if match is None:
        return instruction, ""
    script = next(group for group in match.groups() if group is not None)
    return f"{instruction[: match.start()]} {instruction[match.end() :]}", script.strip()


def split_script(script: str, scenes: int) -> list[str]:
    """One text per scene. Sentences that are left over join the last scene, so nothing is lost."""
    sentences = [part.strip() for part in SENTENCE_END.split(script) if part.strip()]
    texts = [*sentences[: scenes - 1], " ".join(sentences[scenes - 1 :])]
    return [text for text in (text.rstrip(" .।") for text in texts) if text]
