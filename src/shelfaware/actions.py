"""Everything that changes a title, always limited to the user's own library."""

from decimal import Decimal

from django.apps import apps
from django.db import transaction
from django.db.models import Q
from django.http import Http404
from django.utils import timezone

from app.models import BasicMedia, Item, MediaTypes, Status
from lists.models import CustomList
from shelfaware.library import LIBRARY_TYPES
from shelfaware.models import Favorite, Tag, TaggedItem
from shelfaware.text import fold


def entry_for(user, item_id):
    """Return the user's latest entry of a title, the one the library shows.

    Raise Http404 when the title is not in their library.
    """
    item = Item.objects.filter(id=item_id, media_type__in=LIBRARY_TYPES).first()
    if item:
        model = apps.get_model("app", item.media_type)
        queryset = model.objects.filter(user=user, item=item).select_related(
            "item__shelfaware_look",
        )
        queryset = BasicMedia.objects._apply_prefetch_related(
            queryset,
            item.media_type,
        )
        entry = queryset.order_by("-created_at", "-id").first()
        if entry:
            return entry
    msg = "title not found"
    raise Http404(msg)


def set_favorite(user, item, *, favorite):
    """Mark or unmark a title."""
    if favorite:
        Favorite.objects.get_or_create(user=user, item=item)
    else:
        Favorite.objects.filter(user=user, item=item).delete()


def set_tags(user, item, names):
    """Make these the tags of a title, creating the new ones."""
    wanted = {}
    for name in names:
        clean = " ".join(name.split())
        if clean:
            wanted.setdefault(fold(clean), clean)

    tags = [
        Tag.objects.get_or_create(user=user, key=key, defaults={"name": name})[0]
        for key, name in wanted.items()
    ]
    TaggedItem.objects.filter(tag__user=user, item=item).exclude(tag__in=tags).delete()
    for tag in tags:
        TaggedItem.objects.get_or_create(tag=tag, item=item)
    # A tag nobody uses would only clutter the suggestions.
    Tag.objects.filter(user=user, tagged__isnull=True).delete()


def _stamp_dates(media):
    """Fill the dates the way Yamtrack's edit form does when the status changes."""
    # A series takes its dates from the episodes.
    if media.item.media_type == MediaTypes.TV.value:
        return
    now = timezone.now().replace(second=0, microsecond=0)
    if media.status == Status.COMPLETED.value and not media.end_date:
        media.end_date = now
    elif media.status == Status.IN_PROGRESS.value and not media.start_date:
        media.start_date = now


def _save_entry(user, entry, data):
    """Save status and score through Yamtrack's own model rules."""
    # A fresh instance: the prefetched one would keep stale seasons and episodes.
    media = type(entry).objects.select_related("item").get(pk=entry.pk, user=user)
    if "score" in data:
        score = data["score"]
        media.score = None if score is None else Decimal(str(score))
    if "status" in data and data["status"] != media.status:
        media.status = data["status"]
        _stamp_dates(media)
    media.save()


@transaction.atomic
def change(user, entry, data):
    """Apply the fields that came in the request."""
    if "status" in data or "score" in data:
        _save_entry(user, entry, data)
    if "favorite" in data:
        set_favorite(user, entry.item, favorite=data["favorite"])
    if "tags" in data:
        set_tags(user, entry.item, data["tags"])


def lists_of(user, item):
    """Return the user's lists, each saying whether it has the title."""
    return CustomList.objects.get_user_lists_with_item(user, item)


def set_list_membership(user, item, list_id, *, member):
    """Add the title to a list the user may edit, or take it out."""
    custom_list = (
        CustomList.objects.filter(Q(owner=user) | Q(collaborators=user), id=list_id)
        .distinct()
        .first()
    )
    if not custom_list:
        msg = "list not found"
        raise Http404(msg)
    if member:
        custom_list.items.add(item)
    else:
        custom_list.items.remove(item)


def tag_names(user):
    """Return the names of the tags in use, in alphabetical order."""
    tags = Tag.objects.filter(user=user, tagged__isnull=False).distinct()
    return [tag.name for tag in tags.order_by("key")]
