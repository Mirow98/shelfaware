"""Which episodes are out, and which comes next.

Providers often list an episode without its date: that alone does not make it
unreleased.
"""

from datetime import date, timedelta
from typing import NamedTuple

from app.helpers import is_released_date
from app.models import MediaTypes, Sources
from app.providers import tmdb
from shelfaware.models import AnimeEntry, ItemInfo

# What TMDB says of a series that has nothing left to air.
ENDED = ("Ended", "Canceled")


def can_mark(air_date):
    """Tell whether an episode can be recorded: all but one announced for later."""
    return not air_date or is_released_date(air_date)


def is_over(source, show_data, number):
    """Tell whether everything listed in a season is already out.

    Manual series rarely carry air dates; take their episodes as released. A
    series that ended, or a season followed by one that started, has nothing
    left to air.
    """
    if source == Sources.MANUAL.value:
        return True
    if (show_data.get("details") or {}).get("status") in ENDED:
        return True
    seasons = (show_data.get("related") or {}).get("seasons") or []
    return number > 0 and any(
        one["season_number"] > number and is_released_date(one.get("first_air_date"))
        for one in seasons
    )


def released_numbers(episodes, *, over):
    """Return the numbers of the episodes of a season that count as released.

    One without a date counts when the season is over, or when a later episode
    of it has aired; after the last one that aired it is only announced.
    """
    aired = [
        one["episode_number"]
        for one in episodes
        if one.get("air_date") and is_released_date(one["air_date"])
    ]
    last = max(aired, default=None)
    return {
        one["episode_number"]
        for one in episodes
        if (
            is_released_date(one["air_date"])
            if one.get("air_date")
            else over or (last is not None and one["episode_number"] < last)
        )
    }


def next_episode(episodes, latest, undated):
    """Return the number of the episode that follows the latest one watched.

    Those already recorded without a date are passed over, so that what comes
    next is not one of them again.
    """
    number = tmdb.find_next_episode(latest, episodes)
    while number in undated:
        number = tmdb.find_next_episode(number, episodes)
    return number


# --- Titles not out yet (spec 0029) --------------------------------------------

NOT_AIRED = "not_yet_aired"
AIRING = "currently_airing"


class When(NamedTuple):
    """When a title comes out, as far as its source says."""

    # "", "2027", "2027-10" or the day.
    date: str = ""
    # MyAnimeList's airing status; "" of anything else.
    airing: str = ""
    episodes: int | None = None


def dates(items):
    """Return when each of these items comes out, by item id."""
    ids = [item.id for item in items]
    found = {
        item_id: When(date, "", episodes)
        for item_id, date, episodes in ItemInfo.objects.filter(
            item_id__in=ids,
        ).values_list("item_id", "released_on", "episodes")
    }
    anime = {
        item.media_id: item.id
        for item in items
        if item.media_type == MediaTypes.ANIME.value and item.source == Sources.MAL.value
    }
    for entry in AnimeEntry.objects.filter(media_id__in=anime):
        stored = found.get(anime[entry.media_id], When())
        found[anime[entry.media_id]] = When(
            entry.start_date or stored.date,
            entry.airing_status,
            entry.episodes or stored.episodes,
        )
    return found


def is_to_come(when, day):
    """Tell whether a title is not out on this day, "AAAA-MM-DD".

    With no date it is out, unless MyAnimeList says it is not.
    """
    whole = len(when.date) == len(day)
    if when.airing == NOT_AIRED:
        return not (whole and when.date <= day)
    if whole:
        return when.date > day
    # A month or a year still going waits, unless the source says it is out.
    return bool(when.date) and not when.airing and when.date >= day[: len(when.date)]


def ends_after(when, last):
    """Tell whether one episode a week, from the premiere, runs past a day."""
    if when.airing not in (NOT_AIRED, AIRING) or not when.episodes:
        return False
    try:
        first = date.fromisoformat(when.date)
    except ValueError:
        return False
    return first + timedelta(weeks=when.episodes - 1) > last
