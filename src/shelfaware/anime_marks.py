"""Which episodes of an anime count as watched (spec 0021).

Yamtrack keeps one number, the progress. It is how many different episodes were
watched; which ones is in `AnimeViewing`. A progress higher than the marks stands
for the lowest unmarked numbers, without a date, so old counts and imports need
no backfill. This module depends on the models only: everything that reads or
writes marks can use it.
"""

from django.db.models import F

from app.models import Anime, Status
from shelfaware.models import AnimeViewing


def counted(progress, marked):
    """Return the numbers that count as watched, from the progress and the marks."""
    marked = sorted(set(marked))
    if len(marked) >= progress:
        return set(marked[:progress])
    found = set(marked)
    number = 1
    while len(found) < progress:
        found.add(number)
        number += 1
    return found


def watched(entries):
    """Return the numbers watched of each entry, from (entry id, progress) pairs."""
    entries = list(entries)
    marked = {entry_id: [] for entry_id, _ in entries}
    for entry_id, number in AnimeViewing.objects.filter(
        entry_id__in=marked,
        number__isnull=False,
    ).values_list("entry_id", "number"):
        marked[entry_id].append(number)
    return {
        entry_id: counted(progress, marked[entry_id]) for entry_id, progress in entries
    }


def watched_by_item(user, item_ids):
    """Return the numbers watched in the latest entry of each anime."""
    latest = {
        item_id: (entry_id, progress)
        # The newest entry, which comes last, stands for the title.
        for entry_id, item_id, progress in Anime.objects.filter(
            user=user,
            item_id__in=item_ids,
        )
        .order_by("created_at", "id")
        .values_list("id", "item_id", "progress")
    }
    found = watched(latest.values())
    return {item_id: found[entry_id] for item_id, (entry_id, _) in latest.items()}


def following(numbers):
    """Return the next episode: the one after the highest watched."""
    return max(numbers, default=0) + 1


def settle(media, progress=None):
    """Store exactly the numbers a progress stands for, by default the entry's.

    The ones it adds are undated; the ones it takes back are the highest.
    """
    marked = marked_numbers(media)
    wanted = counted(media.progress if progress is None else progress, marked)
    if marked - wanted:
        AnimeViewing.objects.filter(entry=media, number__in=marked - wanted).delete()
    add(media, sorted(wanted - marked), None)


def latest_viewing(media, **which):
    """Return the latest viewing of one episode of an entry, dated ones first."""
    return (
        AnimeViewing.objects.filter(entry=media, **which)
        .order_by(F("watched_at").desc(nulls_last=True), "-created_at", "-id")
        .first()
    )


def add(media, numbers, when):
    """Record one viewing of each of these numbers."""
    AnimeViewing.objects.bulk_create(
        [
            AnimeViewing(entry=media, number=number, watched_at=when)
            for number in numbers
        ],
    )


def marked_numbers(media):
    """Return the numbers that have a mark."""
    return set(
        AnimeViewing.objects.filter(entry=media, number__isnull=False).values_list(
            "number",
            flat=True,
        ),
    )


def missing(media, total):
    """Return the numbers up to `total` the entry has not watched."""
    have = watched([(media.pk, media.progress)])[media.pk]
    return [number for number in range(1, total + 1) if number not in have]


def rows_of(media):
    """Return every mark of an entry, to be put back by an undo."""
    return sorted(
        (
            [number, special, when.isoformat() if when else None]
            for number, special, when in AnimeViewing.objects.filter(
                entry=media,
            ).values_list("number", "special", "watched_at")
        ),
        key=lambda row: (row[0] or 0, row[1] or 0, row[2] or ""),
    )


def restore(media, rows):
    """Make the marks of an entry these again."""
    AnimeViewing.objects.filter(entry=media).delete()
    AnimeViewing.objects.bulk_create(
        [
            AnimeViewing(entry=media, number=number, special=special, watched_at=when)
            for number, special, when in rows
        ],
    )


def progress_saved(media, now):
    """Carry to the marks a progress saved by Yamtrack itself.

    What this fork writes marks first, so there is nothing to carry. A rise is
    dated now, as something watched on Yamtrack's screens; several at once that
    completed the title carry no date, as nobody said when.
    """
    if not media.tracker.has_changed("progress"):
        return
    if len(marked_numbers(media)) == media.progress:
        return
    before = media.tracker.previous("progress") or 0
    settle(media, before)
    rise = media.progress - before
    if rise <= 0:
        settle(media)
        return
    completed = (
        media.tracker.has_changed("status") and media.status == Status.COMPLETED.value
    )
    marked = marked_numbers(media)
    numbers = []
    number = 1
    while len(marked) + len(numbers) < media.progress:
        if number not in marked:
            numbers.append(number)
        number += 1
    add(media, numbers, None if completed and rise > 1 else now)
