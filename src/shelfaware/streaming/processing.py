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
from shelfaware.letterboxd import SERVICE as LETTERBOXD
from shelfaware.letterboxd import WANTED, extras
from shelfaware.letterboxd import recognise as letterboxd
from shelfaware.models import (
    AnimeViewing,
    StreamingTitle,
    StreamingViewing,
    SyncBatch,
)
from shelfaware.streaming import approval, matching, picks, tmdb_data
from shelfaware.streaming.approval import FINISHED_FROM

logger = logging.getLogger(__name__)

STATE = StreamingViewing.State
# A sync that says nothing for this long is taken as it is.
QUIET_SYNC = timedelta(minutes=10)
PROVIDER_ERRORS = (ProviderAPIError, requests.RequestException)
# One odd title must not stop everything behind it.
ODD_ANSWERS = (AttributeError, IndexError, KeyError, TypeError, ValueError, Http404)
NOT_FOUND = 404
# States a batch still has work in.
RUNNING = (SyncBatch.State.RECOGNISING, SyncBatch.State.RECORDING)
# Viewings the job still has to write.
TO_RECORD = (STATE.READY, STATE.AGAIN, STATE.DATING)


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
        show = tmdb_data.show(title.media_id, tmdb_data.languages(language)[0])
        # What the library already has as a series stays a series.
        if matching.kept_as_series(user, title.media_id, show):
            return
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


def _picked(user, viewing, language):
    """Point a viewing where the user said it goes."""
    found = picks.episode_of(
        viewing.picked_source,
        viewing.picked_media_id,
        viewing.picked_season,
        viewing.picked_episode,
        language,
    )
    if not found:
        # The provider no longer has it: asked again.
        viewing.state = STATE.REVIEW
        return
    viewing.media_type, viewing.season_number, viewing.episode_number, runtime = found
    viewing.media_id = viewing.picked_media_id
    percentage = _percentage(viewing, runtime)
    if percentage is not None and percentage < FINISHED_FROM:
        viewing.state = STATE.UNFINISHED
        return
    _check_enabled(user, viewing)


def resolve(user, viewing, title, language):
    """Say what a viewing of a matched title is, or why it cannot be recorded."""
    viewing.media_type = title.media_type
    viewing.media_id = title.media_id
    viewing.season_number = viewing.episode_number = None
    viewing.state = STATE.PENDING
    if viewing.item_key == WANTED:
        _wanted(user, viewing, title, language)
        return
    if viewing.picked_source:
        _picked(user, viewing, language)
        return

    if title.media_type == MediaTypes.TV.value:
        # What was not finished is not recorded: nothing to ask about it.
        halfway = viewing.progress is not None and viewing.progress < FINISHED_FROM
        # The user found this season elsewhere: the next ones are confirmed.
        if not viewing.answered and picks.held(viewing):
            viewing.state = STATE.UNFINISHED if halfway else STATE.REVIEW
            return
        found = _episode(viewing, title, language)
        if not found and title.service == LETTERBOXD:
            # Letterboxd does not say which episodes were watched.
            viewing.state = STATE.SERIES
            return
        if not found and halfway:
            viewing.state = STATE.UNFINISHED
            return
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
    _check_enabled(user, viewing)


def _check_enabled(user, viewing):
    if not getattr(user, f"{viewing.media_type}_enabled", True):
        viewing.state = STATE.DISABLED


def _wanted(user, viewing, title, language):
    """Say where a film of the watchlist goes."""
    if title.media_type == MediaTypes.MOVIE.value:
        _as_anime(user, viewing, title, language)
    _check_enabled(user, viewing)


# --- Comparing with the library --------------------------------------------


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
    return [[e.end_date, e.pk] for e in entries if e.status == done]


def _anime_records(user, viewing):
    """Return the viewings of one episode of an anime, in all its entries.

    An episode counted by the progress, with no mark of its own, has no date.
    """
    entries = list(
        Anime.objects.filter(
            user=user,
            item__media_id=viewing.media_id,
            item__source=Sources.MAL.value,
        ).values_list("pk", "progress"),
    )
    marks = {}
    for entry_id, when in AnimeViewing.objects.filter(
        entry_id__in=[pk for pk, _ in entries],
        number=viewing.episode_number,
    ).values_list("entry_id", "watched_at"):
        marks.setdefault(entry_id, []).append(when)
    watched = anime_marks.watched(entries)

    records = []
    for entry_id, _ in sorted(entries):
        mine = marks.get(entry_id, [])
        records += [[when, entry_id] for when in mine if when]
        counted = not mine and viewing.episode_number in watched[entry_id]
        if counted or None in mine:
            records.append([None, entry_id])
    return records


def _library_records(user, viewing):
    """Return [date, id] for what the library has of a movie or episode."""
    if viewing.media_type == MediaTypes.MOVIE.value:
        return _movie_records(user, viewing)
    if viewing.media_type == MediaTypes.TV.value:
        episodes_seen = Episode.objects.filter(
            related_season__user=user,
            item__media_id=viewing.media_id,
            item__source=Sources.TMDB.value,
            item__season_number=viewing.season_number,
            item__episode_number=viewing.episode_number,
        ).order_by("created_at", "id")
        return [list(row) for row in episodes_seen.values_list("end_date", "pk")]
    return _anime_records(user, viewing)


def _same_marked(viewing, records, film):
    """Take the record dated by the day of marking as this very viewing.

    The diary of Letterboxd says when it really was; its date replaces the other
    only when the user asked.
    """
    for record in records:
        if record[1] is None or not extras.of_marking(record[0], film.marked):
            continue
        record[0] = viewing.watched_at
        if not film.fix_date:
            return STATE.PRESENT
        viewing.fills = record[1]
        return STATE.DATING
    return None


def _compare(viewing, records, film=None):
    """Say what a viewing is beside what the library has, and count it there.

    One within a day is this very viewing. Otherwise its date goes onto a record
    that has none; with every record dated, it is one more viewing. One without
    a date is any viewing the library has.
    """
    if viewing.watched_at is None:
        if records:
            return STATE.PRESENT
        records.append([None, None])
        return STATE.READY
    for date, _ in records:
        if date and abs((timezone.localdate(date) - viewing.day).days) <= 1:
            return STATE.PRESENT
    for record in records:
        if record[0] is None:
            record[0] = viewing.watched_at
            viewing.fills = record[1]
            return STATE.DATING
    if film and film.marked:
        found = _same_marked(viewing, records, film)
        if found:
            return found
    state = STATE.AGAIN if records else STATE.READY
    records.append([viewing.watched_at, None])
    return state


def _target(viewing):
    return (
        viewing.media_type,
        viewing.media_id,
        viewing.season_number,
        viewing.episode_number,
    )


def _order(viewing):
    """Put the viewings in the order they happened, those with no date last."""
    when = viewing.watched_at
    return (when is None, when.timestamp() if when else 0)


def _listed(user, viewing):
    """Tell whether the library has a title, in any status."""
    anime = viewing.media_type == MediaTypes.ANIME.value
    model = {MediaTypes.TV.value: TV, MediaTypes.ANIME.value: Anime}
    return (
        model.get(viewing.media_type, Movie)
        .objects.filter(
            user=user,
            item__media_id=viewing.media_id,
            item__source=Sources.MAL.value if anime else Sources.TMDB.value,
        )
        .exists()
    )


def classify(user, viewings, film=None):
    """Set each resolved viewing as new, already there, seen again or a date.

    The service is taken at its word: what the library does not have on that
    date is recorded, one more time when it was seen before. What it has with no
    date takes this one.
    """
    groups = {}
    for viewing in sorted(viewings, key=_order):
        if viewing.item_key == WANTED:
            listed = _listed(user, viewing)
            viewing.state = STATE.PRESENT if listed else STATE.READY
            continue
        groups.setdefault(_target(viewing), []).append(viewing)
    for group in groups.values():
        records = _library_records(user, group[0])
        for viewing in group:
            viewing.state = (
                STATE.PRESENT if records is None else _compare(viewing, records, film)
            )


# --- The two steps of a batch ----------------------------------------------


def _unrecognised(batch):
    """Return the viewings still to be resolved, leaving titles in doubt aside."""
    return batch.viewings.filter(state=STATE.PENDING).exclude(
        title__state=StreamingTitle.State.REVIEW,
    )


def save_viewings(viewings):
    """Store what was found out about viewings."""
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
        ask = letterboxd if title.service == LETTERBOXD else matching
        ask.recognise(title, library, batch.language)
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
        classify(user, resolved, extras.film_of(title))
    save_viewings(viewings)


def _record_group(user, viewings, changes):
    """Record the viewings of one movie, series or anime."""
    if viewings[0].item_key == WANTED:
        _want_group(user, viewings, changes)
        return
    if viewings[0].state == STATE.DATING:
        _date_group(user, viewings, changes)
        return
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


def _want_group(user, viewings, changes):
    """Put a title of the watchlist in the library, to be watched."""
    for viewing in viewings:
        anime = viewing.media_type == MediaTypes.ANIME.value
        _, entry = actions.add(
            user,
            viewing.media_type,
            Sources.MAL.value if anime else Sources.TMDB.value,
            viewing.media_id,
            Status.PLANNING.value,
        )
        viewing.state = STATE.RECORDED if entry else STATE.PRESENT
        viewing.entry_type = viewing.media_type if entry else ""
        viewing.entry_id = entry and entry.pk
        if entry:
            changes.added(entry)


def _date_group(user, viewings, changes):
    """Put the dates on what the library holds without them."""
    for viewing in viewings:
        actions.date_record(
            user,
            viewing.media_type,
            viewing.fills,
            viewing.watched_at,
            changes,
            number=viewing.episode_number,
        )
        viewing.state = STATE.RECORDED
        # Not a record of the import: undoing it takes back only the date.
        viewing.entry_type = "dated"
        viewing.entry_id = viewing.fills


def _record_title(batch, title):
    """Record what is waiting under one title."""
    user = batch.user
    waiting = list(
        batch.viewings.filter(title=title, state__in=TO_RECORD),
    )
    # The library may have changed since the preview, by another import too.
    classify(user, waiting, extras.film_of(title))
    groups = {}
    for viewing in waiting:
        if viewing.state in TO_RECORD:
            where = (
                viewing.state,
                viewing.media_type,
                viewing.media_id,
                viewing.item_key == WANTED,
            )
            groups.setdefault(where, []).append(viewing)
    changes = actions.Changes(batch.changes)
    for group in groups.values():
        _record_group(user, group, changes)
    batch.changes = changes.settle()
    save_viewings(waiting)


def _next_title(batch):
    if batch.state == SyncBatch.State.RECOGNISING:
        viewing = _unrecognised(batch)
    else:
        viewing = batch.viewings.filter(state__in=TO_RECORD)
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
    """Go to the next state once the current one has nothing left.

    Nothing is recorded that the user did not confirm: a service may tell a date
    wrong. Only a later sync with nothing to record or to answer closes itself.
    """
    if batch.state == SyncBatch.State.RECOGNISING:
        earlier = SyncBatch.objects.filter(
            user=batch.user,
            service=batch.service,
            origin=SyncBatch.Origin.EXTENSION,
            confirmed_at__isnull=False,
        ).exclude(state=SyncBatch.State.UNDONE)
        first = batch.asks_first or not earlier.exists()
        later = batch.origin == SyncBatch.Origin.EXTENSION and not first
        # A title in doubt leaves its viewings pending.
        to_see = batch.viewings.filter(
            state__in=(STATE.PENDING, STATE.REVIEW, *TO_RECORD),
        )
        if batch.confirmed_at:
            batch.state = SyncBatch.State.RECORDING
        elif later and not to_see.exists():
            batch.state = SyncBatch.State.DONE
        else:
            # Decided once: a preview the user is looking at stays one.
            if not batch.approval:
                batch.approval = (
                    approval.decide(batch) if later else SyncBatch.Approval.WAITED
                )
            if batch.approval == SyncBatch.Approval.AUTO:
                batch.confirmed_at = timezone.now()
                batch.state = SyncBatch.State.RECORDING
            else:
                batch.state = SyncBatch.State.PREVIEW
    else:
        batch.state = SyncBatch.State.DONE
        if batch.service == LETTERBOXD:
            extras.apply(batch)
        # Once for the whole import, and only about what is new: asking about
        # the whole library keeps the one worker busy for minutes.
        items = _new_items(batch)
        if items:
            reload_calendar.delay(items_to_process=items)
    batch.save(
        update_fields=["changes", "state", "approval", "confirmed_at", "updated_at"],
    )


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
        state__in=(STATE.PENDING, *TO_RECORD),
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
            try:
                _move_on(batch)
            except PROVIDER_ERRORS:
                logger.warning("Streaming batch %s waits for the provider", batch.pk)
                return False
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
