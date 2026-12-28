"""What the screen of an import shows. Nothing here changes anything."""

from django.apps import apps
from django.db.models import Count, Max, Q

from app.models import MediaTypes, Sources, Status
from shelfaware import actions
from shelfaware.letterboxd import WANTED
from shelfaware.models import StreamingTitle, StreamingViewing, SyncBatch
from shelfaware.streaming import approval, decisions

STATE = StreamingViewing.State
# Under a title in doubt they wait for the user, not for the job.
WAITING = Q(state=STATE.PENDING, title__state=StreamingTitle.State.REVIEW)
TO_RECORD = Q(state__in=(STATE.READY, STATE.AGAIN, STATE.DATING))
# A title to be watched is no viewing: it has a group of its own.
VIEWING = ~Q(item_key=WANTED)
# The groups the screen counts viewings in.
COUNTED = {
    "ready": TO_RECORD & VIEWING,
    "recorded": Q(state=STATE.RECORDED) & VIEWING,
    "present": Q(state=STATE.PRESENT),
    "rewatch": Q(state=STATE.AGAIN),
    "dated": Q(state=STATE.DATING) | Q(state=STATE.RECORDED, entry_type="dated"),
    "review": Q(state=STATE.REVIEW) | WAITING,
    "unfinished": Q(state=STATE.UNFINISHED),
    "ignored": Q(state__in=(STATE.IGNORED, STATE.LEFT)),
    "disabled": Q(state=STATE.DISABLED),
    "series": Q(state=STATE.SERIES),
    "wanted": Q(item_key=WANTED, state__in=(STATE.READY, STATE.RECORDED)),
}
# A film kept as anime is still a film: the title says what it is.
MOVIES = (
    Q(title__kind=StreamingTitle.Kind.MOVIE)
    | Q(title__media_type=MediaTypes.MOVIE.value)
    | Q(media_type=MediaTypes.MOVIE.value)
)


def _received(batch):
    """Return the viewings of an import that stand: not the undone ones."""
    return batch.viewings.exclude(state=STATE.UNDONE)


def _counts(viewings):
    wanted = {name: Count("id", filter=query) for name, query in COUNTED.items()}
    wanted["total"] = Count("id")
    wanted["movies"] = Count("id", filter=COUNTED["ready"] & MOVIES)
    wanted["recorded_movies"] = Count("id", filter=COUNTED["recorded"] & MOVIES)
    return viewings.aggregate(**wanted)


def _progress(batch, counts):
    """Say how far the job is, in viewings it has dealt with."""
    if batch.state == SyncBatch.State.RECOGNISING:
        left = batch.viewings.filter(state=STATE.PENDING).exclude(WAITING).count()
    elif batch.state == SyncBatch.State.RECORDING:
        left = batch.viewings.filter(TO_RECORD).count()
    else:
        left = 0
    return {"done": counts["total"] - left, "total": counts["total"]}


def _doubts(batch):
    """Return how many titles of an import have something to be answered."""
    owed = batch.viewings.filter(COUNTED["review"])
    return owed.values("title_id").distinct().count()


def listed(user, limit):
    """Return the latest imports, and older ones that still ask for something.

    The second value tells whether others are left out.
    """
    mine = SyncBatch.objects.filter(user=user)
    found = list(mine[:limit])
    owed = StreamingViewing.objects.filter(COUNTED["review"], title__user=user)
    ended = Q(state__in=(SyncBatch.State.DONE, SyncBatch.State.UNDONE))
    older = mine.exclude(pk__in=[batch.pk for batch in found]).filter(
        Q(pk__in=owed.values("batch_id")) | ~ended,
    )
    found += list(older)
    return found, mine.count() > len(found)


def pending(user):
    """Return how many things wait for the user: previews and titles in doubt."""
    previews = SyncBatch.objects.filter(user=user, state=SyncBatch.State.PREVIEW)
    owed = StreamingViewing.objects.filter(COUNTED["review"], title__user=user)
    titles = owed.exclude(batch__in=previews).values("title_id").distinct()
    return previews.count() + titles.count()


def batch_summary(batch):
    """Return the state of an import and how many viewings are in each group."""
    counts = _counts(_received(batch))
    return {
        "id": batch.pk,
        "service": batch.service,
        "origin": batch.origin,
        "stage": batch.state,
        "error": batch.error,
        "created_at": batch.created_at,
        "confirmed": batch.confirmed_at is not None,
        "approval": batch.approval,
        "restorable": decisions.restorable(batch),
        "trusted": batch.service in approval.TRUSTED,
        "repeated": batch.repeated,
        "invalid": batch.invalid,
        "counts": counts,
        "progress": _progress(batch, counts),
        "doubts": _doubts(batch),
    }


def title_data(title):
    """Return a title as the service names it and what it was recognised as."""
    return {
        "id": title.pk,
        "name": title.name,
        "named_kind": title.kind,
        "match": title.state,
        "media_type": title.media_type or None,
        "media_id": title.media_id or None,
        "matched_title": title.matched_title,
        "matched_year": title.matched_year,
        "image": title.image or None,
    }


def _status_change(user, latest):
    """Return the status a title of the library will leave, if it will."""
    media_type = latest["media_type"]
    if not media_type:
        return None
    source = (
        Sources.MAL.value
        if media_type == MediaTypes.ANIME.value
        else Sources.TMDB.value
    )
    entry = (
        apps.get_model("app", media_type)
        .objects.filter(
            user=user,
            item__media_id=latest["media_id"],
            item__source=source,
        )
        .order_by("-created_at", "-id")
        .first()
    )
    # The watchlist only adds: it moves nothing the library has.
    unchanging = latest["item_key"] == WANTED or entry is None
    unchanging = unchanging or entry.status == Status.COMPLETED.value
    if unchanging or not actions.moves_status(entry, latest["watched_at"]):
        return None
    return entry.status


def _days(batch):
    """Return, by title, how much is to be written or was left out on each date."""
    rows = (
        batch.viewings.filter(
            state__in=(STATE.READY, STATE.AGAIN, STATE.DATING, STATE.LEFT),
            day__isnull=False,
        )
        .values("title_id", "day", "state")
        .annotate(amount=Count("id"))
        .order_by("title_id", "day", "state")
    )
    found = {}
    for row in rows:
        day = found.setdefault(row["title_id"], {}).setdefault(
            row["day"],
            {"day": row["day"], "count": 0, "left_out": 0},
        )
        day["left_out" if row["state"] == STATE.LEFT else "count"] += row["amount"]
    return {title_id: list(days.values()) for title_id, days in found.items()}


def batch_titles(batch):
    """Return every title of an import with its counts, in alphabetical order."""
    days = _days(batch)
    rows = (
        _received(batch)
        .values("title_id")
        .annotate(
            **{name: Count("id", filter=query) for name, query in COUNTED.items()},
        )
    )
    counts = {row.pop("title_id"): row for row in rows.order_by("title_id")}
    # What the latest viewing to be recorded of each title points at.
    latest = {}
    # A viewing of what was seen before moves no status.
    moving = batch.viewings.filter(state=STATE.READY)
    ready = moving.values("title_id")
    newest = dict(
        ready.annotate(newest=Max("watched_at"))
        .order_by("title_id")
        .values_list("title_id", "newest"),
    )
    for viewing in moving.values(
        "title_id",
        "media_type",
        "media_id",
        "watched_at",
        "item_key",
    ):
        if viewing["watched_at"] == newest[viewing["title_id"]]:
            latest[viewing["title_id"]] = viewing

    titles = StreamingTitle.objects.filter(pk__in=counts).order_by("key", "id")
    return [
        title_data(title)
        | counts[title.pk]
        | {
            "days": days.get(title.pk, []),
            "status_change": _status_change(batch.user, latest[title.pk])
            if title.pk in latest
            else None,
        }
        for title in titles
    ]


def _viewing(row):
    return {
        "id": row.pk,
        "day": row.day,
        "season_name": row.season_name,
        "episode_name": row.episode_name,
        "season": row.season_number,
        "episode": row.episode_number,
    }


def _with_viewings(viewings):
    """Group viewings under their titles, the ones with most first."""
    groups = {}
    for row in viewings.select_related("title").order_by("watched_at", "id"):
        group = groups.setdefault(row.title_id, (row.title, []))
        group[1].append(_viewing(row))
    return [
        title_data(title) | {"viewings": found}
        for title, found in sorted(
            groups.values(),
            key=lambda group: (-len(group[1]), group[0].key),
        )
    ]


def review(user, batch=None):
    """Return everything of a user that waits for an answer, and what is ignored.

    With `batch`, only what that import waits for. A title in doubt is still
    counted with what every import brought: one answer is for them all.
    """
    mine = StreamingViewing.objects.filter(title__user=user)
    titles = StreamingTitle.objects.filter(
        user=user,
        state=StreamingTitle.State.REVIEW,
    )
    if batch:
        owed = batch.viewings.filter(COUNTED["review"])
        titles = titles.filter(pk__in=owed.values("title_id"))
        mine = mine.filter(batch=batch)
    doubts = (
        titles.annotate(amount=Count("viewings", filter=~Q(viewings__state=STATE.UNDONE)))
        # With everything discarded or undone there is nothing to answer about.
        .filter(amount__gt=0)
        .order_by("-amount", "key")
    )
    return {
        "titles": [
            title_data(title) | {"amount": title.amount, "candidates": title.candidates}
            for title in doubts
        ],
        "episodes": _with_viewings(mine.filter(state=STATE.REVIEW)),
        "ignored": [
            title_data(title)
            for title in StreamingTitle.objects.filter(
                user=user,
                state=StreamingTitle.State.IGNORED,
            ).order_by("key")
        ],
    }
