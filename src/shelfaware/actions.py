"""Everything that changes a title, always limited to the user's own library."""

from datetime import datetime, timedelta
from decimal import Decimal

from django.apps import apps
from django.core import signing
from django.db import transaction
from django.db.models import Count, F, Max, Q
from django.http import Http404
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime
from simple_history.utils import bulk_create_with_history, bulk_update_with_history

from app.models import (
    TV,
    Anime,
    BasicMedia,
    Episode,
    Item,
    MediaTypes,
    Movie,
    Season,
    Sources,
    Status,
)
from app.providers import services
from events.models import Event
from lists.models import CustomList
from shelfaware import anime_groups, anime_marks, states
from shelfaware.activity import REWATCH, seen_on
from shelfaware.library import LIBRARY_TYPES, quick_action
from shelfaware.models import (
    AnimePlace,
    AnimeViewing,
    Favorite,
    PlayedPlatform,
    Tag,
    TaggedItem,
    TitleState,
)
from shelfaware.release import is_over, next_episode, released_numbers
from shelfaware.text import fold
from users.models import QuickWatchDateChoices

# Tells "no date was sent" from "the date is unknown".
NOT_GIVEN = object()

UNDO_SALT = "shelfaware.undo"
UNDO_SECONDS = 15 * 60
# How long an addition can still be taken back.
UNDO_ADD_SECONDS = 5 * 60
# The fields a quick action may touch on an entry that is not a series.
STATE_FIELDS = ("status", "progress", "progressed_at", "start_date", "end_date")
# What a completed title starts as when it is watched or played again. A series
# is watched again episode by episode.
AGAIN_STATUS = {
    MediaTypes.MOVIE.value: Status.COMPLETED.value,
    MediaTypes.ANIME.value: Status.COMPLETED.value,
    MediaTypes.GAME.value: Status.IN_PROGRESS.value,
}
# The media types whose viewings can be edited here.
EDITABLE_TYPES = (MediaTypes.TV.value, *AGAIN_STATUS)
DATE_FIELDS = ("progressed_at", "start_date", "end_date")
# A series taken up by an import, and not watched since, comes in as paused.
STALE_AFTER = timedelta(days=182)
# What an import may change on an entry, to notice later edits and to restore.
IMPORTED_FIELDS = ("status", "score", "notes")
IMPORTED_DATED_FIELDS = (*IMPORTED_FIELDS, "progress", "start_date", "end_date")

PLACE_SALT = "shelfaware.anime-place"


class QuickActionError(Exception):
    """A quick action or undo that cannot be done; nothing changed."""

    def __init__(self, reason):
        """Keep the reason, a short code the front translates."""
        super().__init__(reason)
        self.reason = reason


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
    Tag.objects.filter(
        user=user,
        tagged__isnull=True,
        track_tags__isnull=True,
    ).delete()


def set_played_on(user, item, names):
    """Make these the platforms a game was played on."""
    mine = PlayedPlatform.objects.filter(user=user, item=item)
    mine.exclude(name__in=names).delete()
    for name in names:
        PlayedPlatform.objects.get_or_create(user=user, item=item, name=name)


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
    completing = told = False
    status, state = states.split(data.get("status"))
    if "status" in data and status != media.status:
        media.status = status
        _stamp_dates(media)
        completing = media.status == Status.COMPLETED.value
    series = media.item.media_type == MediaTypes.TV.value
    if completing and not series and "date" in data:
        told = True
        media.end_date = data["date"]
        media._change_reason = seen_on(data["date"])
    before = _newest_episode(media) if completing and series else None
    if completing and media.item.media_type == MediaTypes.ANIME.value:
        _mark_the_rest(entry, data.get("date"))
    media.save()
    if before is not None and not told:
        _date_episodes(user, media, None, since=before)
    if "status" in data:
        states.put(user, media.item, state)


def _mark_the_rest(entry, when):
    """Mark, on the day told or none, what completing an anime adds to it."""
    stored = Anime.objects.select_related("item").get(pk=entry.pk)
    total = _metadata(stored.item).get("max_progress")
    if total:
        anime_marks.settle(stored)
        anime_marks.add(stored, anime_marks.missing(stored, total), when)


@transaction.atomic
def change(user, entry, data):
    """Apply the fields that came in the request."""
    if "status" in data or "score" in data:
        _save_entry(user, entry, data)
    if "favorite" in data:
        set_favorite(user, entry.item, favorite=data["favorite"])
    if "tags" in data:
        set_tags(user, entry.item, data["tags"])
    if "played_on" in data:
        set_played_on(user, entry.item, data["played_on"])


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


def _now():
    return timezone.now().replace(second=0, microsecond=0)


def _metadata(item, media_type=None, season_numbers=None):
    return services.get_media_metadata(
        media_type or item.media_type,
        item.media_id,
        item.source,
        season_numbers,
    )


def _state(media):
    """Return what a quick action may change, as it is in the database."""
    if media.item.media_type == MediaTypes.TV.value:
        seasons = Season.objects.filter(related_tv=media)
        # Ids only grow, so the count and the newest id tell the new episodes.
        episodes = Episode.objects.filter(related_season__related_tv=media)
        total = episodes.aggregate(count=Count("id"), newest=Max("id"))
        return {
            "status": TV.objects.values_list("status", flat=True).get(pk=media.pk),
            "seasons": {
                str(pk): status for pk, status in seasons.values_list("id", "status")
            },
            "episodes": [total["count"], total["newest"] or 0],
        }
    row = type(media).objects.values(*STATE_FIELDS).get(pk=media.pk)
    state = {
        key: value.isoformat() if isinstance(value, datetime) else value
        for key, value in row.items()
    }
    if media.item.media_type == MediaTypes.ANIME.value:
        state["marks"] = anime_marks.rows_of(media)
    return state


def _advance(media, amount, when=NOT_GIVEN):
    """Add progress; Yamtrack completes the title when it reaches the end.

    `when` is the day the user told, None for no date; not given, it is now.
    """
    told = when is not NOT_GIVEN
    idle = (Status.PLANNING.value, Status.PAUSED.value, Status.DROPPED.value)
    if media.status in idle:
        started = media.start_date
        media.status = Status.IN_PROGRESS.value
        _stamp_dates(media)
        if told and not started:
            media.start_date = when
    completed = media.status == Status.COMPLETED.value
    if told:
        media._change_reason = seen_on(when)
    media.progress += amount
    media.save()
    if told and not completed and media.status == Status.COMPLETED.value:
        # Yamtrack dates the completion today.
        media.end_date = when
        bulk_update_with_history(
            [media],
            type(media),
            ["end_date"],
            default_user=media.user,
        )


def unreleased_from(item):
    """Return the first episode of an anime still to air, or None.

    With no date stored, nothing is held back.
    """
    return (
        Event.objects.filter(
            item=item,
            datetime__gt=timezone.now(),
            content_number__isnull=False,
        )
        .order_by("content_number")
        .values_list("content_number", flat=True)
        .first()
    )


def refuse_unmarkable(media, numbers):
    """Refuse episodes an anime does not have or that are not out yet."""
    total = _metadata(media.item).get("max_progress")
    first = unreleased_from(media.item)
    if total and max(numbers) > total:
        reason = "nothing_to_watch"
        raise QuickActionError(reason)
    if first and max(numbers) >= first:
        reason = "not_released"
        raise QuickActionError(reason)


def mark_anime(media, numbers, when=NOT_GIVEN):
    """Record episodes of an anime not watched yet, and advance its progress.

    `when` is as in `_advance`.
    """
    anime_marks.settle(media)
    anime_marks.add(media, numbers, _now() if when is NOT_GIVEN else when)
    _advance(media, len(numbers), when)


def _next_of_anime(media):
    have = anime_marks.watched([(media.pk, media.progress)])[media.pk]
    return anime_marks.following(have)


def _watch_movie(user, media, when=NOT_GIVEN):
    """Complete a film on the day told, or as the user chose for quick marking."""
    if when is not NOT_GIVEN:
        media.end_date = when
        media.status = Status.COMPLETED.value
        media.save()
        return
    release = None
    if user.quick_watch_date == QuickWatchDateChoices.RELEASE_DATE:
        details = _metadata(media.item).get("details", {})
        day = parse_date(str(details.get("release_date") or ""))
        if day:
            release = timezone.make_aware(datetime.combine(day, datetime.min.time()))
    media.end_date = user.resolve_watch_date(_now(), release)
    media.status = Status.COMPLETED.value
    media.save()


def season_in_progress(show):
    """Return the season being watched, the most recently watched one first."""
    seasons = Season.objects.filter(
        related_tv=show,
        status=Status.IN_PROGRESS.value,
    ).select_related("item", "related_tv", "user")
    return (
        seasons.annotate(watched=Max("episodes__end_date"))
        .order_by(
            F("watched").desc(nulls_last=True),
            "item__season_number",
        )
        .first()
    )


def _watch_next_episode(show, when=NOT_GIVEN):
    """Watch the next released episode, starting a season when needed."""
    if show.status != Status.IN_PROGRESS.value:
        show.status = Status.IN_PROGRESS.value
        show.save()
    season = season_in_progress(show)
    if not season and show._start_next_available_season():
        season = season_in_progress(show)

    number = episode = None
    if season:
        season_number = season.item.season_number
        data = _metadata(show.item, MediaTypes.SEASON.value, [season_number])
        episodes = data["episodes"]
        current = season.progress
        if current:
            seen = list(
                Episode.objects.filter(related_season=season).values_list(
                    "item__episode_number",
                    "end_date",
                ),
            )
            dated = {one for one, end_date in seen if end_date}
            undated = {one for one, _ in seen} - dated
            number = next_episode(episodes, current, undated)
        elif episodes:
            number = episodes[0]["episode_number"]
        episode = next(
            (each for each in episodes if each["episode_number"] == number),
            None,
        )

    released = episode and number in released_numbers(
        episodes,
        over=is_over(show.item.source, _metadata(show.item), season_number),
    )
    if not released:
        reason = "nothing_to_watch"
        raise QuickActionError(reason)
    season.watch(number, _now() if when is NOT_GIVEN else when)
    return {"season": season.item.season_number, "episode": number}


@transaction.atomic
def record(user, entry, amount=None, date=NOT_GIVEN):
    """Do the quick action; return what happened and a token to reverse it."""
    media_type = entry.item.media_type
    kind = quick_action(media_type, entry.status)
    if not kind:
        reason = "not_available"
        raise QuickActionError(reason)
    asks = kind in ("hours", "pages")
    if asks and not amount:
        reason = "amount_required"
        raise QuickActionError(reason)

    media = type(entry).objects.select_related("item", "user").get(pk=entry.pk)

    def act():
        if media_type == MediaTypes.TV.value:
            return _watch_next_episode(media, date)
        if kind == "watch":
            _watch_movie(user, media, date)
            return {}
        if media_type == MediaTypes.ANIME.value:
            number = _next_of_anime(media)
            refuse_unmarkable(media, [number])
            mark_anime(media, [number], date)
            return {"episode": number}
        _advance(media, amount if asks else 1, NOT_GIVEN if asks else date)
        return {"amount": amount} if asks else {"episode": media.progress}

    return undoable(user, media, act)


def undoable(user, media, act):
    """Run a change and add the token that reverses it to what it returns."""
    if media.item.media_type == MediaTypes.ANIME.value:
        # So that what the change does is all the undo has to take back.
        anime_marks.settle(media)
    before = _state(media)
    shelf = states.of(user, [media.item_id]).get(media.item_id)
    done = act()
    change = {
        "user": user.id,
        "entry": [media.item.media_type, media.pk],
        "before": before,
        "after": _state(media),
        "shelf": shelf,
    }
    done["undo"] = signing.dumps(change, salt=UNDO_SALT, compress=True)
    return done


@transaction.atomic
def set_progress(user, entry, number, date=NOT_GIVEN):
    """Say up to which episode of an anime was watched.

    Raising marks the episodes after the highest one, leaving earlier holes.
    Lowering keeps a completed anime completed.
    """
    if entry.item.media_type != MediaTypes.ANIME.value:
        reason = "not_available"
        raise QuickActionError(reason)
    media = type(entry).objects.select_related("item", "user").get(pk=entry.pk)

    def act():
        have = anime_marks.watched([(media.pk, media.progress)])[media.pk]
        top = max(have, default=0)
        if number > top:
            numbers = list(range(top + 1, number + 1))
            refuse_unmarkable(media, numbers)
            mark_anime(media, numbers, date)
        elif number < top:
            media.shelfaware_viewings.filter(number__gt=number).delete()
            media.progress = sum(one <= number for one in have)
            media.save()
        return {"episode": number}

    return undoable(user, media, act)


@transaction.atomic
def watch_again(user, entry, when):
    """Start another viewing of a completed title; earlier ones stay as they are.

    `when` is the day it was watched, or the day the new playthrough started;
    None leaves it undated.
    """
    media_type = entry.item.media_type
    if media_type not in AGAIN_STATUS or entry.status != Status.COMPLETED.value:
        reason = "not_available"
        raise QuickActionError(reason)
    media = type(entry)(
        item=entry.item,
        user=user,
        # The library shows the latest viewing: the score would vanish from it.
        score=entry.score,
        status=AGAIN_STATUS[media_type],
    )
    if media_type == MediaTypes.GAME.value:
        media.start_date = when
    else:
        media.end_date = when
    media._change_reason = REWATCH
    media.save()
    if media_type == MediaTypes.ANIME.value:
        _date_anime(media, when)
    return media


def _date_anime(media, when):
    """Say when a whole anime just recorded was watched: every episode that day."""
    anime_marks.add(media, range(1, media.progress + 1), when)


def _editable_fields(media_type):
    fields = {"notes"}
    # A series takes its dates from the episodes.
    if media_type != MediaTypes.TV.value:
        fields |= {"start_date", "end_date"}
    if media_type == MediaTypes.GAME.value:
        fields.add("progress")
    return fields


@transaction.atomic
def edit_entry(user, media_type, entry_id, data):
    """Change dates, note or hours of one viewing. No status changes by itself."""
    if media_type not in EDITABLE_TYPES:
        msg = "entry not found"
        raise Http404(msg)
    model = apps.get_model("app", media_type)
    media = model.objects.filter(pk=entry_id, user=user).select_related("item").first()
    if not media:
        msg = "entry not found"
        raise Http404(msg)

    if not set(data) <= _editable_fields(media_type):
        reason = "not_available"
        raise QuickActionError(reason)

    if media_type == MediaTypes.ANIME.value and "end_date" in data:
        # Episodes recorded with the date of this viewing go where it goes.
        if media.end_date:
            media.shelfaware_viewings.filter(watched_at=media.end_date).update(
                watched_at=data["end_date"],
            )

    for field, value in data.items():
        if field == "progress" and value != media.progress:
            media.progressed_at = timezone.now()
        setattr(media, field, value)
    start, end = (getattr(media, name, None) for name in ("start_date", "end_date"))
    if {"start_date", "end_date"} & set(data) and start and end and end < start:
        reason = "end_before_start"
        raise QuickActionError(reason)

    fields = list(data)
    if "progress" in data:
        fields.append("progressed_at")
    if fields:
        # Writes the values as typed: no provider call, nothing recomputed.
        bulk_update_with_history([media], model, fields, default_user=user)


def _restore_series(user, show, before, after):
    """Remove what a press created and put the statuses back."""
    Episode.objects.filter(
        related_season__related_tv=show,
        id__gt=before["episodes"][1],
        id__lte=after["episodes"][1],
    ).delete()
    Season.objects.filter(related_tv=show).exclude(id__in=before["seasons"]).delete()
    seasons = list(Season.objects.filter(related_tv=show))
    for season in seasons:
        season.status = before["seasons"][str(season.id)]
    bulk_update_with_history(seasons, Season, ["status"], default_user=user)
    show.status = before["status"]
    bulk_update_with_history([show], TV, ["status"], default_user=user)


def _restore_entry(user, media, before):
    for field in STATE_FIELDS:
        value = before[field]
        if field in DATE_FIELDS and value:
            value = parse_datetime(value)
        setattr(media, field, value)
    # A bulk update writes the old values as they are, without recomputing.
    bulk_update_with_history(
        [media],
        type(media),
        list(STATE_FIELDS),
        default_user=user,
    )
    if "marks" in before:
        anime_marks.restore(media, before["marks"])


@transaction.atomic
def undo(user, entry, token):
    """Reverse a quick action, only if nothing changed since."""
    try:
        change = signing.loads(token, salt=UNDO_SALT, max_age=UNDO_SECONDS)
    except signing.BadSignature as error:
        reason = "expired"
        raise QuickActionError(reason) from error

    media = type(entry).objects.select_related("item", "user").get(pk=entry.pk)
    same = change["user"] == user.id and change["entry"] == [
        entry.item.media_type,
        entry.pk,
    ]
    if not same or _state(media) != change["after"]:
        reason = "changed"
        raise QuickActionError(reason)
    if entry.item.media_type == MediaTypes.TV.value:
        _restore_series(user, media, change["before"], change["after"])
    else:
        _restore_entry(user, media, change["before"])
    if change.get("shelf"):
        states.put(user, media.item, change["shelf"])


@transaction.atomic
def add(user, media_type, source, media_id, status, *, score=None, date=NOT_GIVEN):
    """Put a title of the catalogue in the library, as Yamtrack's form would.

    `date` is when it was watched, None for an unknown date; when not given, the
    dates are those Yamtrack's form would set. Return the item and the new
    entry, or None when the title was already there.
    """
    metadata = services.get_media_metadata(media_type, media_id, source, [None])
    item, _ = Item.objects.get_or_create(
        media_id=media_id,
        source=source,
        media_type=media_type,
        season_number=None,
        defaults={"title": metadata["title"], "image": metadata["image"]},
    )
    model = apps.get_model("app", media_type)
    if model.objects.filter(user=user, item=item).exists():
        return item, None
    status, state = states.split(status)
    media = model(item=item, user=user, status=status)
    if score is not None:
        media.score = Decimal(str(score))
    series = media_type == MediaTypes.TV.value
    if date is NOT_GIVEN:
        _stamp_dates(media)
        media.save()
        if series and status == Status.COMPLETED.value:
            _date_episodes(user, media, None)
        states.put(user, item, state)
        return item, media
    if not series:
        media.end_date = date
    if date and media_type == MediaTypes.ANIME.value:
        # Otherwise an entry born complete is an import, and counts on no day.
        media._change_reason = REWATCH
    media.save()
    if date and media_type == MediaTypes.ANIME.value:
        _date_anime(media, date)
    if series:
        _date_episodes(user, media, date)
    states.put(user, item, state)
    return item, media


def _newest_episode(show):
    """Return the id of the last viewing recorded for a series, 0 for none."""
    episodes = Episode.objects.filter(related_season__related_tv=show)
    return episodes.aggregate(newest=Max("id"))["newest"] or 0


def _date_episodes(user, show, date, *, since=0):
    """Give the episodes just recorded the date told, not the usual one."""
    episodes = list(
        Episode.objects.filter(related_season__related_tv=show, id__gt=since),
    )
    for episode in episodes:
        episode.end_date = date
    bulk_update_with_history(episodes, Episode, ["end_date"], default_user=user)


@transaction.atomic
def remove_entry(user, media_type, entry_id):
    """Delete one viewing, or take back a title just added.

    The only viewing of a title can only be taken back right after it was added:
    taking a title out of the library is `remove_title`, which asks by its name.
    """
    if media_type not in LIBRARY_TYPES:
        msg = "entry not found"
        raise Http404(msg)
    model = apps.get_model("app", media_type)
    media = model.objects.filter(pk=entry_id, user=user).first()
    recent = timezone.now() - timedelta(seconds=UNDO_ADD_SECONDS)
    if not media or (
        media.created_at < recent
        and not model.objects.filter(user=user, item_id=media.item_id)
        .exclude(pk=media.pk)
        .exists()
    ):
        msg = "entry not found"
        raise Http404(msg)
    media.delete()
    states.forget_stale(TitleState.objects.filter(user=user, item_id=media.item_id))


@transaction.atomic
def remove_title(user, item_id):
    """Take a title out of the library: every viewing of it, with its episodes.

    Lists, tags and the favourite mark are about the title, not about having
    watched it: they stay. Where it was played goes with the hours.
    """
    entry = entry_for(user, item_id)
    for one in type(entry).objects.filter(user=user, item_id=item_id):
        # One by one, as Yamtrack does: history and what hangs from it follow.
        one.delete()
    PlayedPlatform.objects.filter(user=user, item_id=item_id).delete()
    TitleState.objects.filter(user=user, item_id=item_id).delete()


# --- Imports of streaming history ----------------------------------------


def status_since(entry):
    """Return when the status of an entry last changed."""
    records = entry.history.order_by("history_date", "history_id")
    since = entry.created_at
    previous = None
    for status, recorded_at in records.values_list("status", "history_date"):
        if status != previous:
            since, previous = recorded_at, status
    return since


def moves_status(entry, when):
    """Tell whether a viewing is recent enough to change the status of an entry.

    What happened before the status was last chosen does not undo the choice.
    With no date, nothing says it came after a pause or a drop.
    """
    if when is None:
        return entry.status not in (Status.PAUSED.value, Status.DROPPED.value)
    return timezone.localdate(when) >= timezone.localdate(status_since(entry))


def _snapshot(media):
    # A series and a season take progress and dates from their episodes.
    fields = (
        IMPORTED_FIELDS if isinstance(media, TV | Season) else IMPORTED_DATED_FIELDS
    )
    if isinstance(media, Episode):
        fields = ("end_date",)
    row = type(media).objects.values(*fields).get(pk=media.pk)
    if isinstance(media, Anime):
        row["marks"] = anime_marks.rows_of(media)
    return {
        key: value.isoformat()
        if isinstance(value, datetime)
        else str(value)
        if isinstance(value, Decimal)
        else value
        for key, value in row.items()
    }


class Changes:
    """What an import added to the library or changed in it, to take it back."""

    def __init__(self, stored):
        """Continue from what earlier runs of the import wrote down."""
        self.log = dict(stored)
        self.touched = {}

    def added(self, media):
        """Note an entry the import created."""
        self._note(media, {"added": True})

    def before(self, media):
        """Note how an entry was before the import touched it."""
        self._note(media, {"before": _snapshot(media)})

    def _note(self, media, change):
        key = f"{media._meta.model_name}:{media.pk}"
        self.log.setdefault(key, change)
        self.touched[key] = media

    def settle(self):
        """Note how each entry was left, and return everything to be stored."""
        for key, media in self.touched.items():
            self.log[key]["after"] = _snapshot(media)
            if self.log[key].get("before") == self.log[key]["after"]:
                del self.log[key]
        self.touched = {}
        return self.log


def _latest(model, user, item):
    return (
        model.objects.filter(user=user, item=item)
        .select_related("item", "user")
        .order_by("-created_at", "-id")
        .first()
    )


def _catalogue_item(media_type, source, media_id):
    """Return the title and what the provider says of it."""
    metadata = services.get_media_metadata(media_type, media_id, source)
    item, _ = Item.objects.get_or_create(
        media_id=media_id,
        source=source,
        media_type=media_type,
        season_number=None,
        defaults={"title": metadata["title"], "image": metadata["image"]},
    )
    return item, metadata


@transaction.atomic
def record_movie(user, media_id, when, changes, *, again=False):
    """Record that a movie was watched on a date; return the entry's id.

    A title waiting in the library is completed; `again` adds one more viewing.
    """
    item, _ = _catalogue_item(
        MediaTypes.MOVIE.value,
        Sources.TMDB.value,
        media_id,
    )
    entry = _latest(Movie, user, item)
    if entry and not again:
        if entry.status == Status.COMPLETED.value:
            return None
        changes.before(entry)
        entry.status = Status.COMPLETED.value
        entry.end_date = when
        entry.progress = 1
        if when:
            entry._history_date = when
        entry.save()
        return entry.pk

    media = Movie(
        item=item,
        user=user,
        status=Status.COMPLETED.value,
        progress=1,
        end_date=when,
        score=entry.score if entry else None,
    )
    if when:
        media._history_date = when
    if entry:
        media._change_reason = REWATCH
    media.save()
    changes.added(media)
    return media.pk


def _set_anime(user, media, when, **values):
    for field, value in values.items():
        setattr(media, field, value)
    if when:
        media._history_date = when
    # Anime.save() would complete it and date it today on its own.
    bulk_update_with_history([media], Anime, list(values), default_user=user)


def _anime_status(media, max_progress, when, *, new):
    """Return what an import leaves as the status and dates of an anime."""
    if max_progress and media.progress >= max_progress:
        return {"status": Status.COMPLETED.value, "end_date": when}
    if media.status == Status.COMPLETED.value:
        return {}
    if new and (when is None or timezone.now() - when > STALE_AFTER):
        return {"status": Status.PAUSED.value}
    return {"status": Status.IN_PROGRESS.value}


@transaction.atomic
def record_anime(user, media_id, viewings, changes, *, again=False):
    """Record the (episode, moment) pairs of an anime; return the entry's id.

    Only those episodes are marked, each on the day it was watched. `again` are
    viewings of what was seen before: an episode the entry has takes one more
    mark. None when there is nothing to record.
    """
    item, metadata = _catalogue_item(
        MediaTypes.ANIME.value,
        Sources.MAL.value,
        media_id,
    )
    ordered = sorted(
        viewings,
        key=lambda one: (one[1] is None, one[1].timestamp() if one[1] else 0, one[0]),
    )
    dated = [when for _, when in ordered if when]
    first, last = (dated[0], dated[-1]) if dated else (None, None)
    from_start = any(number == 1 for number, _ in ordered)
    media = _latest(Anime, user, item)
    # One more time through starts its own entry, then advances it. It starts
    # at the first episode: a later one alone would claim all those before it.
    new = not media or (again and media.status == Status.COMPLETED.value and from_start)

    if new:
        rewatch = bool(media)
        media = Anime(
            item=item,
            user=user,
            status=Status.IN_PROGRESS.value,
            progress=0,
            start_date=first,
            score=media.score if media else None,
        )
        if first:
            media._history_date = first
        if rewatch:
            media._change_reason = REWATCH
        bulk_create_with_history([media], Anime, default_user=user)
        changes.added(media)
    else:
        have = anime_marks.watched([(media.pk, media.progress)])[media.pk]
        if not again and {number for number, _ in ordered} <= have:
            return None
        changes.before(media)

    anime_marks.settle(media)
    have = anime_marks.marked_numbers(media)
    # One more mark of an episode the entry has moves no status.
    fresh = any(number not in have for number, _ in ordered)
    moves = fresh and (new or moves_status(media, last))
    for number, when in ordered:
        if number not in have:
            anime_marks.add(media, [number], when)
            have.add(number)
            seen = {"progressed_at": when} if when else {}
            _set_anime(user, media, when, progress=len(have), **seen)
        elif again:
            anime_marks.add(media, [number], when)
    if moves:
        status = _anime_status(media, metadata.get("max_progress"), last, new=new)
        if status:
            _set_anime(user, media, last, **status)
    return media.pk


def _date_anime_episode(user, entry_id, number, when, changes):
    media = Anime.objects.select_related("item", "user").get(pk=entry_id, user=user)
    changes.before(media)
    anime_marks.settle(media)
    mark = AnimeViewing.objects.filter(
        entry=media,
        number=number,
        watched_at__isnull=True,
    ).first()
    mark.watched_at = when
    mark.save(update_fields=["watched_at"])
    # The last episode is when a completed anime was finished.
    finished = media.status == Status.COMPLETED.value and not media.end_date
    if finished and number == max(anime_marks.marked_numbers(media)):
        media.end_date = when
        bulk_update_with_history([media], Anime, ["end_date"], default_user=user)


@transaction.atomic
def date_record(user, media_type, record_id, when, changes, *, number=None):
    """Say when a viewing the library holds with no date happened.

    `record_id` is the entry of a movie or anime, or the episode of a series;
    `number` is the episode of an anime.
    """
    if media_type == MediaTypes.ANIME.value:
        _date_anime_episode(user, record_id, number, when, changes)
        return
    if media_type == MediaTypes.TV.value:
        model, owner = Episode, "related_season__user"
    else:
        model, owner = Movie, "user"
    media = model.objects.select_related("item").get(pk=record_id, **{owner: user})
    changes.before(media)
    media.end_date = when
    bulk_update_with_history([media], model, ["end_date"], default_user=user)


def _used(user, item):
    """Tell whether the user did something with a title besides watching it."""
    return (
        Favorite.objects.filter(user=user, item=item).exists()
        or TaggedItem.objects.filter(tag__user=user, item=item).exists()
        or item.customlistitem_set.filter(custom_list__owner=user).exists()
    )


def _restore(user, media, before):
    before = dict(before)
    marks = before.pop("marks", None)
    for field, value in before.items():
        restored = value
        if value and field in DATE_FIELDS:
            restored = parse_datetime(value)
        elif value and field == "score":
            restored = Decimal(value)
        setattr(media, field, restored)
    bulk_update_with_history([media], type(media), list(before), default_user=user)
    if marks is not None:
        anime_marks.restore(media, marks)


def _take_back(user, media, change):
    """Undo one change to an entry; tell whether it had to be kept."""
    now = _snapshot(media)
    # An import made before marks existed says nothing of them.
    if {key: now[key] for key in change["after"]} != change["after"]:
        return True
    if not change.get("added"):
        _restore(user, media, change["before"])
        return False
    if isinstance(media, TV) and media.seasons.exists():
        return True
    if isinstance(media, Season) and media.episodes.exists():
        return True
    # Only the last entry takes the title with it, and then its marks matter.
    if (
        not isinstance(media, Season)
        and not type(media)
        .objects.filter(user=user, item=media.item)
        .exclude(pk=media.pk)
        .exists()
        and _used(user, media.item)
    ):
        return True
    media.delete()
    return False


@transaction.atomic
def undo_import(user, changes, episodes):
    """Take back what an import did; return how many later edits were kept.

    `changes` is what Changes wrote down; `episodes` are (id, moment) of the
    viewings the import recorded.
    """
    dates = dict(episodes)
    recorded = Episode.objects.filter(pk__in=dates, related_season__user=user)
    unchanged = [one.pk for one in recorded if one.end_date == dates[one.pk]]
    kept = len(recorded) - len(unchanged)
    # A queryset delete, so Yamtrack does not move statuses on its own.
    Episode.objects.filter(pk__in=unchanged).delete()

    # Seasons first, so a series added by the import is left empty.
    for model in (Episode, Season, TV, Movie, Anime):
        owner = "related_season__user" if model is Episode else "user"
        prefix = f"{model._meta.model_name}:"
        for key, change in changes.items():
            if not key.startswith(prefix):
                continue
            entry_id = int(key.removeprefix(prefix))
            media = (
                model.objects.filter(pk=entry_id, **{owner: user})
                .select_related("item")
                .first()
            )
            if media:
                kept += _take_back(user, media, change)
    return kept


def _anime_id(item):
    """Return the MyAnimeList id of an item, or raise Http404."""
    if item.media_type != MediaTypes.ANIME.value or item.source != Sources.MAL.value:
        msg = "title not found"
        raise Http404(msg)
    return item.media_id


def _place(user, anchors):
    """Set where each anime goes, None being MyAnimeList's say."""
    for media_id, anchor in anchors.items():
        mine = AnimePlace.objects.filter(user=user, media_id=media_id)
        if anchor is None:
            mine.delete()
        else:
            AnimePlace.objects.update_or_create(
                user=user,
                media_id=media_id,
                defaults={"anchor": anchor},
            )


def _move(user, placing, anchors):
    """Make corrections; return the signed token that takes them back."""
    before = [[media_id, placing.anchors.get(media_id)] for media_id in anchors]
    _place(user, anchors)
    return signing.dumps(
        {"user": user.id, "before": before},
        salt=PLACE_SALT,
        compress=True,
    )


@transaction.atomic
def separate_anime(user, item):
    """Give one entry of an anime a card of its own; the others stay together."""
    media_id = _anime_id(item)
    placing = anime_groups.Placing(user, [media_id])
    rest = [one for one in placing.members(placing.key(media_id)) if one != media_id]
    if not rest:
        reason = "alone"
        raise QuickActionError(reason)

    anchors = {}
    followers = [
        one
        for one, anchor in placing.anchors.items()
        if anchor == media_id and one != media_id
    ]
    if followers:
        # What was put with this one stays with the others.
        stay = [one for one in rest if media_id not in placing.chain(one)]
        hub = stay[0] if stay else followers[0]
        anchors = dict.fromkeys(followers, hub)
        if not stay:
            anchors[hub] = None
    anchors[media_id] = media_id
    return _move(user, placing, anchors)


@transaction.atomic
def join_anime(user, item, other):
    """Put every entry of an anime in the group of another."""
    media_id, target = _anime_id(item), _anime_id(other)
    placing = anime_groups.Placing(user, [media_id, target])
    key = placing.key(media_id)
    if key == placing.key(target):
        reason = "same_group"
        raise QuickActionError(reason)
    moved = dict.fromkeys([media_id, *placing.members(key)])
    return _move(user, placing, dict.fromkeys(moved, target))


@transaction.atomic
def restore_anime(user, item):
    """Take back the correction of one entry."""
    media_id = _anime_id(item)
    placing = anime_groups.Placing(user, [media_id])
    if media_id not in placing.anchors:
        reason = "not_moved"
        raise QuickActionError(reason)
    return _move(user, placing, {media_id: None})


@transaction.atomic
def undo_anime_move(user, token):
    """Put the corrections back as they were before one of the three above."""
    try:
        change = signing.loads(token, salt=PLACE_SALT, max_age=UNDO_SECONDS)
    except signing.BadSignature as error:
        reason = "undo_expired"
        raise QuickActionError(reason) from error
    if change["user"] != user.id:
        reason = "undo_expired"
        raise QuickActionError(reason)
    _place(user, dict(change["before"]))
