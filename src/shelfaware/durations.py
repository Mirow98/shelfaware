"""How long each thing takes, which Yamtrack does not store.

Fetched in the background (see tasks.py) or by a command, never while
answering a request.
"""

import logging
import re
import time
from datetime import timedelta

import requests
from django.db.models import F, Q
from django.utils import timezone

from app.models import (
    Anime,
    Episode,
    Game,
    Item,
    MediaTypes,
    Movie,
    Sources,
    Status,
)
from app.providers import services
from shelfaware.models import ItemDuration

logger = logging.getLogger(__name__)

# What the provider did not know may be filled in later.
RETRY_AFTER = timedelta(days=30)
NOT_FOUND = 404
# Games being followed: their time to beat draws the bar on "Continuar".
FOLLOWED = (Status.IN_PROGRESS.value, Status.PAUSED.value)


def read_minutes(duration):
    """Read the providers' duration texts: "1h 58m", "58m", "24 min"."""
    found = re.fullmatch(r"(?:(\d+)h)?\s*(?:(\d+)\s*m(?:in)?)?", str(duration or ""))
    if not found or not any(found.groups()):
        return None
    hours, minutes = (int(value or 0) for value in found.groups())
    return hours * 60 + minutes or None


def time_to_beat(times):
    """Turn IGDB's seconds into minutes, under names that say what they are."""
    names = (("hastily", "story"), ("normally", "normal"), ("completely", "complete"))
    found = {name: round(times[key] / 60) for key, name in names if times.get(key)}
    return {name: found.get(name) for _, name in names} if found else None


def pending_items():
    """Return what is counted in time and has no duration yet, or an old blank."""
    wanted = (
        Q(id__in=Movie.objects.filter(end_date__isnull=False).values("item_id"))
        # Specials are not counted anywhere.
        | Q(
            id__in=Episode.objects.filter(item__season_number__gt=0).values("item_id"),
        )
        | Q(id__in=Anime.objects.filter(progress__gt=0).values("item_id"))
        | Q(id__in=Game.objects.filter(status__in=FOLLOWED).values("item_id"))
    )
    due = Q(shelfaware_duration__isnull=True) | Q(
        shelfaware_duration__minutes__isnull=True,
        shelfaware_duration__checked_at__lt=timezone.now() - RETRY_AFTER,
    )
    return (
        Item.objects.filter(wanted, due)
        # Typed by hand: there is nobody to ask.
        .exclude(source=Sources.MANUAL.value)
        # Never asked before what came back blank.
        .order_by(
            F("shelfaware_duration__checked_at").asc(nulls_first=True),
            "media_type",
            "-id",
        )
    )


def _requests(items):
    """Group what one request answers: a title, or the episodes of one season."""
    groups = {}
    for item in items:
        key = (
            (item.source, item.media_id, item.season_number)
            if item.media_type == MediaTypes.EPISODE.value
            else item.id
        )
        groups.setdefault(key, []).append(item)
    return groups.values()


def _ask(items):
    """Return the minutes of each item of one request, None when unknown."""
    first = items[0]
    if first.media_type == MediaTypes.EPISODE.value:
        data = services.get_media_metadata(
            MediaTypes.SEASON.value,
            first.media_id,
            first.source,
            [first.season_number],
        )
        runtimes = {
            one["episode_number"]: one.get("runtime")
            for one in data.get("episodes") or []
        }
        return {item: runtimes.get(item.episode_number) or None for item in items}

    data = services.get_media_metadata(first.media_type, first.media_id, first.source)
    if first.media_type == MediaTypes.GAME.value:
        found = time_to_beat(data.get("time_to_beat") or {})
        return {first: found and found["normal"]}
    return {first: read_minutes((data.get("details") or {}).get("runtime"))}


def fetch_pending(limit=None, seconds=None, skip=()):
    """Fill what is missing; return how many were found, blank, and who failed.

    A provider that does not answer is left alone for the rest of the run, so
    one being down does not hold the others; `skip` names those already down.
    """
    deadline = None if seconds is None else time.monotonic() + seconds
    down = set(skip)
    found = blank = 0
    # A list, not a cursor: SQLite would hold the read open while we write.
    for items in _requests(list(pending_items().exclude(source__in=down)[:limit])):
        if deadline is not None and time.monotonic() >= deadline:
            break
        source = items[0].source
        if source in down:
            continue
        try:
            answers = _ask(items)
        except services.ProviderAPIError as error:
            if error.status_code != NOT_FOUND:
                down.add(source)
                continue
            answers = dict.fromkeys(items)
        except requests.RequestException:
            logger.warning("No answer from %s", source, exc_info=True)
            down.add(source)
            continue
        except (AttributeError, IndexError, KeyError, TypeError, ValueError):
            # One odd answer must not stop everything behind it, run after run.
            logger.exception("Unreadable duration of %s", items[0])
            answers = dict.fromkeys(items)
        for item, minutes in answers.items():
            ItemDuration.objects.update_or_create(
                item=item,
                defaults={"minutes": minutes},
            )
            found += bool(minutes)
            blank += not minutes
    return found, blank, down
