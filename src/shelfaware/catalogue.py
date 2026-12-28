"""Search of the online catalogue, through Yamtrack's providers."""

from django.apps import apps
from django.conf import settings
from django.utils import timezone

from app import config
from app.providers import services
from app.templatetags.app_tags import media_url
from shelfaware import sources, states
from shelfaware.text import fold


def default_source(media_type):
    """Return the provider Yamtrack searches first for a media type."""
    return config.get_default_source_name(media_type).value


def owned(user, media_type, source, media_ids):
    """Return the user's latest entry of each result already in the library."""
    model = apps.get_model("app", media_type)
    entries = model.objects.filter(
        user=user,
        item__source=source,
        item__media_type=media_type,
        item__media_id__in=media_ids,
    ).select_related("item")
    # The newest one comes last and wins.
    return {entry.item.media_id: entry for entry in entries.order_by("created_at")}


def _told(said, title):
    """Return the English name, the year and whether it is still to come."""
    found = {}
    english = said.get("english")
    if english and fold(english) != fold(title):
        found["english"] = english
    date = said.get("date") or ""
    if date[:4].isdigit():
        found["year"] = int(date[:4])
    # A date with no day is to come only from the next month on.
    today = timezone.localdate().isoformat()
    if said.get("upcoming") or date > today[: len(date)]:
        found["unreleased"] = True
    return found


def search(user, media_type, query, page=1):
    """Return one page of provider results, saying what the user already has."""
    source = default_source(media_type)
    data = services.search(media_type, query, page, source)
    # Yamtrack remembers the type searched last, for the next time.
    user.update_preference("last_search_type", media_type)

    results = data.get("results") or []
    mine = owned(user, media_type, source, [str(one["media_id"]) for one in results])
    ours = states.of(user, [entry.item_id for entry in mine.values()])
    said = sources.told_by_search(
        source,
        media_type,
        query,
        page,
        [str(one["media_id"]) for one in results],
    )
    found = []
    for one in results:
        entry = mine.get(str(one["media_id"]))
        image = one.get("image")
        found.append(
            {
                "media_type": media_type,
                "source": source,
                "media_id": str(one["media_id"]),
                "title": one["title"],
                "image": image if image and image != settings.IMG_NONE else None,
                "item_id": entry.item_id if entry else None,
                "status": states.shown(entry.status, ours.get(entry.item_id))
                if entry
                else None,
                "yamtrack_url": media_url(
                    {
                        "media_type": media_type,
                        "source": source,
                        "media_id": one["media_id"],
                        "title": one["title"],
                    },
                ),
                **_told(said.get(str(one["media_id"]), {}), one["title"]),
            },
        )
    return {
        "page": data.get("page", page),
        "total_pages": data.get("total_pages", 1),
        "results": found,
    }
