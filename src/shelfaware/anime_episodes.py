"""The episodes of an anime on its page: listing, marking and unmarking them."""

from django.db import transaction
from django.http import Http404
from django.utils import timezone

from app.models import Anime, Item, MediaTypes, Sources
from app.providers import services
from events.models import Event
from shelfaware import actions, anime_cards, anime_info, anime_marks, patience
from shelfaware.models import AnimeViewing

KIND = MediaTypes.ANIME.value
SOURCE = Sources.MAL.value


def _metadata(media_id):
    return services.get_media_metadata(KIND, media_id, SOURCE)


def _group_of(user, media_id):
    """Return (media id, is a season, start date) of each entry of its group."""
    _, _, entries = anime_cards.group_of(user, media_id)
    return [
        (one.media_id, anime_cards.part_of(one) == "seasons", one.start_date or "")
        for one in entries
    ]


def _from_tvdb(media_id, language, group):
    """Return what TheTVDB says, and whether it failed to answer."""
    try:
        found = patience.ask(
            "tvdb",
            anime_info.fetch,
            media_id,
            language,
            [one for one, _, _ in group],
        )
    except anime_info.FAILURES:
        anime_info.logger.warning(
            "Episodes of anime %s not available",
            media_id,
            exc_info=True,
        )
        return None, True
    return found, False


def _entries(user, media_id):
    """Return the user's entries of an anime, the latest first."""
    return list(
        Anime.objects.filter(
            user=user,
            item__media_id=media_id,
            item__source=SOURCE,
        )
        .select_related("item", "user")
        .order_by("-created_at", "-id"),
    )


def _event_dates(media_id):
    """Return when each episode airs, by number, as the calendar stored it."""
    item = Item.objects.filter(
        media_id=media_id,
        source=SOURCE,
        media_type=KIND,
    ).first()
    if not item:
        return {}
    return dict(
        Event.objects.filter(item=item, content_number__isnull=False).values_list(
            "content_number",
            "datetime",
        ),
    )


def _row(number, info, viewings, **more):
    info = info or {}
    return {
        "number": number,
        "special": None,
        "title": info.get("title") or "",
        "overview": info.get("overview") or "",
        "image": info.get("image"),
        "runtime_minutes": info.get("runtime"),
        "viewings": viewings,
    } | more


def episodes(user, media_id, language):
    """Return the episodes and specials of an anime and what was watched."""
    metadata = _metadata(media_id)
    entries = _entries(user, media_id)
    group = _group_of(user, media_id)
    found, failed = _from_tvdb(media_id, language, group)
    numbered = found["episodes"] if found else {}

    with transaction.atomic():
        for entry in entries:
            # Implied episodes become rows, so their dates can be edited.
            anime_marks.settle(entry)
    viewings, specials_seen, watched = {}, {}, set()
    for entry_id, number, special, viewing_id, when in AnimeViewing.objects.filter(
        entry__in=entries,
    ).values_list("entry_id", "number", "special", "id", "watched_at"):
        into = viewings if special is None else specials_seen
        into.setdefault(number if special is None else special, []).append(
            {"id": viewing_id, "end_date": when},
        )
        if special is None and entry_id == entries[0].pk:
            watched.add(number)
    for one in [*viewings.values(), *specials_seen.values()]:
        # The latest first, undated ones last.
        one.sort(
            key=lambda viewing: (
                viewing["end_date"] is not None,
                viewing["end_date"] or timezone.now(),
                viewing["id"],
            ),
            reverse=True,
        )

    dates = _event_dates(media_id)
    now, today = timezone.now(), timezone.localdate().isoformat()
    total = metadata.get("max_progress")
    last = total or max([*dates, *numbered, *viewings, 0])
    last = max([last, *viewings])
    first_future = min((n for n, when in dates.items() if when > now), default=None)

    def released(number, info):
        if first_future is not None:
            return number < first_future
        return not (info and info["aired"] and info["aired"] > today)

    listed = []
    for number in range(1, last + 1):
        info = numbered.get(number)
        out = released(number, info)
        day = (
            timezone.localtime(dates[number]).date().isoformat()
            if number in dates
            else info and info["aired"]
        )
        listed.append(
            _row(
                number,
                info,
                viewings.get(number, []),
                air_date=day,
                released=out,
                can_mark=out and (not total or number <= total),
                seen=number in watched,
            ),
        )

    specials = []
    for one in anime_info.of_season(
        found["specials"] if found else [],
        group,
        media_id,
    ):
        out = not (one["aired"] and one["aired"] > today)
        seen = specials_seen.get(one["id"], [])
        specials.append(
            _row(
                one["number"] or 0,
                one,
                seen,
                special=one["id"],
                air_date=one["aired"],
                released=out,
                can_mark=out,
                seen=bool(seen),
            ),
        )

    following = anime_marks.following(watched)
    up_next = next(
        (one["number"] for one in listed if one["number"] == following),
        None,
    )
    return {
        "episodes": listed,
        "specials": specials,
        "next": up_next if up_next and listed[up_next - 1]["released"] else None,
        "failed": failed,
        "source_url": found["url"] if found else None,
    }


def _media(user, entry):
    return Anime.objects.select_related("item", "user").get(pk=entry.pk, user=user)


def _save_count(media):
    """Make the progress the number of episodes marked; the status stays."""
    media.progress = len(anime_marks.marked_numbers(media))
    media.save()


@transaction.atomic
def watch(user, entry, number, when):
    """Record one viewing of an episode; return it with its undo token."""
    media = _media(user, entry)
    actions.refuse_unmarkable(media, [number])

    def act():
        have = anime_marks.watched([(media.pk, media.progress)])[media.pk]
        if number in have:
            anime_marks.settle(media)
            day = actions._now() if when is actions.NOT_GIVEN else when
            anime_marks.add(media, [number], day)
        else:
            actions.mark_anime(media, [number], when)
        return {"episode": number}

    return actions.undoable(user, media, act)


@transaction.atomic
def watch_released(user, entry):
    """Record every released episode not watched yet, holes included, undated."""
    media = _media(user, entry)
    total = _metadata(media.item.media_id).get("max_progress")
    first = actions.unreleased_from(media.item)
    if first:
        total = min(first - 1, total or first - 1)
    elif not total:
        total = max([*_event_dates(media.item.media_id), 0])
    numbers = anime_marks.missing(media, total)
    if not numbers:
        reason = "nothing_to_watch"
        raise actions.QuickActionError(reason)

    def act():
        actions.mark_anime(media, numbers, None)
        return {"amount": len(numbers)}

    return actions.undoable(user, media, act)


@transaction.atomic
def unwatch(user, entry, number):
    """Remove the latest viewing of an episode of the latest entry."""
    media = _media(user, entry)
    anime_marks.settle(media)
    latest = anime_marks.latest_viewing(media, number=number)
    if not latest:
        msg = "episode not found"
        raise Http404(msg)
    latest.delete()
    _save_count(media)


@transaction.atomic
def watch_special(user, entry, special, when, *, language="pt-BR"):
    """Record one viewing of a special of the series."""
    media = _media(user, entry)
    group = _group_of(user, media.item.media_id)
    found, failed = _from_tvdb(media.item.media_id, language, group)
    if failed:
        msg = "TheTVDB did not answer"
        provider = "tvdb"
        raise services.ProviderAPIError(provider, msg)
    listed = {one["id"]: one for one in found["specials"]} if found else {}
    if special not in listed:
        msg = "episode not found"
        raise Http404(msg)
    aired = listed[special]["aired"]
    if aired and aired > timezone.localdate().isoformat():
        reason = "not_released"
        raise actions.QuickActionError(reason)

    def act():
        day = actions._now() if when is actions.NOT_GIVEN else when
        AnimeViewing.objects.create(entry=media, special=special, watched_at=day)
        return {"episode": listed[special]["number"]}

    return actions.undoable(user, media, act)


@transaction.atomic
def unwatch_special(user, entry, special):
    """Remove the latest viewing of a special, of whichever entry it is."""
    viewing = (
        AnimeViewing.objects.filter(
            entry__user=user,
            entry__item_id=entry.item_id,
            special=special,
        )
        .order_by("-created_at", "-id")
        .first()
    )
    if not viewing:
        msg = "episode not found"
        raise Http404(msg)
    viewing.delete()


def _viewing_of(user, viewing_id):
    viewing = (
        AnimeViewing.objects.filter(pk=viewing_id, entry__user=user)
        .select_related("entry__item", "entry__user")
        .first()
    )
    if not viewing:
        msg = "episode not found"
        raise Http404(msg)
    return viewing


@transaction.atomic
def remove_viewing(user, viewing_id):
    """Remove the viewing the user chose."""
    viewing = _viewing_of(user, viewing_id)
    media = viewing.entry
    if viewing.number is None:
        viewing.delete()
        return
    anime_marks.settle(media)
    AnimeViewing.objects.filter(pk=viewing_id).delete()
    _save_count(media)


@transaction.atomic
def change_date(user, viewing_id, when):
    """Correct when an episode was watched."""
    viewing = _viewing_of(user, viewing_id)
    viewing.watched_at = when
    viewing.save(update_fields=["watched_at"])
