"""Genres, episodes, years, platforms and companies: what Yamtrack does not store.

Fetched in the background (see tasks.py) or by a command, never while
answering a request.
"""

import re
from datetime import timedelta

from django.apps import apps
from django.db.models import F, Q
from django.utils import timezone

from app.models import Item, MediaTypes, Sources
from app.providers import services
from lists.models import CustomListItem
from shelfaware import companies
from shelfaware.durations import RETRY_AFTER, ask_providers
from shelfaware.library import LIBRARY_TYPES
from shelfaware.models import ItemInfo

# Those whose number of episodes is what says how long they are.
EPISODIC_TYPES = (MediaTypes.TV.value, MediaTypes.ANIME.value)
# Some sources list dozens of subjects; the first ones say what it is.
MOST_GENRES = 12
# Where each source says when a title came out.
DATE_KEYS = (
    "release_date",
    "first_air_date",
    "start_date",
    "publish_date",
    "year",
)
YEAR = re.compile(r"(?<!\d)(1[5-9]\d\d|20\d\d)(?!\d)")
WRITTEN = re.compile(r"\d{4}(-\d\d(-\d\d)?)?")
# How often the date of what is not out yet is asked again.
COMING_AGE = timedelta(days=7)


def release_year(details):
    """Return the year in the first date a source gives, however it writes it."""
    for key in DATE_KEYS:
        if found := YEAR.search(str(details.get(key) or "")):
            return int(found[1])
    return None


def release_date(details):
    """Return the first date a source gives, as precise as it gives it, or ""."""
    for key in DATE_KEYS:
        found = str(details.get(key) or "")[:10].strip()
        if WRITTEN.fullmatch(found):
            return found
    return ""


def pending_items():
    """Return the titles with nothing stored yet, part of it, or an old blank."""
    tracked = Q()
    for media_type in LIBRARY_TYPES:
        model = apps.get_model("app", media_type)
        tracked |= Q(id__in=model.objects.values("item_id"))
    # What is on a list says how long it takes (spec 0026).
    tracked |= Q(id__in=CustomListItem.objects.values("item_id"))
    blank = Q(shelfaware_info__genres=[]) | Q(
        media_type__in=EPISODIC_TYPES,
        shelfaware_info__episodes__isnull=True,
    )
    today = timezone.localdate().isoformat()
    # A date to come, or a month or year still going: it may move or get a day.
    coming = Q(shelfaware_info__released_on__gt=today) | Q(
        shelfaware_info__released_on__in=(today[:4], today[:7]),
    )
    due = (
        Q(shelfaware_info__isnull=True)
        | Q(shelfaware_info__detailed=False)
        | (blank & Q(shelfaware_info__checked_at__lt=timezone.now() - RETRY_AFTER))
        | (coming & Q(shelfaware_info__checked_at__lt=timezone.now() - COMING_AGE))
    )
    return (
        Item.objects.filter(tracked, due)
        # Typed by hand: there is nobody to ask.
        .exclude(source=Sources.MANUAL.value)
        # Never asked before what came back blank.
        .order_by(
            F("shelfaware_info__checked_at").asc(nulls_first=True),
            "media_type",
            "-id",
        )
    )


def _ask(items):
    """Return what is kept of one title."""
    item = items[0]
    data = services.get_media_metadata(item.media_type, item.media_id, item.source)
    genres = [str(name) for name in data.get("genres") or [] if name]
    episodes = data.get("max_progress") if item.media_type in EPISODIC_TYPES else None
    details = data.get("details") or {}
    platforms = (
        details.get("platforms") if item.media_type == MediaTypes.GAME.value else None
    )
    return {
        "genres": genres[:MOST_GENRES],
        "episodes": episodes or None,
        "year": release_year(details),
        "released_on": release_date(details),
        "platforms": [str(name) for name in platforms or [] if name],
        **companies.ask(item.media_type, item.source, item.media_id, details),
    }


def fetch_pending(limit=None, seconds=None, skip=()):
    """Fill what is missing; return how many were found, blank, and who failed.

    `skip` names the providers already known to be down.
    """
    down = set(skip)
    found = blank = 0
    # A list, not a cursor: SQLite would hold the read open while we write.
    groups = [[item] for item in pending_items().exclude(source__in=down)[:limit]]
    for (item,), answer in ask_providers(groups, _ask, down, seconds):
        # A provider that knows nothing does not erase what was stored before.
        stored, _ = ItemInfo.objects.update_or_create(
            item=item,
            defaults={**(answer or {}), "detailed": True},
        )
        found += bool(stored.genres)
        blank += not stored.genres
    return found, blank, down
