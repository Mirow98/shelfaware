"""Whether a later sync of a service records by itself (spec 0027).

Only for the services trusted to. It still waits when something looks wrong:
dates that cannot be, or an episode going to a series that the library follows
as anime. Nothing here writes.
"""

import bisect
from datetime import timedelta

from django.db.models import Q

from app.models import MediaTypes
from shelfaware.models import StreamingViewing, SyncBatch
from shelfaware.streaming import matching, tmdb_data

STATE = StreamingViewing.State
APPROVAL = SyncBatch.Approval
TRUSTED = frozenset({"crunchyroll"})
# Less than this much watched is left unfinished.
FINISHED_FROM = 80
# Two episodes are not finished this close together: the service told the dates
# of marking them, not of watching.
TOGETHER = timedelta(minutes=5)
FINISHED = Q(progress__isnull=True) | Q(progress__gte=FINISHED_FROM)
TO_RECORD = (STATE.READY, STATE.AGAIN, STATE.DATING)


def _what(title_id, external_id, item_key):
    """Tell one item of the history from another; its two halves are one."""
    return title_id, external_id.split("#")[0] or item_key


def close_dates(batch):
    """Tell whether a finished viewing to come is too close to another."""
    fields = ("watched_at", "title_id", "external_id", "item_key")
    mine = list(
        batch.viewings.filter(
            FINISHED,
            state__in=(STATE.PENDING, STATE.REVIEW, *TO_RECORD),
            watched_at__isnull=False,
        ).values_list(*fields),
    )
    if not mine:
        return False
    moments = [when for when, *_ in mine]
    around = StreamingViewing.objects.filter(
        FINISHED,
        title__user=batch.user,
        title__service=batch.service,
        watched_at__range=(min(moments) - TOGETHER, max(moments) + TOGETHER),
    ).exclude(state=STATE.UNDONE)
    seen = sorted(around.values_list(*fields), key=lambda row: row[0])
    times = [row[0] for row in seen]
    for when, *item in mine:
        start = bisect.bisect_right(times, when - TOGETHER)
        end = bisect.bisect_left(times, when + TOGETHER)
        if any(_what(*other) != _what(*item) for _, *other in seen[start:end]):
            return True
    return False


def stray_series(batch):
    """Tell whether an episode would open a series beside the anime of it."""
    user = batch.user
    if not user.anime_enabled:
        return False
    ids = batch.viewings.filter(
        state__in=TO_RECORD,
        media_type=MediaTypes.TV.value,
    ).values_list("media_id", flat=True)
    language = tmdb_data.languages(batch.language)[0]
    return any(
        not matching.followed_as_series(user, media_id)
        and matching.anime_of_series(
            user,
            media_id,
            tmdb_data.show(media_id, language),
        )
        for media_id in set(ids)
    )


def decide(batch):
    """Say how a sync that is not the first of its service goes on."""
    if batch.service not in TRUSTED:
        return APPROVAL.WAITED
    if close_dates(batch):
        return APPROVAL.DATES
    if stray_series(batch):
        return APPROVAL.SERIES
    return APPROVAL.AUTO
