"""Two statuses of our own beside the queue: owned, and wanted (spec 0014).

Yamtrack has one status for "planned". A record of ours on such a title says it
is not in the queue: it is at home with no plan yet, or not at hand yet. The
record counts only while the latest entry of the title is planned, so a status
given elsewhere wins. What changes without a signal (imports write in bulk) is
cleared later by `tidy_records`.
"""

from django.apps import apps

from app.models import MediaTypes, Status
from shelfaware.models import TitleState

OWNED = TitleState.State.OWNED.value
WANTED = TitleState.State.WANTED.value
# Every status the front can show, after Yamtrack's own.
SHOWN = [*Status.values, OWNED, WANTED]
# The note Yamtrack's Steam import leaves on what it brings.
STEAM_NOTE = "Imported from Steam"

PLANNING = Status.PLANNING.value
GAME = MediaTypes.GAME.value


def split(status):
    """Return the status Yamtrack keeps, and ours on top of it or None."""
    if status in TitleState.State.values:
        return PLANNING, status
    return status, None


def shown(status, state):
    """Return the status a title shows."""
    return state if state and status == PLANNING else status


def of(user, item_ids):
    """Return the record of each of these titles that has one, by item id."""
    records = TitleState.objects.filter(user=user, item_id__in=item_ids)
    return dict(records.values_list("item_id", "state"))


def held(user):
    """Return the item ids of what is planned but not in the queue."""
    return TitleState.objects.filter(user=user).values("item_id")


def put(user, item, state):
    """Give a planned title one of our statuses, or with None, none."""
    if state:
        TitleState.objects.update_or_create(
            user=user,
            item=item,
            defaults={"state": state},
        )
    else:
        TitleState.objects.filter(user=user, item=item).delete()


def _entries(user_id, media_type, item_ids):
    model = apps.get_model("app", media_type)
    entries = model.objects.filter(user_id=user_id, item_id__in=item_ids)
    return entries.order_by("created_at", "id")


def _latest_statuses(user_id, media_type, item_ids):
    """Return the status of the latest entry of each of these titles."""
    entries = _entries(user_id, media_type, item_ids)
    return dict(entries.values_list("item_id", "status"))


def forget_stale(records):
    """Delete the records whose title is no longer planned, or no longer there."""
    grouped = {}
    for record_id, user_id, item_id, media_type in records.values_list(
        "id",
        "user_id",
        "item_id",
        "item__media_type",
    ):
        grouped.setdefault((user_id, media_type), {})[item_id] = record_id

    stale = []
    for (user_id, media_type), mine in grouped.items():
        statuses = _latest_statuses(user_id, media_type, mine)
        stale += [
            record_id
            for item_id, record_id in mine.items()
            if statuses.get(item_id) != PLANNING
        ]
    if stale:
        TitleState.objects.filter(id__in=stale).delete()


def saved(entry, *, created):
    """Keep the record true after an entry is saved, wherever it was saved."""
    records = TitleState.objects.filter(user_id=entry.user_id, item_id=entry.item_id)
    if not records.exists():
        return
    others = type(entry).objects.filter(
        user_id=entry.user_id,
        item_id=entry.item_id,
    )
    if created and not others.exclude(pk=entry.pk).exists():
        # Added anew: what was said before it left the library does not return.
        records.delete()
    elif entry.status != PLANNING:
        forget_stale(records)


# --- The queue the Steam import filled --------------------------------------


def unplayed_imports(user):
    """Return the games Steam brought, never played and still in the queue."""
    if not user.game_enabled:
        return []
    games = apps.get_model("app", GAME).objects.filter(user=user)
    latest = {
        item_id: (status, progress, notes)
        for item_id, status, progress, notes in games.order_by(
            "created_at",
            "id",
        ).values_list("item_id", "status", "progress", "notes")
    }
    taken = set(held(user).values_list("item_id", flat=True))
    return [
        item_id
        for item_id, entry in latest.items()
        if entry == (PLANNING, 0, STEAM_NOTE) and item_id not in taken
    ]


def own_unplayed(user):
    """Move them all to owned; return their item ids."""
    item_ids = unplayed_imports(user)
    TitleState.objects.bulk_create(
        [TitleState(user=user, item_id=item_id, state=OWNED) for item_id in item_ids],
    )
    return item_ids


def give_back(user, item_ids):
    """Put these back in the queue; return how many still could be.

    One that got another status since is left as it is.
    """
    records = TitleState.objects.filter(user=user, item_id__in=item_ids, state=OWNED)
    forget_stale(records)
    count = records.count()
    records.delete()
    return count


# --- What Steam brings from now on ------------------------------------------


def games_of(user_id):
    """Return the item ids of a user's games."""
    games = apps.get_model("app", GAME).objects.filter(user_id=user_id)
    return set(games.values_list("item_id", flat=True))


def own_new_games(user_id, before):
    """Mark as owned the games added since `before` that were never played."""
    added = games_of(user_id) - before
    entries = _entries(user_id, GAME, added).filter(
        status=PLANNING,
        progress=0,
        notes=STEAM_NOTE,
    )
    TitleState.objects.bulk_create(
        [
            TitleState(user_id=user_id, item_id=item_id, state=OWNED)
            for item_id in set(entries.values_list("item_id", flat=True))
        ],
        ignore_conflicts=True,
    )
