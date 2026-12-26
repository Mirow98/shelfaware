"""What the user watched, played and read, and on which day.

Read from the records as they are now, so what was deleted, undone or corrected
leaves with it. Nothing here changes anything.
"""

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from datetime import time as clock

from django.apps import apps
from django.db.models import Q
from django.utils import timezone

from app.models import Episode, MediaTypes, Status
from shelfaware.models import AnimeViewing

# Written in Yamtrack's history when a viewing is logged here as one more. An
# entry born complete is otherwise an import, and counts on no day.
REWATCH = "shelfaware: watched again"
# Written beside an increase when the user told the day it was seen. The record
# keeps its own moment, so the history stays in the order things were done.
SEEN_ON = "shelfaware: seen "
UNDATED = "undated"
# An increase the user said has no date.
NO_DAY = object()

# Their progress is what was consumed: a day gets what it went up by.
PROGRESS_TYPES = (
    MediaTypes.ANIME.value,
    MediaTypes.GAME.value,
    MediaTypes.MANGA.value,
    MediaTypes.COMIC.value,
    MediaTypes.BOOK.value,
    MediaTypes.BOARDGAME.value,
)


@dataclass(frozen=True)
class Done:
    """Something consumed on one day."""

    # None for what `everything` found with no date.
    day: date | None
    media_type: str
    # The title: for an episode, its series.
    item_id: int
    # What has a duration: the movie, the episode or the anime itself.
    part_id: int
    # Films or episodes; minutes for a game; chapters, issues, pages or plays.
    amount: int
    # The number the progress reached with it, for what is followed by one.
    upto: int | None = None


def seen_on(when):
    """Return what to write beside an increase seen then, None for no date."""
    return SEEN_ON + (when.isoformat() if when else UNDATED)


def _told(reason, recorded_at):
    """Return when an increase was seen: what the user told, else when written."""
    if not reason or not reason.startswith(SEEN_ON):
        return recorded_at
    value = reason.removeprefix(SEEN_ON)
    return NO_DAY if value == UNDATED else datetime.fromisoformat(value)


def sessions(media_type, entry_ids):
    """Return (date, amount, entry id, reached) for each increase that stands.

    Read from Yamtrack's history. The record that created an entry does not
    count (an import brings everything at once), unless it was logged here as
    watched again, and then it counts on the date of the viewing. A decrease
    cancels the latest increase, so what was undone disappears.
    """
    model = apps.get_model("app", media_type)
    records = (
        model.history.model.objects.filter(id__in=entry_ids)
        .order_by("history_date", "history_id")
        .values_list(
            "id",
            "history_date",
            "progress",
            "end_date",
            "history_change_reason",
        )
    )
    before = {}
    viewed_on = {}
    stacks = {}
    for entry_id, recorded_at, progress, end_date, reason in records:
        previous = before.get(entry_id)
        before[entry_id] = progress
        viewed_on[entry_id] = end_date
        stack = stacks.setdefault(entry_id, [])
        if previous is None:
            if reason == REWATCH and progress:
                # None: the date of the viewing, which may still be edited.
                stack.append([None, progress, progress])
            continue
        change = progress - previous
        if change > 0:
            stack.append([_told(reason, recorded_at), change, progress])
        while change < 0 and stack:
            taken = min(-change, stack[-1][1])
            stack[-1][1] -= taken
            stack[-1][2] -= taken
            change += taken
            if not stack[-1][1]:
                stack.pop()

    found = [
        (recorded_at or viewed_on[entry_id], amount, entry_id, upto)
        for entry_id, stack in stacks.items()
        for recorded_at, amount, upto in stack
    ]
    # An undated viewing belongs to no day.
    return sorted(s for s in found if s[0] and s[0] is not NO_DAY)


def midnight(day):
    """Return the start of a day in the time zone of the instance."""
    return timezone.make_aware(datetime.combine(day, clock.min))


def _anime_viewings(user, start, end):
    """Return (item id, moment, number) of the episodes watched in a period.

    By the episodes marked, not by the rises of the counter.
    """
    return AnimeViewing.objects.filter(
        entry__user=user,
        number__isnull=False,
        watched_at__gte=start,
        watched_at__lt=end,
    ).values_list("entry__item_id", "watched_at", "number")


def done(user, first, last, types):
    """Return what was consumed from `first` to `last`, days included.

    Days are those of the instance's time zone. `types` limits the media types.
    """
    start, end = midnight(first), midnight(last + timedelta(days=1))
    dated = {"end_date__gte": start, "end_date__lt": end}
    found = []

    def add(when, media_type, item_id, amount=1, part_id=None, upto=None):
        day = timezone.localtime(when).date()
        found.append(Done(day, media_type, item_id, part_id or item_id, amount, upto))

    if MediaTypes.MOVIE.value in types:
        model = apps.get_model("app", MediaTypes.MOVIE.value)
        for item_id, when in model.objects.filter(user=user, **dated).values_list(
            "item_id",
            "end_date",
        ):
            add(when, MediaTypes.MOVIE.value, item_id)

    if MediaTypes.TV.value in types:
        episodes = Episode.objects.filter(
            related_season__user=user,
            # Specials count nowhere, as on the title page.
            related_season__item__season_number__gt=0,
            **dated,
        ).values_list("related_season__related_tv__item_id", "item_id", "end_date")
        for show_id, episode_id, when in episodes:
            add(when, MediaTypes.TV.value, show_id, part_id=episode_id)

    if MediaTypes.ANIME.value in types:
        for item_id, when, number in _anime_viewings(user, start, end):
            add(when, MediaTypes.ANIME.value, item_id, upto=number)

    for media_type in PROGRESS_TYPES:
        if media_type not in types or media_type == MediaTypes.ANIME.value:
            continue
        model = apps.get_model("app", media_type)
        mine = model.objects.filter(user=user)
        items = dict(mine.values_list("id", "item_id"))
        for when, amount, entry_id, upto in sessions(media_type, mine.values("id")):
            if start <= when < end:
                add(when, media_type, items[entry_id], amount, upto=upto)

    return found


def everything(user, types):
    """Return all that was consumed, dated or not, as the library holds it.

    Every completed or dated film, every episode and the progress of every
    entry, imports included. No day is told.
    """
    found = []

    def add(media_type, item_id, amount=1, part_id=None):
        found.append(Done(None, media_type, item_id, part_id or item_id, amount))

    if MediaTypes.MOVIE.value in types:
        model = apps.get_model("app", MediaTypes.MOVIE.value)
        seen = model.objects.filter(
            Q(status=Status.COMPLETED.value) | Q(end_date__isnull=False),
            user=user,
        )
        for item_id in seen.values_list("item_id", flat=True):
            add(MediaTypes.MOVIE.value, item_id)

    if MediaTypes.TV.value in types:
        episodes = Episode.objects.filter(
            related_season__user=user,
            related_season__item__season_number__gt=0,
        ).values_list("related_season__related_tv__item_id", "item_id")
        for show_id, episode_id in episodes:
            add(MediaTypes.TV.value, show_id, part_id=episode_id)

    for media_type in PROGRESS_TYPES:
        if media_type not in types:
            continue
        model = apps.get_model("app", media_type)
        entries = model.objects.filter(user=user, progress__gt=0)
        for item_id, progress in entries.values_list("item_id", "progress"):
            add(media_type, item_id, progress)

    return found
