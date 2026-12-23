"""Genres and episode counts, which Yamtrack shows but does not store.

Fetched in the background (see tasks.py) or by a command, never while
answering a request.
"""

from django.apps import apps
from django.db.models import F, Q
from django.utils import timezone

from app.models import Item, MediaTypes, Sources
from app.providers import services
from shelfaware.durations import RETRY_AFTER, ask_providers
from shelfaware.library import LIBRARY_TYPES
from shelfaware.models import ItemInfo

# Those whose number of episodes is what says how long they are.
EPISODIC_TYPES = (MediaTypes.TV.value, MediaTypes.ANIME.value)
# Some sources list dozens of subjects; the first ones say what it is.
MOST_GENRES = 12


def pending_items():
    """Return the titles with nothing stored yet, or with an old blank."""
    tracked = Q()
    for media_type in LIBRARY_TYPES:
        model = apps.get_model("app", media_type)
        tracked |= Q(id__in=model.objects.values("item_id"))
    blank = Q(shelfaware_info__genres=[]) | Q(
        media_type__in=EPISODIC_TYPES,
        shelfaware_info__episodes__isnull=True,
    )
    due = Q(shelfaware_info__isnull=True) | (
        blank & Q(shelfaware_info__checked_at__lt=timezone.now() - RETRY_AFTER)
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
    """Return the genres and the number of episodes of one title."""
    item = items[0]
    data = services.get_media_metadata(item.media_type, item.media_id, item.source)
    genres = [str(name) for name in data.get("genres") or [] if name]
    episodes = data.get("max_progress") if item.media_type in EPISODIC_TYPES else None
    return {"genres": genres[:MOST_GENRES], "episodes": episodes or None}


def fetch_pending(limit=None, seconds=None, skip=()):
    """Fill what is missing; return how many were found, blank, and who failed.

    `skip` names the providers already known to be down.
    """
    down = set(skip)
    found = blank = 0
    # A list, not a cursor: SQLite would hold the read open while we write.
    groups = [[item] for item in pending_items().exclude(source__in=down)[:limit]]
    for (item,), answer in ask_providers(groups, _ask, down, seconds):
        known = answer or {"genres": [], "episodes": None}
        ItemInfo.objects.update_or_create(item=item, defaults=known)
        found += bool(known["genres"])
        blank += not known["genres"]
    return found, blank, down
