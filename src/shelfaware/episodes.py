"""Marking and unmarking the episodes of a series.

Yamtrack's model rules decide the statuses, with one difference: nothing that
is "Completed" is taken back by watching. A completed season stays completed.
A completed series leaves that status only for an episode never seen of a
season not completed yet, that is, a new season; rewatches, specials and holes
in old seasons change nothing.
"""

from datetime import datetime

from django.db import transaction
from django.db.models import F
from django.http import Http404
from django.utils import timezone
from django.utils.dateparse import parse_date
from simple_history.utils import bulk_create_with_history, bulk_update_with_history

from app.helpers import is_released_date
from app.models import TV, Episode, Item, MediaTypes, Season, Sources, Status
from app.providers import services
from shelfaware import actions
from shelfaware.details import episode_aired, season_numbers


def _season_data(show, number):
    """Return what the provider says about a season the series has."""
    item = show.item
    if number not in season_numbers(item.source, item.media_id):
        msg = "season not found"
        raise Http404(msg)
    return services.get_media_metadata(
        MediaTypes.SEASON.value,
        item.media_id,
        item.source,
        [number],
    )


def _find(data, number):
    for episode in data.get("episodes") or []:
        if episode["episode_number"] == number:
            return episode
    msg = "episode not found"
    raise Http404(msg)


def _season_of(show, number):
    return (
        Season.objects.filter(related_tv=show, item__season_number=number)
        .select_related("item", "user")
        .first()
    )


def _start_season(user, show, number, data, *, on=None):
    """Return the user's record of a season, creating it when missing.

    `on` dates the record in the history, for what happened in the past.
    """
    season = _season_of(show, number)
    if season:
        season.related_tv = show
        return season
    item, _ = Item.objects.get_or_create(
        media_id=show.item.media_id,
        source=show.item.source,
        media_type=MediaTypes.SEASON.value,
        season_number=number,
        defaults={"title": show.item.title, "image": data["image"]},
    )
    season = Season(
        item=item,
        user=user,
        related_tv=show,
        status=Status.IN_PROGRESS.value,
    )
    if on:
        season._history_date = on
    # Season.save() would move the series back to "In progress" on its own.
    bulk_create_with_history([season], Season, default_user=user)
    return season


def _keeps_statuses(show, season, *, rewatch):
    """Tell whether watching must leave the series and the season as they are."""
    if season.status == Status.COMPLETED.value:
        return True
    if show.status != Status.COMPLETED.value:
        return False
    return rewatch or season.item.season_number == 0


def _set_status(user, media, status, *, on=None):
    if media.status != status:
        media.status = status
        if on:
            media._history_date = on
        bulk_update_with_history(
            [media],
            type(media),
            ["status"],
            default_user=user,
        )


def _add_quietly(user, season, data, dates):
    """Record viewings without letting them move any status."""
    episodes = [
        Episode(
            related_season=season,
            item=season.get_episode_item(number, data),
            end_date=end_date,
        )
        for number, end_date in dates
    ]
    for episode in episodes:
        if episode.end_date:
            episode._history_date = episode.end_date
    # Skips Episode.save(), which is where the statuses change.
    return bulk_create_with_history(episodes, Episode, default_user=user)


def now():
    """Return the moment to record, to the minute, as Yamtrack does."""
    return timezone.now().replace(second=0, microsecond=0)


@transaction.atomic
def watch(user, show, season_number, episode_number, when):
    """Record one viewing of a released episode; return it with its undo token."""
    data = _season_data(show, season_number)
    episode = _find(data, episode_number)
    if not episode_aired(show.item.source, episode.get("air_date")):
        reason = "not_released"
        raise actions.QuickActionError(reason)
    show = TV.objects.select_related("item", "user").get(pk=show.pk)

    def act():
        season = _start_season(user, show, season_number, data)
        seen = Episode.objects.filter(
            related_season=season,
            item__episode_number=episode_number,
        ).exists()
        if _keeps_statuses(show, season, rewatch=seen):
            _add_quietly(user, season, data, [(episode_number, when)])
            # The season still completes with its last episode.
            if episode_number == len(data["episodes"]):
                _set_status(user, season, Status.COMPLETED.value)
        else:
            season.watch(episode_number, when)
        return {"season": season_number, "episode": episode_number}

    return actions.undoable(user, show, act)


def _air_time(value):
    """Return a provider's air date as a moment, or None."""
    if isinstance(value, datetime):
        return value
    day = parse_date(str(value or "")[:10])
    if not day:
        return None
    return timezone.make_aware(datetime.combine(day, datetime.min.time()))


@transaction.atomic
def watch_released(user, show, season_number):
    """Record every released episode of a season not seen yet, holes included."""
    data = _season_data(show, season_number)
    show = TV.objects.select_related("item", "user").get(pk=show.pk)
    seen = set(
        Episode.objects.filter(
            related_season__related_tv=show,
            related_season__item__season_number=season_number,
        ).values_list("item__episode_number", flat=True),
    )
    unseen = [
        one for one in data.get("episodes") or [] if one["episode_number"] not in seen
    ]
    released = [
        one for one in unseen if episode_aired(show.item.source, one.get("air_date"))
    ]
    if not released:
        reason = "nothing_to_watch"
        raise actions.QuickActionError(reason)

    def act():
        season = _start_season(user, show, season_number, data)
        moment = now()
        _add_quietly(
            user,
            season,
            data,
            [
                (
                    one["episode_number"],
                    user.resolve_watch_date(moment, _air_time(one.get("air_date"))),
                )
                for one in released
            ],
        )
        # Then the statuses, as Yamtrack's own completion applies them.
        complete = len(released) == len(unseen)
        if _keeps_statuses(show, season, rewatch=False):
            if complete:
                _set_status(user, season, Status.COMPLETED.value)
        elif complete:
            _set_status(user, season, Status.COMPLETED.value)
            show._handle_completed_season(season_number)
        else:
            _set_status(user, season, Status.IN_PROGRESS.value)
            _set_status(user, show, Status.IN_PROGRESS.value)
        return {"season": season_number, "amount": len(released)}

    return actions.undoable(user, show, act)


def _remove(user, show, season, viewing):
    """Delete one viewing of an episode, by Yamtrack's rules.

    A completed series stays completed when the episode is still seen, or is a
    special.
    """
    still_seen = (
        Episode.objects.filter(related_season=season, item_id=viewing.item_id)
        .exclude(pk=viewing.pk)
        .exists()
    )
    keep = []
    if show.status == Status.COMPLETED.value and (
        still_seen or season.item.season_number == 0
    ):
        keep.append((TV, show.pk, show.status))
    if season.status == Status.COMPLETED.value and still_seen:
        keep.append((Season, season.pk, season.status))

    viewing.delete()

    for model, pk, status in keep:
        _set_status(user, model.objects.get(pk=pk), status)


@transaction.atomic
def unwatch(user, show, season_number, episode_number):
    """Remove the latest viewing of an episode."""
    season = _season_of(show, season_number)
    viewings = Episode.objects.filter(
        related_season=season,
        item__episode_number=episode_number,
    ).order_by(F("end_date").desc(nulls_last=True), "-created_at", "-id")
    latest = viewings.first() if season else None
    if not latest:
        msg = "episode not found"
        raise Http404(msg)
    show = TV.objects.select_related("item", "user").get(pk=show.pk)
    _remove(user, show, season, latest)


def _viewing_of(user, episode_id):
    viewing = (
        Episode.objects.filter(pk=episode_id, related_season__user=user)
        .select_related("item", "related_season__item", "related_season__related_tv")
        .first()
    )
    if not viewing:
        msg = "episode not found"
        raise Http404(msg)
    return viewing


@transaction.atomic
def remove_viewing(user, episode_id):
    """Remove the viewing the user chose."""
    viewing = _viewing_of(user, episode_id)
    season = viewing.related_season
    _remove(user, season.related_tv, season, viewing)


@transaction.atomic
def change_date(user, episode_id, end_date):
    """Correct when an episode was watched; no status changes."""
    episode = _viewing_of(user, episode_id)
    episode.end_date = end_date
    # Episode.save() would recompute the season and series statuses.
    bulk_update_with_history([episode], Episode, ["end_date"], default_user=user)


def _released_seasons(data):
    """Return the numbers of the seasons already out, specials left aside."""
    return {
        season["season_number"]
        for season in data["related"]["seasons"]
        if season["season_number"] and is_released_date(season.get("first_air_date"))
    }


def _all_completed(show, numbers):
    done = Season.objects.filter(
        related_tv=show,
        status=Status.COMPLETED.value,
        item__season_number__in=numbers,
    )
    return bool(numbers) and done.count() == len(numbers)


def _new_statuses(user, show, touched, released, when):
    """Set the statuses of a series an import has just added."""
    stale = timezone.now() - when > actions.STALE_AFTER
    status = Status.PAUSED.value if stale else Status.IN_PROGRESS.value
    for season, finished, _ in touched.values():
        _set_status(
            user,
            season,
            Status.COMPLETED.value if finished else status,
            on=when,
        )
    if any(touched) and _all_completed(show, released):
        status = Status.COMPLETED.value
    _set_status(user, show, status, on=when)


def _old_statuses(user, show, touched, when):
    """Give a status to seasons added by viewings too old to change anything."""
    idle = (Status.PAUSED.value, Status.DROPPED.value)
    left = show.status if show.status in idle else Status.IN_PROGRESS.value
    for season, finished, created in touched.values():
        if created:
            status = Status.COMPLETED.value if finished else left
            _set_status(user, season, status, on=when)


def _import_statuses(user, show, touched, released, *, new, when):
    """Set the statuses once, after all the viewings of a series are recorded.

    `touched` maps a season number to (season, saw its last episode, created).
    Nothing completed is taken back by watching, as in watch().
    """
    if new:
        _new_statuses(user, show, touched, released, when)
        return
    if not actions.moves_status(show, when):
        _old_statuses(user, show, touched, when)
        return

    completed = Status.COMPLETED.value
    for season, finished, _ in touched.values():
        if season.status != completed:
            status = completed if finished else Status.IN_PROGRESS.value
            _set_status(user, season, status, on=when)
    regular = [number for number in touched if number]
    if not regular:
        return
    if show.status != completed:
        done = _all_completed(show, released)
        status = completed if done else Status.IN_PROGRESS.value
        _set_status(user, show, status, on=when)
    elif any(touched[number][0].status != completed for number in regular):
        # Only a new season takes a completed series back.
        _set_status(user, show, Status.IN_PROGRESS.value, on=when)


@transaction.atomic
def record_dated(user, media_id, viewings, changes, *, again=False):
    """Record episodes of a series on the days they were watched.

    `viewings` are (season, episode, moment); the ids of the episodes created
    come back in the same order. The series is added when the library has not
    got it. `again` are viewings the user confirmed as seen once more, which
    move no status.
    """
    source = Sources.TMDB.value
    data = services.get_media_metadata(MediaTypes.TV.value, media_id, source)
    item, _ = Item.objects.get_or_create(
        media_id=media_id,
        source=source,
        media_type=MediaTypes.TV.value,
        season_number=None,
        defaults={"title": data["title"], "image": data["image"]},
    )
    newest = max(when for _, _, when in viewings)
    show = TV.objects.select_related("item", "user").filter(user=user, item=item)
    show = show.first()
    new = show is None
    if new:
        show = TV(item=item, user=user, status=Status.IN_PROGRESS.value)
        show._history_date = newest
        # TV.save() would start a season on its own.
        bulk_create_with_history([show], TV, default_user=user)
        changes.added(show)
    else:
        changes.before(show)

    by_season = {}
    for index, (number, episode, when) in enumerate(viewings):
        by_season.setdefault(number, []).append((index, episode, when))

    created = [None] * len(viewings)
    touched = {}
    for number, wanted in sorted(by_season.items()):
        season_data = _season_data(show, number)
        season = _season_of(show, number)
        started = season is None
        if started:
            season = _start_season(user, show, number, season_data, on=newest)
            changes.added(season)
        else:
            season.related_tv = show
            changes.before(season)
        episodes = _add_quietly(
            user,
            season,
            season_data,
            [(episode, when) for _, episode, when in wanted],
        )
        for (index, _, _), episode in zip(wanted, episodes, strict=True):
            created[index] = episode.pk
        finished = Episode.objects.filter(
            related_season=season,
            item__episode_number=len(season_data["episodes"]),
        ).exists()
        touched[number] = (season, finished, started)

    if not again:
        _import_statuses(
            user,
            show,
            touched,
            _released_seasons(data),
            new=new,
            when=newest,
        )
    return created
