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

from app.models import TV, Episode, Item, MediaTypes, Season, Status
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


def _start_season(user, show, number, data):
    """Return the user's record of a season, creating it when missing."""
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


def _set_status(user, media, status):
    if media.status != status:
        media.status = status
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
    # Skips Episode.save(), which is where the statuses change.
    bulk_create_with_history(episodes, Episode, default_user=user)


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
