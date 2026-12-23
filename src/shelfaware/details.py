"""Everything a title's page shows. Nothing here changes the user's records.

The page asks twice: for what the user did with the title (database only) and
for what the provider says about it, so a slow or failing provider never hides
the user's own records. All reading of provider fields lives here.
"""

import re
from datetime import datetime, timedelta

from django.apps import apps
from django.conf import settings
from django.db.models import Count, F, Max, Min
from django.http import Http404
from django.utils import timezone

from app.helpers import is_released_date
from app.models import (
    TV,
    BasicMedia,
    Episode,
    MediaTypes,
    Season,
    Sources,
    Status,
)
from app.providers import services, tmdb
from shelfaware import igdb_series
from shelfaware.actions import season_in_progress
from shelfaware.catalogue import default_source, owned
from shelfaware.library import describe, quick_action
from users.models import WATCH_PROVIDER_REGION_UNSET

# The media types with a page of their own in the new front.
DETAIL_TYPES = (
    MediaTypes.MOVIE.value,
    MediaTypes.TV.value,
    MediaTypes.ANIME.value,
    MediaTypes.GAME.value,
)
PROVIDER_ERRORS = (services.ProviderAPIError,)
NO_SYNOPSIS = "No synopsis available."
# Related games, in the order the page lists them.
EXTRAS = (
    ("parent_game", "parent"),
    ("remakes", "remake"),
    ("remasters", "remaster"),
    ("expanded_games", "expanded"),
    ("standalone_expansions", "standalone"),
    ("expansions", "expansion"),
    ("dlcs", "dlc"),
)


def check_identity(user, media_type, source, media_id):
    """Refuse anything that must not reach a provider, or is not the user's.

    The id ends up in provider addresses (and inside IGDB's query language), so
    only the shape each provider uses is accepted. A manual title is private:
    only who has it in the library can open it.
    """
    if media_type in DETAIL_TYPES:
        if source == Sources.MANUAL.value:
            model = apps.get_model("app", media_type)
            if model.objects.filter(
                user=user,
                item__source=source,
                item__media_id=media_id,
            ).exists():
                return
        elif source == default_source(media_type) and re.fullmatch(
            r"[0-9]{1,12}",
            media_id,
        ):
            return
    msg = "title not found"
    raise Http404(msg)


def _entries(user, media_type, source, media_id):
    """Return the user's entries of a title, the latest one first."""
    model = apps.get_model("app", media_type)
    queryset = model.objects.filter(
        user=user,
        item__source=source,
        item__media_type=media_type,
        item__media_id=media_id,
    ).select_related("item__shelfaware_look")
    queryset = BasicMedia.objects._apply_prefetch_related(queryset, media_type)
    return list(queryset.order_by("-created_at", "-id"))


def _viewing(media):
    """Describe one entry: one viewing or playthrough of the title."""
    return {
        "id": media.id,
        "status": media.status,
        "score": float(media.score) if media.score is not None else None,
        "progress": media.progress,
        "start_date": media.start_date,
        "end_date": media.end_date,
        "notes": media.notes,
    }


def _earliest(dates):
    return min((date for date in dates if date), default=None)


def _latest(dates):
    return max((date for date in dates if date), default=None)


def _series_numbers(show):
    """Count the episodes watched; specials stay out, as in Yamtrack."""
    episodes = Episode.objects.filter(
        related_season__related_tv=show,
        related_season__item__season_number__gt=0,
    )
    found = episodes.aggregate(
        watched=Count("item_id", distinct=True),
        consumed=Count("id"),
        first=Min("end_date"),
        last=Max("end_date"),
    )
    return found | {"times": 0, "this_week": None, "last_session": None}


def _sessions(entries):
    """Return the play sessions of a game, from Yamtrack's history.

    A session is an increase of the minutes played between two records. The
    record that created an entry does not count (an import brings every hour at
    once), and a decrease cancels the latest increase, so an undone session
    disappears.
    """
    model = apps.get_model("app", MediaTypes.GAME.value)
    records = model.history.model.objects.filter(
        id__in=[entry.id for entry in entries],
    ).order_by("history_date", "history_id")
    before = {}
    sessions = {}
    for entry_id, date, minutes in records.values_list(
        "id",
        "history_date",
        "progress",
    ):
        previous = before.get(entry_id)
        before[entry_id] = minutes
        if previous is None:
            continue
        stack = sessions.setdefault(entry_id, [])
        change = minutes - previous
        if change > 0:
            stack.append([date, change])
        while change < 0 and stack:
            taken = min(-change, stack[-1][1])
            stack[-1][1] -= taken
            change += taken
            if not stack[-1][1]:
                stack.pop()
    return sorted(session for stack in sessions.values() for session in stack)


def _week_start():
    today = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
    return today - timedelta(days=today.weekday())


def _numbers(media_type, entries):
    """Sum up what the user did with the title."""
    if media_type == MediaTypes.TV.value:
        return _series_numbers(entries[0])

    numbers = {
        "times": sum(entry.status == Status.COMPLETED.value for entry in entries),
        "watched": entries[0].progress,
        "consumed": sum(entry.progress for entry in entries),
        "this_week": None,
        "last_session": None,
    }
    if media_type == MediaTypes.MOVIE.value:
        numbers["first"] = _earliest(entry.end_date for entry in entries)
        numbers["last"] = _latest(entry.end_date for entry in entries)
        return numbers

    numbers["first"] = _earliest(
        entry.start_date or entry.end_date for entry in entries
    )
    if media_type == MediaTypes.GAME.value:
        sessions = _sessions(entries)
        week = _week_start()
        numbers["this_week"] = sum(
            minutes for date, minutes in sessions if date >= week
        )
        if sessions:
            date, minutes = sessions[-1]
            numbers["last_session"] = {"date": date, "minutes": minutes}
        numbers["last"] = _latest(
            [entry.end_date for entry in entries] + [date for date, _ in sessions],
        )
        return numbers

    # Progress changed after the entry was created, not by an import.
    watched_on = [
        entry.end_date
        or (
            entry.progressed_at
            if entry.progress
            and entry.progressed_at
            and entry.progressed_at - entry.created_at > timedelta(minutes=1)
            else None
        )
        for entry in entries
    ]
    numbers["last"] = _latest(watched_on)
    return numbers


def title_data(user, media_type, source, media_id):
    """Return what the user did with a title; empty when not in the library."""
    check_identity(user, media_type, source, media_id)
    entries = _entries(user, media_type, source, media_id)
    return {
        "track_time": settings.TRACK_TIME,
        "title": describe(user, entries[:1])[0] if entries else None,
        "viewings": [_viewing(entry) for entry in entries],
        "numbers": _numbers(media_type, entries) if entries else None,
    }


def _image(url):
    return url if url and url != settings.IMG_NONE else None


def _minutes(duration):
    """Read the providers' duration texts: "1h 58m", "58m", "24 min"."""
    found = re.fullmatch(r"(?:(\d+)h)?\s*(?:(\d+)\s*m(?:in)?)?", str(duration or ""))
    if not found or not any(found.groups()):
        return None
    hours, minutes = (int(value or 0) for value in found.groups())
    return hours * 60 + minutes or None


def _cards(user, related):
    """Describe related titles, saying what the user already has of each."""
    related = related or []
    ids = {}
    for one in related:
        key = (one["media_type"], one["source"])
        ids.setdefault(key, []).append(str(one["media_id"]))
    mine = {
        key: owned(user, key[0], key[1], media_ids) for key, media_ids in ids.items()
    }

    cards = []
    for one in related:
        entry = mine[one["media_type"], one["source"]].get(str(one["media_id"]))
        # A series' progress and dates would take a query per title.
        plain = entry and one["media_type"] != MediaTypes.TV.value
        cards.append(
            {
                "media_type": one["media_type"],
                "source": one["source"],
                "media_id": str(one["media_id"]),
                "title": one["title"],
                "image": _image(one.get("image")),
                "item_id": entry.item_id if entry else None,
                "status": entry.status if entry else None,
                "progress": entry.progress if plain else None,
                "finished_at": entry.end_date if plain else None,
                "release_date": one.get("release_date"),
            },
        )
    return cards


def _extras(user, related):
    """Return a game's expansions and other editions, each with its kind."""
    found = {}
    for key, kind in EXTRAS:
        for one in related.get(key) or []:
            found.setdefault(str(one["media_id"]), (kind, one))
    cards = _cards(user, [one for _, one in found.values()])
    return [
        card | {"kind": kind}
        for card, (kind, _) in zip(cards, found.values(), strict=True)
    ]


def _similar(user, related):
    """Return the recommendations, hiding the completed ones if the user asks."""
    cards = _cards(user, related.get("recommendations"))
    if user.hide_completed_recommendations:
        return [card for card in cards if card["status"] != Status.COMPLETED.value]
    return cards


def _services(user, providers):
    """Return where to watch in the user's region, or that none was chosen.

    Yamtrack's own filter leaves rent and buy out.
    """
    region = user.watch_provider_region
    if region in ("", WATCH_PROVIDER_REGION_UNSET):
        return {"region": None, "services": []}
    offered = (providers or {}).get(region, {})
    found = {}
    kinds = (
        ("flatrate", "subscription"),
        ("free", "free"),
        ("ads", "free"),
        ("rent", "rent"),
        ("buy", "buy"),
    )
    for key, kind in kinds:
        for one in offered.get(key, []):
            service = found.setdefault(
                one["provider_id"],
                {
                    "name": one["provider_name"],
                    "logo": _image(tmdb.get_image_url(one.get("logo_path"))),
                    "kinds": [],
                    "priority": one.get("display_priority", 999),
                },
            )
            if kind not in service["kinds"]:
                service["kinds"].append(kind)
    ordered = sorted(found.values(), key=lambda service: service["priority"])
    return {"region": region, "services": ordered}


def _time_to_beat(times):
    """Turn IGDB's seconds into minutes, under names that say what they are."""
    names = (("hastily", "story"), ("normally", "normal"), ("completely", "complete"))
    found = {name: round(times[key] / 60) for key, name in names if times.get(key)}
    return {name: found.get(name) for _, name in names} if found else None


def _season(source, media_id, number):
    return services.get_media_metadata(
        MediaTypes.SEASON.value,
        media_id,
        source,
        [number],
    )


def episode_aired(source, air_date):
    """Manual series rarely carry air dates; take their episodes as released."""
    return is_released_date(air_date) or (
        source == Sources.MANUAL.value and not air_date
    )


def _day(value):
    """Return the date part of a provider's air date, or None."""
    if isinstance(value, datetime):
        value = timezone.localtime(value) if timezone.is_aware(value) else value
        return value.date().isoformat()
    return str(value)[:10] if value else None


def _next_season_number(show, seasons):
    """Return the season the quick action would use, without starting it."""
    current = season_in_progress(show)
    if current:
        return current.item.season_number
    completed = set(
        Season.objects.filter(
            related_tv=show,
            status=Status.COMPLETED.value,
        ).values_list("item__season_number", flat=True),
    )
    for season in seasons:
        number = season["season_number"]
        if (
            number > 0
            and number not in completed
            and is_released_date(season.get("first_air_date"))
        ):
            return number
    return None


def _up_next(show, number, season_data):
    """Return the episode the quick action would record.

    It mirrors the rule of `actions.record` without changing anything: the one
    after the latest watched, which may be one already seen (a rewatch).
    """
    episodes = season_data.get("episodes") or []
    seen = list(
        Episode.objects.filter(
            related_season__related_tv=show,
            related_season__item__season_number=number,
        ).values_list("item__episode_number", "end_date"),
    )
    if not seen:
        wanted = episodes[0]["episode_number"] if episodes else None
    else:
        latest = max(
            seen,
            key=lambda row: (
                row[1] is not None,
                row[1].timestamp() if row[1] else 0,
                row[0],
            ),
        )[0]
        wanted = tmdb.find_next_episode(latest, episodes)
    episode = next(
        (one for one in episodes if one["episode_number"] == wanted),
        None,
    )
    if not episode:
        return None
    return {
        "season": number,
        "episode": wanted,
        # TMDB calls it "name"; manual episodes, "title".
        "title": episode.get("name") or episode.get("title") or "",
        "air_date": _day(episode.get("air_date")),
        "released": episode_aired(show.item.source, episode.get("air_date")),
        "seen": wanted in {row[0] for row in seen},
    }


def _next_airing(data, source, media_id, loaded):
    """Return the next episode still to air, if the provider announces one."""
    number = data.get("next_episode_season")
    if number is None:
        return None
    season_data = loaded.get(number) or _season(source, media_id, number)
    today = timezone.localdate().isoformat()
    for episode in season_data.get("episodes") or []:
        day = _day(episode.get("air_date"))
        if day and day > today:
            return {
                "season": number,
                "episode": episode["episode_number"],
                "title": episode.get("name") or episode.get("title") or "",
                "air_date": day,
            }
    return None


def _series(user, source, media_id, data):
    """Return the seasons, what comes next and the episode length of a series."""
    listed = (data.get("related") or {}).get("seasons") or []
    show = TV.objects.filter(
        user=user,
        item__source=source,
        item__media_id=media_id,
    ).select_related("item", "user")
    show = show.first()
    watched = {}
    if show:
        rows = (
            Episode.objects.filter(related_season__related_tv=show)
            .values("related_season__item__season_number")
            .annotate(found=Count("item_id", distinct=True))
        )
        watched = {
            row["related_season__item__season_number"]: row["found"] for row in rows
        }
    seasons = [
        {
            "number": one["season_number"],
            "name": one.get("season_title") or "",
            "episodes": one.get("max_progress") or 0,
            "watched": watched.get(one["season_number"], 0),
            "first_air_date": _day(one.get("first_air_date")),
        }
        for one in listed
    ]
    # Specials last.
    seasons.sort(key=lambda season: (season["number"] == 0, season["number"]))

    number = None
    if show and quick_action(MediaTypes.TV.value, show.status):
        number = _next_season_number(show, listed)
    # One season is loaded: the one in progress, or the first of the series.
    current = number
    if current is None:
        current = data.get("next_episode_season") or next(
            (season["number"] for season in seasons if season["number"] > 0),
            None,
        )
    loaded = {} if current is None else {current: _season(source, media_id, current)}
    season_data = loaded.get(current, {})

    return {
        "seasons": seasons,
        "up_next": _up_next(show, number, season_data) if number is not None else None,
        "next_airing": _next_airing(data, source, media_id, loaded),
        "runtime_minutes": _minutes((data.get("details") or {}).get("runtime"))
        or _minutes((season_data.get("details") or {}).get("runtime")),
    }


def _still(episode):
    path = episode.get("still_path")
    # Manual episodes carry an address of their own.
    return _image(tmdb.get_image_url(path) if path else episode.get("image"))


def season(user, media_type, source, media_id, number):
    """Return the episodes of one season and when the user watched each."""
    check_identity(user, media_type, source, media_id)
    if media_type != MediaTypes.TV.value:
        msg = "title not found"
        raise Http404(msg)
    listed = season_numbers(source, media_id)
    if number not in listed:
        msg = "season not found"
        raise Http404(msg)
    data = _season(source, media_id, number)

    seen = {}
    rows = (
        Episode.objects.filter(
            related_season__user=user,
            related_season__item__source=source,
            related_season__item__media_id=media_id,
            related_season__item__season_number=number,
        )
        .order_by(F("end_date").desc(nulls_last=True), "-created_at", "-id")
        .values_list("id", "item__episode_number", "end_date")
    )
    for episode_id, episode_number, end_date in rows:
        seen.setdefault(episode_number, []).append(
            {"id": episode_id, "end_date": end_date},
        )

    episodes = [
        {
            "number": one["episode_number"],
            # TMDB calls it "name"; manual episodes, "title".
            "title": one.get("name") or one.get("title") or "",
            "overview": one.get("overview") or "",
            "air_date": _day(one.get("air_date")),
            "released": episode_aired(source, one.get("air_date")),
            "runtime_minutes": one.get("runtime") or None,
            "image": _still(one),
            "viewings": seen.pop(one["episode_number"], []),
        }
        for one in data.get("episodes") or []
    ]
    return {
        "number": number,
        "episodes": episodes,
        # Gone or renumbered at the provider: the record stays visible.
        "orphans": [
            {"number": episode_number, "viewings": viewings}
            for episode_number, viewings in sorted(seen.items())
        ],
    }


def season_numbers(source, media_id):
    """Return the season numbers the provider lists for a series."""
    data = services.get_media_metadata(MediaTypes.TV.value, media_id, source)
    listed = (data.get("related") or {}).get("seasons") or []
    return [one["season_number"] for one in listed]


def _next_part(sequence, media_id):
    """Return the movie that follows this one in its collection."""
    ids = [card["media_id"] for card in sequence]
    if media_id not in ids or ids.index(media_id) + 1 >= len(ids):
        return None
    following = sequence[ids.index(media_id) + 1]
    release_date = None
    try:
        data = services.get_media_metadata(
            MediaTypes.MOVIE.value,
            following["media_id"],
            following["source"],
        )
    except PROVIDER_ERRORS:
        # The page works without the date.
        pass
    else:
        release_date = _day(data["details"].get("release_date"))
    return following | {"release_date": release_date}


def _game_series(user, media_id):
    """Return a game's series and the part still to come after this one."""
    series = igdb_series.series_of(media_id)
    if not series:
        return {}
    cards = _cards(user, series["items"])
    ids = [card["media_id"] for card in cards]
    today = timezone.localdate().isoformat()
    # A series lists spin-offs too: only a part not out yet is "continues in".
    coming = next(
        (
            card
            for card in cards[ids.index(media_id) + 1 :]
            if card["release_date"] and card["release_date"] > today
        ),
        None,
    )
    return {"sequence": {"name": series["name"], "items": cards}, "next_part": coming}


def info(user, media_type, source, media_id):
    """Return what the provider says about a title, with the user's marks."""
    check_identity(user, media_type, source, media_id)
    data = services.get_media_metadata(media_type, media_id, source)
    details = data.get("details") or {}
    related = data.get("related") or {}
    synopsis = data.get("synopsis")
    release = (
        details.get("release_date")
        or details.get("first_air_date")
        or details.get("start_date")
    )
    result = {
        "title": data["title"],
        "image": _image(data.get("image")),
        "synopsis": None if synopsis == NO_SYNOPSIS else synopsis,
        "genres": data.get("genres") or [],
        "score": data.get("score") or None,
        "score_count": data.get("score_count") or None,
        "source_name": Sources(source).label,
        "source_url": data.get("source_url"),
        "external_links": [
            {"name": name, "url": url}
            for name, url in (data.get("external_links") or {}).items()
        ],
        "release_date": _day(release),
        "runtime_minutes": _minutes(details.get("runtime")),
        "episodes": details.get("episodes"),
        "format": details.get("format"),
        "airing_status": details.get("status"),
        "studios": details.get("studios") or details.get("companies") or [],
        "languages": details.get("languages") or [],
        "platforms": details.get("platforms") or [],
        "country": details.get("country"),
        "cast": [
            {
                "name": member["name"],
                "character": member.get("character") or "",
                "image": _image(member.get("image")),
            }
            for member in data.get("cast") or []
        ],
        "sequence": None,
        "extras": [],
        "related": _cards(user, related.get("related_anime")),
        "similar": _similar(user, related),
        "providers": None,
        "time_to_beat": None,
        "seasons": [],
        "up_next": None,
        "next_airing": None,
        "next_part": None,
    }

    manual = source == Sources.MANUAL.value
    if media_type in (MediaTypes.MOVIE.value, MediaTypes.TV.value) and not manual:
        result["providers"] = _services(user, data.get("providers"))
    if media_type == MediaTypes.TV.value:
        result |= _series(user, source, media_id, data)
    elif media_type == MediaTypes.GAME.value:
        result["extras"] = _extras(user, related)
        result["time_to_beat"] = _time_to_beat(data.get("time_to_beat") or {})
        if not manual:
            result |= _game_series(user, media_id)
    elif media_type == MediaTypes.MOVIE.value:
        # Besides the recommendations, a movie only relates to its collection.
        for name, parts in related.items():
            if name != "recommendations" and len(parts) > 1:
                cards = _cards(user, parts)
                result["sequence"] = {"name": name, "items": cards}
                result["next_part"] = _next_part(cards, media_id)
    return result
