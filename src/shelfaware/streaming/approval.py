"""Whether a later sync of a service records by itself (spec 0027).

Only for the services trusted to. It still waits when something looks wrong:
dates that cannot be, or an episode going to a series that the library also has
as anime. Nothing here writes.
"""

from datetime import timedelta

from django.db.models import Q

from app.models import MediaTypes, Sources
from app.providers import services
from shelfaware import anime_info
from shelfaware.models import ItemDuration, StreamingViewing, SyncBatch
from shelfaware.streaming import matching, tmdb_data

STATE = StreamingViewing.State
APPROVAL = SyncBatch.Approval
TRUSTED = frozenset({"crunchyroll"})
# Less than this much watched is left unfinished.
FINISHED_FROM = 80
# Less than this much of an episode's length between the one before and it: the
# service told the dates of marking, not of watching (spec 0028).
CLOSE_SHARE = 0.5
DEFAULT_MINUTES = 24
# Further apart than this, no length matters.
WIDEST = timedelta(hours=3)
FINISHED = Q(progress__isnull=True) | Q(progress__gte=FINISHED_FROM)
TO_RECORD = (STATE.READY, STATE.AGAIN, STATE.DATING)


def _what(title_id, external_id, item_key):
    """Tell one item of the history from another; its two halves are one."""
    return title_id, external_id.split("#")[0] or item_key


def _stored_minutes(source, media_type, media_id):
    return (
        ItemDuration.objects.filter(
            item__source=source,
            item__media_type=media_type,
            item__media_id=media_id,
        )
        .values_list("minutes", flat=True)
        .first()
    )


def _anime_minutes(row, language):
    found = anime_info.fetch(row.media_id, language)
    episode = found and found["episodes"].get(row.episode_number)
    return (episode and episode["runtime"]) or _stored_minutes(
        Sources.MAL.value,
        MediaTypes.ANIME.value,
        row.media_id,
    )


def _series_minutes(row, language):
    for season in tmdb_data.show(row.media_id, language)["seasons"]:
        if season["number"] == row.season_number:
            for episode in season["episodes"]:
                if episode["number"] == row.episode_number:
                    return episode["runtime"]
    return None


def minutes_of(row, language):
    """Return how long what a viewing points at takes; the default if unknown."""
    found = None
    if row.media_id:
        try:
            if row.media_type == MediaTypes.ANIME.value:
                found = _anime_minutes(row, language)
            elif row.media_type == MediaTypes.TV.value:
                found = _series_minutes(row, language)
            elif row.media_type == MediaTypes.MOVIE.value:
                found = tmdb_data.movie(row.media_id, language)["runtime"]
        except (*anime_info.FAILURES, services.ProviderAPIError):
            # A provider that does not answer never stops a sync.
            found = None
    return found or DEFAULT_MINUTES


def close_dates(batch):
    """Tell whether a finished viewing to come is too close to the one before."""
    mine = dict(
        batch.viewings.filter(
            FINISHED,
            state__in=(STATE.PENDING, STATE.REVIEW, *TO_RECORD),
            watched_at__isnull=False,
        ).values_list("id", "watched_at"),
    )
    if not mine:
        return False
    around = StreamingViewing.objects.filter(
        FINISHED,
        title__user=batch.user,
        title__service=batch.service,
        watched_at__range=(min(mine.values()) - WIDEST, max(mine.values()) + WIDEST),
    ).exclude(state=STATE.UNDONE)
    items = {}
    for row in around:
        what = _what(row.title_id, row.external_id, row.item_key)
        items.setdefault((row.watched_at, what), []).append(row)

    language = tmdb_data.languages(batch.language)[0]
    seen = []
    for (when, what), rows in sorted(items.items(), key=lambda one: one[0][0]):
        before = next((one for one in reversed(seen) if one[1] != what), None)
        new = any(row.id in mine for row in rows)
        seen.append((when, what, new))
        if not before or not (new or before[2]) or when - before[0] >= WIDEST:
            continue
        length = sum(minutes_of(row, language) for row in rows)
        if when - before[0] < timedelta(minutes=length * CLOSE_SHARE):
            return True
    return False


def stray_series(batch):
    """Tell whether an episode goes to a series that the library has as anime.

    Even one followed as both: which one was meant is for the user to say.
    """
    user = batch.user
    if not user.anime_enabled:
        return False
    ids = batch.viewings.filter(
        state__in=TO_RECORD,
        media_type=MediaTypes.TV.value,
    ).values_list("media_id", flat=True)
    language = tmdb_data.languages(batch.language)[0]
    return any(
        matching.anime_of_series(user, media_id, tmdb_data.show(media_id, language))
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
