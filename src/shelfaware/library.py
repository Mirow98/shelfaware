"""Titles of a user's library, built on Yamtrack's own queries.

Every call into Yamtrack lives here, so a new upstream version that changes
them breaks in one place (and in this module's tests).
"""

from itertools import zip_longest

from django.apps import apps
from django.conf import settings
from django.db.models import Case, F, IntegerField, Max, Value, When

from app.models import BasicMedia, MediaTypes, Status
from app.templatetags.app_tags import media_url
from shelfaware.models import Favorite, TaggedItem
from users.models import MediaStatusChoices

# Seasons and episodes are represented by their series.
HIDDEN_TYPES = (MediaTypes.SEASON.value, MediaTypes.EPISODE.value)
LIBRARY_TYPES = [value for value in MediaTypes.values if value not in HIDDEN_TYPES]


def enabled_types(user):
    """Return the library media types the user has enabled, in Yamtrack's order."""
    return [
        value for value in user.get_enabled_media_types() if value not in HIDDEN_TYPES
    ]


def types_with_titles(user):
    """Return the enabled types the user has at least one title of."""
    return [
        value
        for value in enabled_types(user)
        if apps.get_model("app", value).objects.filter(user=user).exists()
    ]


def _media_of_type(user, media_type, limit):
    """Return one type's titles: in progress, then last finished, then last added."""
    queryset = BasicMedia.objects.get_media_list(
        user=user,
        media_type=media_type,
        status_filter=MediaStatusChoices.ALL,
        sort_filter=None,
    )
    if media_type == MediaTypes.TV.value:
        # A series has no end date of its own: it comes from its episodes.
        finished = Max("seasons__episodes__end_date")
    else:
        finished = F("end_date")
    return list(
        queryset.select_related("item__shelfaware_look")
        .annotate(
            shelf_group=Case(
                When(status=Status.IN_PROGRESS.value, then=Value(0)),
                default=Value(1),
                output_field=IntegerField(),
            ),
            shelf_finished=finished,
        )
        .order_by(
            "shelf_group",
            F("shelf_finished").desc(nulls_last=True),
            "-created_at",
            "-id",
        )[:limit],
    )


def _colors(item):
    """Return the spine colours, if they were read from the current cover."""
    look = getattr(item, "shelfaware_look", None)
    if look is None or not look.background or look.image != item.image:
        return None
    return {"background": look.background, "accent": look.accent, "text": look.text}


def _marks(user, item_ids):
    """Return the user's favourites and tags among these titles."""
    favorites = set(
        Favorite.objects.filter(user=user, item_id__in=item_ids).values_list(
            "item_id",
            flat=True,
        ),
    )
    tags = {}
    tagged = TaggedItem.objects.filter(tag__user=user, item_id__in=item_ids)
    for item_id, name in tagged.order_by("tag__key").values_list(
        "item_id",
        "tag__name",
    ):
        tags.setdefault(item_id, []).append(name)
    return favorites, tags


def describe(user, entries):
    """Describe media entries the way the front shows them."""
    favorites, tags = _marks(user, [entry.item_id for entry in entries])
    return [
        _title(entry)
        | {
            "favorite": entry.item_id in favorites,
            "tags": tags.get(entry.item_id, []),
        }
        for entry in entries
    ]


def _title(media):
    """Describe what Yamtrack knows about one media entry."""
    item = media.item
    image = item.image if item.image and item.image != settings.IMG_NONE else None
    return {
        "id": item.id,
        "media_type": item.media_type,
        "title": item.title,
        "image": image,
        "status": media.status,
        "score": float(media.score) if media.score is not None else None,
        "progress": media.progress,
        "yamtrack_url": media_url(item),
        "colors": _colors(item),
    }


def library_titles(user, media_type=None, limit=40):
    """Return up to `limit` titles of one type, or of all enabled types.

    With all types, they take turns: a large import of one of them (games with
    no dates, for instance) would otherwise fill the whole shelf.
    """
    allowed = enabled_types(user)
    types = [value for value in allowed if media_type in (None, value)]
    per_type = [_media_of_type(user, value, limit) for value in types]
    mixed = [media for turn in zip_longest(*per_type) for media in turn if media]
    return describe(user, mixed[:limit])
