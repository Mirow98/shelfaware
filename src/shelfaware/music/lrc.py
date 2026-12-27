"""Lyrics with the time of each line, written as `[mm:ss.xx] words`."""

import re

TIME = r"\[(\d{1,3}):([0-5]?\d)(?:[.:](\d{1,3}))?\]"
MARKED = re.compile(rf"^\s*((?:{TIME}\s*)+)(.*)$")
# What some files say of themselves: `[ar:Somebody]`, `[length: 3:20]`.
ABOUT = re.compile(
    r"^\s*\[(?:ar|ti|al|au|lr|by|re|ve|tool|length|offset|la|id):.*\]\s*$"
)
# The time of a word inside its line.
WORD = re.compile(r"<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>\s*")


def _milliseconds(minutes, seconds, fraction):
    return (int(minutes) * 60 + int(seconds)) * 1000 + int(
        (fraction or "0").ljust(3, "0"),
    )


def lines(text):
    """Return [{"at": milliseconds or None, "text": words}] in the order sung.

    It is empty when no line has a time. A line without one stays after the line
    it was written after; a chorus written once with several times is repeated.
    """
    found = []
    last = 0
    marked = False
    for line in text.splitlines():
        if ABOUT.match(line):
            continue
        match = MARKED.match(line)
        if not match:
            found.append((last, {"at": None, "text": line.strip()}))
            continue
        marked = True
        words = WORD.sub("", match[5]).strip()
        for time in re.findall(TIME, match[1]):
            last = _milliseconds(*time)
            found.append((last, {"at": last, "text": words}))
    if not marked:
        return []
    return [line for _, line in sorted(found, key=lambda one: one[0])]


def plain(text):
    """Return the words alone."""
    timed = lines(text)
    if not timed:
        return text.strip()
    return "\n".join(line["text"] for line in timed).strip()
