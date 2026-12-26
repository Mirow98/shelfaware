"""Taking a batch of viewings from "received" to "in the library".

Recognise the titles, then the episodes, compare with the library and record.
Each title is one transaction, so a run can stop anywhere and go on later.
Writing to the library is done by actions.py and episodes.py.
"""

import logging
import time
from datetime import timedelta

import requests
from django.db import transaction
from django.http import Http404
from django.utils import timezone

from app.mixins import disable_fetch_releases
from app.models import TV, Anime, Episode, MediaTypes, Movie, Sources, Status
from app.providers.services import ProviderAPIError
from events.tasks import reload_calendar
from shelfaware import actions, anime_marks, episodes
from shelfaware.models import StreamingTitle, StreamingViewing, SyncBatch
from shelfaware.streaming import matching, tmdb_data

logger = logging.getLogger(__name__)

STATE = StreamingViewing.State
# Less than this much watched is left unfinished.
FINISHED_FROM = 80
# A sync that says nothing for this long is taken as it is.
QUIET_SYNC = timedelta(minutes=10)
PROVIDER_ERRORS = (ProviderAPIError, requests.RequestException)
# One odd title must not stop everything behind it.
ODD_ANSWERS = (AttributeError, IndexError, KeyError, TypeError, ValueError, Http404)
NOT_FOUND = 404
# States a batch still has work in.
RUNNING = (SyncBatch.State.RECOGNISING, SyncBatch.State.RECORDING)


# --- Recognising a viewing -------------------------------------------------


def _percentage(viewing, runtime):
    if viewing.progress is not None:
        return viewing.progress
    if viewing.seconds_watched is not None and runtime:
        return viewing.seconds_watched * 100 / (runtime * 60)
    return None


def _episode(viewing, title, language):
    """Find the episode of a matched series; None when unsure."""
    if viewing.answered:
        found = matching.episode_at(
            title.media_id,
            language,
            viewing.season,
            viewing.episode,
        )
        if found:
            return found
    episode_names = [viewing.episode_name] if viewing.episode_name else []
    if not episode_names and title.kind == StreamingTitle.Kind.UNKNOWN:
        episode_names = [rest for _, rest in matching.suffixes(title.name)]
    return matching.find_episode(
        title.media_id,
        language,
        season=viewing.season,
        episode=viewing.episode,
        season_size=viewing.season_size,
        season_name=viewing.season_name,
        episode_names=episode_names,
        air_date=viewing.air_date,
    )


def _as_anime(user, viewing, title, language):
    """Point a viewing at MyAnimeList when that is where it belongs."""
    if not user.anime_enabled:
        return
    if title.media_type == MediaTypes.MOVIE.value:
        # What the library already has as a movie stays a movie.
        if Movie.objects.filter(
            user=user,
            item__media_id=title.media_id,
            item__source=Sources.TMDB.value,
        ).exists():
            return
        mal_id = matching.anime_movie(title.media_id)
        target = mal_id and (mal_id, 1)
    else:
        # What the library already has as a series stays a series.
        if TV.objects.filter(
            user=user,
            item__media_id=title.media_id,
            item__source=Sources.TMDB.value,
        ).exists():
            return
        show = tmdb_data.show(title.media_id, tmdb_data.languages(language)[0])
        target = matching.anime_episode(
            title.media_id,
            show["tvdb_id"],
            viewing.season_number,
            viewing.episode_number,
        )
    if target:
        viewing.media_type = MediaTypes.ANIME.value
        viewing.media_id, viewing.episode_number = target
        viewing.season_number = None


def resolve(user, viewing, title, language):
    """Say what a viewing of a matched title is, or why it cannot be recorded."""
    viewing.media_type = title.media_type
    viewing.media_id = title.media_id
    viewing.season_number = viewing.episode_number = None
    viewing.state = STATE.PENDING

    if title.media_type == MediaTypes.TV.value:
        found = _episode(viewing, title, language)
        if not found:
            # A finished anime needs no episode: the library has all of them.
            done = matching.completed_as_anime(
                user,
                title.media_id,
                viewing.season_name,
                language,
            )
            viewing.state = STATE.PRESENT if done else STATE.REVIEW
            return
        viewing.season_number = found["season"]
        viewing.episode_number = found["number"]
        runtime = found["runtime"]
    else:
        runtime = None
        if viewing.progress is None and viewing.seconds_watched is not None:
            language = tmdb_data.languages(language)[0]
            runtime = tmdb_data.movie(title.media_id, language)["runtime"]

    percentage = _percentage(viewing, runtime)
    if percentage is not None and percentage < FINISHED_FROM:
        viewing.state = STATE.UNFINISHED
        return
    _as_anime(user, viewing, title, language)
    if not getattr(user, f"{viewing.media_type}_enabled", True):
        viewing.state = STATE.DISABLED


# --- Comparing with the library --------------------------------------------


def _by_hand(user, entry_type, records):
    """Turn (id, date) of records into (date, not created by an import)."""
    imported = set(
        StreamingViewing.objects.filter(
            title__user=user,
            entry_type=entry_type,
            entry_id__in=[pk for pk, _ in records],
        ).values_list("entry_id", flat=True),
    )
    return [(date, pk not in imported) for pk, date in records]


def _movie_records(user, viewing):
    """Return the viewings of a movie; None when this one changes nothing."""
    entries = list(
        Movie.objects.filter(
            user=user,
            item__media_id=viewing.media_id,
            item__source=Sources.TMDB.value,
        ).order_by("-created_at", "-id"),
    )
    if not entries:
        return []
    latest = entries[0]
    set_aside = (Status.PAUSED.value, Status.DROPPED.value)
    if latest.status in set_aside and not actions.moves_status(
        latest,
        viewing.watched_at,
    ):
        return None
    done = Status.COMPLETED.value
    seen = [(e.pk, e.end_date) for e in entries if e.status == done]
    return _by_hand(user, "movie", seen)


def _library_records(user, viewing):
    """Return (date, by hand) for what the library has of a movie or episode."""
    if viewing.media_type == MediaTypes.MOVIE.value:
        return _movie_records(user, viewing)
    if viewing.media_type == MediaTypes.TV.value:
        episodes_seen = Episode.objects.filter(
            related_season__user=user,
            item__media_id=viewing.media_id,
            item__source=Sources.TMDB.value,
            item__season_number=viewing.season_number,
            item__episode_number=viewing.episode_number,
        ).values_list("pk", "end_date")
        return _by_hand(user, "episode", list(episodes_seen))
    entry = (
        Anime.objects.filter(
            user=user,
            item__media_id=viewing.media_id,
            item__source=Sources.MAL.value,
        )
        .order_by("-created_at", "-id")
        .first()
    )
    if not entry:
        return []
    watched = anime_marks.watched([(entry.pk, entry.progress)])[entry.pk]
    if viewing.episode_number not in watched:
        return []
    # An anime keeps one date and one counter, so whatever is later covers it.
    completed = entry.status == Status.COMPLETED.value
    return [(entry.end_date if completed else None, True)]


def _seen_already(viewing, records):
    """Tell whether the library has this very viewing.

    It does with a record within a day of it or with no date. A later record
    made by hand is taken as this viewing noted afterwards; a later one that
    came from a service is another viewing.
    """
    for date, by_hand in records:
        if date is None:
            return True
        days = (timezone.localdate(date) - viewing.day).days
        if abs(days) <= 1 or (by_hand and days > 0):
            return True
    return False


def _target(viewing):
    return (
        viewing.media_type,
        viewing.media_id,
        viewing.season_number,
        viewing.episode_number,
    )


def classify(user, viewings):
    """Set each resolved viewing as new, already there or seen again.

    The service is taken at its word: what the library does not have on that
    date is recorded, one more time when it was seen before.
    """
    groups = {}
    for viewing in sorted(viewings, key=lambda one: one.watched_at):
        groups.setdefault(_target(viewing), []).append(viewing)
    for group in groups.values():
        records = _library_records(user, group[0])
        for viewing in group:
            if records is None or _seen_already(viewing, records):
                viewing.state = STATE.PRESENT
            else:
                viewing.state = STATE.AGAIN if records else STATE.READY
                records.append((viewing.watched_at, False))


# --- The two steps of a batch ----------------------------------------------


def _unrecognised(batch):
    """Return the viewings still to be resolved, leaving titles in doubt aside."""
    return batch.viewings.filter(state=STATE.PENDING).exclude(
        title__state=StreamingTitle.State.REVIEW,
    )


def _save_viewings(viewings):
    StreamingViewing.objects.bulk_update(
        viewings,
        [
            "state",
            "media_type",
            "media_id",
            "season_number",
            "episode_number",
            "entry_type",
            "entry_id",
        ],
        batch_size=500,
    )


def _recognise_title(batch, title, library):
    """Recognise one title and the viewings of it that this batch brought."""
    user = batch.user
    if title.state == StreamingTitle.State.NEW:
        matching.recognise(title, library, batch.language)
    viewings = list(batch.viewings.filter(title=title, state=STATE.PENDING))
    if title.state == StreamingTitle.State.IGNORED:
        for viewing in viewings:
            viewing.state = STATE.IGNORED
    elif title.state == StreamingTitle.State.MATCHED:
        resolved = []
        for viewing in viewings:
            resolve(user, viewing, title, batch.language)
            if viewing.state == STATE.PENDING:
                resolved.append(viewing)
        classify(user, resolved)
    _save_viewings(viewings)


def _record_group(user, viewings, changes):
    """Record the viewings of one movie, series or anime."""
    media_type, media_id = viewings[0].media_type, viewings[0].media_id
    again = viewings[0].state == STATE.AGAIN
    if media_type == MediaTypes.TV.value:
        ids = episodes.record_dated(
            user,
            media_id,
            [(v.season_number, v.episode_number, v.watched_at) for v in viewings],
            changes,
            again=again,
        )
        results = [("episode", one) for one in ids]
    elif media_type == MediaTypes.ANIME.value:
        entry_id = actions.record_anime(
            user,
            media_id,
            [(v.episode_number, v.watched_at) for v in viewings],
            changes,
            again=again,
        )
        results = [("anime", entry_id)] * len(viewings)
    else:
        results = [
            (
                "movie",
                actions.record_movie(
                    user,
                    media_id,
                    v.watched_at,
                    changes,
                    again=again,
                ),
            )
            for v in viewings
        ]
    for viewing, (entry_type, entry_id) in zip(viewings, results, strict=True):
        viewing.state = STATE.RECORDED if entry_id else STATE.PRESENT
        viewing.entry_type = entry_type if entry_id else ""
        viewing.entry_id = entry_id


def _record_title(batch, title):
    """Record what is waiting under one title."""
    user = batch.user
    waiting = list(
        batch.viewings.filter(title=title, state__in=(STATE.READY, STATE.AGAIN)),
    )
    # The library may have changed since the preview, by another import too.
    classify(user, waiting)
    groups = {}
    for viewing in waiting:
        if viewing.state in (STATE.READY, STATE.AGAIN):
            where = (viewing.state, viewing.media_type, viewing.media_id)
            groups.setdefault(where, []).append(viewing)
    changes = actions.Changes(batch.changes)
    for group in groups.values():
        _record_group(user, group, changes)
    batch.changes = changes.settle()
    _save_viewings(waiting)


def _next_title(batch):
    if batch.state == SyncBatch.State.RECOGNISING:
        viewing = _unrecognised(batch)
    else:
        viewing = batch.viewings.filter(state__in=(STATE.READY, STATE.AGAIN))
    viewing = viewing.select_related("title").order_by("title_id").first()
    return viewing and viewing.title


def _new_items(batch):
    """Return the titles the import added and the calendar was not asked about.

    Marked as asked: answering a doubt finishes the import once more.
    """
    found = []
    for model in (TV, Movie, Anime):
        prefix = f"{model._meta.model_name}:"
        ids = []
        for key, change in batch.changes.items():
            fresh = change.get("added") and not change.get("announced")
            if key.startswith(prefix) and fresh:
                change["announced"] = True
                ids.append(int(key.removeprefix(prefix)))
        entries = model.objects.filter(pk__in=ids).select_related("item")
        found += [entry.item for entry in entries]
    return found


def _move_on(batch):
    """Go to the next state once the current one has nothing left."""
    if batch.state == SyncBatch.State.RECOGNISING:
        earlier = SyncBatch.objects.filter(
            user=batch.user,
            service=batch.service,
            origin=SyncBatch.Origin.EXTENSION,
            confirmed_at__isnull=False,
        ).exclude(state=SyncBatch.State.UNDONE)
        # After its first import was confirmed, the extension just records.
        first = batch.asks_first or not earlier.exists()
        if batch.origin == SyncBatch.Origin.EXTENSION and not first:
            batch.confirmed_at = batch.confirmed_at or timezone.now()
        batch.state = (
            SyncBatch.State.RECORDING if batch.confirmed_at else SyncBatch.State.PREVIEW
        )
    else:
        batch.state = SyncBatch.State.DONE
        # Once for the whole import, and only about what is new: asking about
        # the whole library keeps the one worker busy for minutes.
        items = _new_items(batch)
        if items:
            reload_calendar.delay(items_to_process=items)
    batch.save(update_fields=["changes", "state", "confirmed_at", "updated_at"])


def _set_aside(batch, title):
    """Put in review what made no sense, so the rest can go on."""
    batch.refresh_from_db()
    title.refresh_from_db()
    if batch.state == SyncBatch.State.RECOGNISING and title.state in (
        StreamingTitle.State.NEW,
        StreamingTitle.State.REVIEW,
    ):
        title.state = StreamingTitle.State.REVIEW
        title.save(update_fields=["state", "updated_at"])
        return
    batch.viewings.filter(
        title=title,
        state__in=(STATE.PENDING, STATE.READY, STATE.AGAIN),
    ).update(state=STATE.REVIEW)


def lock(batch):
    """Read a batch again, keeping others from changing it until the commit."""
    SyncBatch.objects.select_for_update().filter(pk=batch.pk).first()
    batch.refresh_from_db()


def _step(batch, title, library):
    """Do the current step for one title, or set it aside when it makes no sense.

    A provider that does not answer is raised, for the caller to stop.
    """
    try:
        with transaction.atomic(), disable_fetch_releases():
            # The user may have undone or corrected it since the last title.
            lock(batch)
            if batch.state not in RUNNING:
                return
            if batch.state == SyncBatch.State.RECOGNISING:
                _recognise_title(batch, title, library)
            else:
                _record_title(batch, title)
            batch.error = ""
            batch.save(update_fields=["changes", "error", "updated_at"])
    except ProviderAPIError as error:
        # Gone from the provider: waiting would not bring it back.
        if error.status_code != NOT_FOUND:
            raise
        _set_aside(batch, title)
    except ODD_ANSWERS:
        # The log carries numbers, never what was watched.
        logger.exception("Streaming title %s set aside", title.pk)
        _set_aside(batch, title)


def run(batch_id, seconds=None):
    """Work on a batch; tell whether there is more to do right away."""
    batch = SyncBatch.objects.select_related("user").filter(pk=batch_id).first()
    deadline = None if seconds is None else time.monotonic() + seconds
    library = None
    while batch and batch.state in RUNNING:
        batch.refresh_from_db()
        if batch.state not in RUNNING:
            break
        title = _next_title(batch)
        if not title:
            _move_on(batch)
            continue
        if deadline is not None and time.monotonic() >= deadline:
            return True
        library = library or matching.Library(batch.user)
        try:
            _step(batch, title, library)
        except PROVIDER_ERRORS:
            logger.warning("Streaming batch %s waits for the provider", batch.pk)
            # Nothing of this title was saved; the periodic job comes back to it.
            SyncBatch.objects.filter(pk=batch.pk).update(
                error="provider_unavailable",
                updated_at=timezone.now(),
            )
            return False
    return False


def stalled():
    """Return the batches with work left that no job has touched for a while."""
    quiet = timezone.now() - timedelta(minutes=5)
    return list(
        SyncBatch.objects.filter(state__in=RUNNING, updated_at__lt=quiet).values_list(
            "pk",
            flat=True,
        ),
    )


def close(batch):
    """Send a sync that ended to be recognised; tell whether there is anything.

    One that brought nothing new is dropped, so a daily sync leaves no empty
    import behind.
    """
    if not batch.viewings.exists() and not batch.invalid:
        batch.delete()
        return False
    batch.state = SyncBatch.State.RECOGNISING
    batch.save(update_fields=["state", "updated_at"])
    return True


def close_quiet():
    """Close the syncs the extension never ended; return the ones with work."""
    quiet = SyncBatch.objects.filter(
        state=SyncBatch.State.RECEIVING,
        updated_at__lt=timezone.now() - QUIET_SYNC,
    )
    closed = []
    for batch in quiet:
        with transaction.atomic():
            lock(batch)
            # A part may have arrived since the list was read.
            still = batch.state == SyncBatch.State.RECEIVING
            if not still or batch.updated_at >= timezone.now() - QUIET_SYNC:
                continue
            if close(batch):
                closed.append(batch.pk)
    return closed
