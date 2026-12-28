"""What the user decides about an import: confirm, answer, correct, undo."""

from django.db import transaction
from django.utils import timezone

from app.models import (
    TV,
    Anime,
    Episode,
    Item,
    MediaTypes,
    Movie,
    Season,
    Sources,
)
from shelfaware import actions
from shelfaware.letterboxd import extras
from shelfaware.models import (
    AnimeViewing,
    StreamingTitle,
    StreamingViewing,
    SyncBatch,
)
from shelfaware.streaming import approval, matching, picks, processing
from shelfaware.tasks import process_streaming_import

STATE = StreamingViewing.State
# The record kinds an import writes down, by the media type of a viewing.
ENTRY_MODELS = {
    MediaTypes.MOVIE.value: (Movie,),
    MediaTypes.TV.value: (Episode, Season, TV),
    MediaTypes.ANIME.value: (Anime,),
}


class NotAvailableError(Exception):
    """The import is not in a state that allows what was asked."""


def _start(batch_id):
    transaction.on_commit(lambda: process_streaming_import.delay(batch_id))


def _wake(batches, state):
    """Put batches back to work, for the job to go over what changed."""
    for batch in batches:
        # Undone ones stay so; one still receiving is processed when it ends.
        if batch.state in (SyncBatch.State.UNDONE, SyncBatch.State.RECEIVING):
            continue
        batch.state = state
        batch.save(update_fields=["state", "updated_at"])
        _start(batch.pk)


def process(batch):
    """Start the job of a batch that has just arrived."""
    _start(batch.pk)


@transaction.atomic
def confirm(batch):
    """Record what the preview showed; doubts stay for later."""
    batch.refresh_from_db()
    if batch.state != SyncBatch.State.PREVIEW:
        raise NotAvailableError
    batch.confirmed_at = timezone.now()
    batch.state = SyncBatch.State.RECORDING
    batch.save(update_fields=["confirmed_at", "state", "updated_at"])
    _start(batch.pk)


def _batches_of(viewings):
    return SyncBatch.objects.filter(pk__in=viewings.values("batch_id"))


def _again(viewings):
    """Send viewings through recognition once more, as if just arrived."""
    ids = list(viewings.values_list("pk", flat=True))
    StreamingViewing.objects.filter(pk__in=ids).update(
        state=STATE.PENDING,
        media_type="",
        media_id="",
        season_number=None,
        episode_number=None,
        entry_type="",
        entry_id=None,
    )
    batches = _batches_of(StreamingViewing.objects.filter(pk__in=ids))
    _wake(batches, SyncBatch.State.RECOGNISING)


def _entries_of(targets, change_keys):
    """Return the logged changes that belong to these titles."""
    found = set()
    for media_type, media_id in targets:
        for model in ENTRY_MODELS[media_type]:
            prefix = f"{model._meta.model_name}:"
            ids = [
                int(key.removeprefix(prefix))
                for key in change_keys
                if key.startswith(prefix)
            ]
            source = (
                Sources.MAL.value
                if media_type == MediaTypes.ANIME.value
                else Sources.TMDB.value
            )
            found |= {
                f"{prefix}{pk}"
                for pk in model.objects.filter(
                    pk__in=ids,
                    item__media_id=media_id,
                    item__source=source,
                ).values_list("pk", flat=True)
            }
    return found


def _gone(viewing):
    """Tell whether the record a viewing made is no longer in the library."""
    if viewing.entry_type == MediaTypes.MOVIE.value:
        return not Movie.objects.filter(pk=viewing.entry_id).exists()
    if viewing.entry_type == MediaTypes.ANIME.value:
        return not AnimeViewing.objects.filter(
            entry_id=viewing.entry_id,
            number=viewing.episode_number,
        ).exists()
    return False


def _others_taken(title, batch, targets):
    """Return the viewings of other titles that lost their record with this one.

    Two names may lead to one movie or anime, more so with episodes picked by
    hand: taking the entry back takes theirs too.
    """
    others = StreamingViewing.objects.filter(
        batch=batch,
        state=STATE.RECORDED,
        media_id__in=[media_id for _, media_id in targets],
    ).exclude(title=title)
    return [
        one.pk
        for one in others
        if (one.media_type, one.media_id) in targets and _gone(one)
    ]


def _take_out(user, title):
    """Remove from the library what was recorded under a title.

    Returns the viewings of other titles to be recorded once more.
    """
    recorded = title.viewings.filter(state=STATE.RECORDED)
    targets = set(recorded.values_list("media_type", "media_id"))
    lost = []
    for batch in _batches_of(recorded):
        mine = recorded.filter(batch=batch)
        keys = _entries_of(targets, batch.changes)
        named = Item.objects.filter(media_id__in=[one for _, one in targets])
        batch.changes = extras.drop_favorites(
            user,
            batch.changes,
            set(named.values_list("pk", flat=True)),
        )
        actions.undo_import(
            user,
            {key: batch.changes[key] for key in keys},
            list(
                mine.filter(entry_type="episode").values_list("entry_id", "watched_at")
            ),
        )
        batch.changes = {k: v for k, v in batch.changes.items() if k not in keys}
        batch.save(update_fields=["changes", "updated_at"])
        lost += _others_taken(title, batch, targets)
    return lost


@transaction.atomic
def choose(title, found):
    """Say which title of the catalogue a name is, right or in place of another.

    `found` is the title chosen, as matching.matched_as() takes it. What was
    recorded under a wrong one is removed, and recorded under this one.
    """
    changed = (title.media_type, title.media_id) != (
        found["media_type"],
        str(found["media_id"]),
    )
    lost = []
    if title.state == StreamingTitle.State.MATCHED and changed:
        lost = _take_out(title.user, title)
        viewings = title.viewings.all()
    else:
        viewings = title.viewings.exclude(state=STATE.RECORDED)
    if changed:
        # The episodes chosen were of the title this name no longer is.
        title.viewings.update(**picks.clear())
        title.episode_choices.all().delete()
    # What was left out of a confirmed import would now be recorded unseen.
    viewings = viewings.exclude(state=STATE.LEFT, batch__confirmed_at__isnull=False)
    matching.matched_as(title, found)
    title.save()
    ids = [*viewings.exclude(state=STATE.UNDONE).values_list("pk", flat=True), *lost]
    _again(StreamingViewing.objects.filter(pk__in=ids))


@transaction.atomic
def leave_day(batch, title, day, *, out):
    """Leave what a title has on one date out of a preview, or put it back."""
    processing.lock(batch)
    if batch.state != SyncBatch.State.PREVIEW:
        raise NotAvailableError
    mine = batch.viewings.filter(title=title)
    if out:
        mine.filter(day=day, state__in=processing.TO_RECORD).update(state=STATE.LEFT)
    else:
        mine.filter(day=day, state=STATE.LEFT).update(state=STATE.READY)
    # What stays may now take the missing date another one gave up.
    waiting = list(mine.filter(state__in=processing.TO_RECORD))
    processing.classify(batch.user, waiting)
    processing.save_viewings(waiting)


@transaction.atomic
def ignore(title):
    """Leave a title out, now and in the next syncs."""
    title.state = StreamingTitle.State.IGNORED
    title.save(update_fields=["state", "updated_at"])
    kept = (STATE.RECORDED, STATE.UNDONE)
    title.viewings.exclude(state__in=kept).update(state=STATE.IGNORED)


@transaction.atomic
def bring_back(title):
    """Stop ignoring a title, and look at its viewings again."""
    if title.state != StreamingTitle.State.IGNORED:
        raise NotAvailableError
    title.state = StreamingTitle.State.NEW
    title.media_type = title.source = title.media_id = ""
    title.matched_title = title.image = ""
    title.matched_year = None
    title.save()
    _again(title.viewings.filter(state=STATE.IGNORED))


def _swappable(viewing):
    """Tell whether a viewing may still be answered."""
    if viewing.state == STATE.REVIEW:
        return True
    preview = viewing.batch.state == SyncBatch.State.PREVIEW
    return preview and viewing.state in picks.SWAPPABLE


@transaction.atomic
def pick_episodes(user, chosen):
    """Say which episode each of these viewings is, of any series or anime.

    `chosen` maps a viewing id to (source, media id, season, episode). In a
    preview nothing is written; a confirmed import records them right away.
    """
    viewings = StreamingViewing.objects.filter(title__user=user, pk__in=chosen)
    for batch in _batches_of(viewings):
        processing.lock(batch)
    viewings = list(
        viewings.select_related("batch", "title").order_by("watched_at", "id"),
    )
    if len(viewings) != len(chosen) or not all(map(_swappable, viewings)):
        raise NotAvailableError
    for viewing in viewings:
        source, media_id, season, episode = chosen[viewing.pk]
        viewing.picked_source = source
        viewing.picked_media_id = media_id
        viewing.picked_season = season
        viewing.picked_episode = episode
        viewing.save(update_fields=list(picks.clear()))
        picks.remember(viewing)
    _again(StreamingViewing.objects.filter(pk__in=chosen))


@transaction.atomic
def answer_episodes(viewings, *, season=None, episode=None, named=False):
    """Say which episode viewings in doubt are, or leave them out.

    `named` says the viewings were pointed at one by one, not "all of them".
    """
    waiting = viewings.filter(state=STATE.REVIEW)
    if season is None or episode is None:
        # In a preview, one recognised can be left out too.
        if named:
            viewings.filter(
                state__in=picks.SWAPPABLE,
                batch__state=SyncBatch.State.PREVIEW,
            ).update(state=STATE.LEFT)
        waiting.update(state=STATE.IGNORED)
        return
    ids = list(waiting.values_list("pk", flat=True))
    StreamingViewing.objects.filter(pk__in=ids).update(
        season=season,
        episode=episode,
        answered=True,
    )
    _again(StreamingViewing.objects.filter(pk__in=ids))


def _take_back(batch):
    """Erase what an import received, or keep it as undone.

    A file is erased, so it can be sent again. The extension would send the same
    by itself: kept, it counts as already received. What was left unfinished
    never reached the library, and may still be finished.
    """
    if batch.origin != SyncBatch.Origin.EXTENSION:
        batch.viewings.all().delete()
        return
    batch.viewings.filter(state=STATE.UNFINISHED).delete()
    batch.viewings.update(state=STATE.UNDONE, entry_type="", entry_id=None)


def restorable(batch):
    """Tell whether an import that was undone can be brought back.

    Only one of the extension: it keeps what it received, and would never send
    it again. A file is just sent once more.
    """
    return (
        batch.origin == SyncBatch.Origin.EXTENSION
        and batch.state == SyncBatch.State.UNDONE
        and batch.viewings.filter(state=STATE.UNDONE).exists()
    )


@transaction.atomic
def restore(batch, *, auto=False):
    """Look at an undone import again.

    It waits in the preview as a first one, or with `auto`, of a service that is
    trusted, goes on by the rule of any later sync (spec 0028).
    """
    processing.lock(batch)
    if not restorable(batch) or (auto and batch.service not in approval.TRUSTED):
        raise NotAvailableError
    batch.viewings.filter(state=STATE.UNDONE).update(
        state=STATE.PENDING,
        media_type="",
        media_id="",
        season_number=None,
        episode_number=None,
    )
    batch.state = SyncBatch.State.RECOGNISING
    batch.asks_first = not auto
    batch.approval = ""
    batch.confirmed_at = None
    batch.error = ""
    batch.save(
        update_fields=[
            "state",
            "asks_first",
            "approval",
            "confirmed_at",
            "error",
            "updated_at",
        ],
    )
    _start(batch.pk)


@transaction.atomic
def undo(batch):
    """Take an import back; return how many later edits were kept."""
    # The job may have recorded more since the batch was read.
    processing.lock(batch)
    if batch.state == SyncBatch.State.UNDONE:
        raise NotAvailableError
    recorded = batch.viewings.filter(entry_type="episode")
    kept = actions.undo_import(
        batch.user,
        extras.drop_favorites(batch.user, batch.changes),
        list(recorded.values_list("entry_id", "watched_at")),
    )
    batch.letterboxd_films.all().delete()
    # The answers about titles are remembered either way.
    _take_back(batch)
    batch.changes = {}
    batch.state = SyncBatch.State.UNDONE
    batch.save(update_fields=["changes", "state", "updated_at"])
    return kept
