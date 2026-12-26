"""What TheTVDB says of the episodes of an anime: names, synopses and pictures.

Asked when a page opens and kept for a day, as the list of a series is. Nothing
here uses the database, so a page can ask through `patience`.
"""

import logging

import requests
from django.core.cache import cache

from integrations.webhooks import anime_mappings
from shelfaware import tvdb_data
from shelfaware.anime_calendar import _numbered
from shelfaware.cast import TVDB_PICTURE

logger = logging.getLogger(__name__)

# TheTVDB has Portuguese of Brazil as "pt" and of Portugal as "por".
PORTUGUESE = ("pt", "por", "eng")
KEEP_FOR = 60 * 60 * 24
MOST_PAGES = 30
SITE = "https://thetvdb.com/dereferrer/series/"
PICTURES = "https://artworks.thetvdb.com"


def languages(asked):
    """Return the languages to look in, the preferred first."""
    return PORTUGUESE if str(asked).lower().startswith("pt") else ("eng",)


def _rows(show_id, language):
    """Return every episode of a series as TheTVDB tells it in one language."""
    key = f"shelfaware_tvdb_rows_{int(show_id)}_{language}"
    found = cache.get(key)
    if found is not None:
        return found
    found = []
    for page in range(MOST_PAGES):
        answer = tvdb_data.get(
            f"series/{int(show_id)}/episodes/default/{language}",
            {"page": page},
        )
        found += (answer.get("data") or {}).get("episodes") or []
        if not (answer.get("links") or {}).get("next"):
            break
    cache.set(key, found, KEEP_FOR)
    return found


def _picture(address):
    """Return the address of a still, or None for one of another kind or place."""
    address = str(address or "")
    if address.startswith("/banners/"):
        address = PICTURES + address
    return address if TVDB_PICTURE.fullmatch(address) else None


def _episodes(show_id, wanted):
    """Return the episodes of a series by id, each text in the first language."""
    found = {}
    for language in wanted:
        for row in _rows(show_id, language):
            one = found.setdefault(
                row["id"],
                {
                    "id": row["id"],
                    "season": row.get("seasonNumber"),
                    "number": row.get("number"),
                    "aired": row.get("aired") or None,
                    "runtime": row.get("runtime") or None,
                    "title": "",
                    "overview": "",
                    "image": None,
                },
            )
            one["title"] = one["title"] or row.get("name") or ""
            one["overview"] = one["overview"] or row.get("overview") or ""
            one["image"] = one["image"] or _picture(row.get("image"))
    return found


def _season(episodes, season):
    return {one["number"]: one for one in episodes.values() if one["season"] == season}


def fetch(media_id, language, group=()):
    """Return the episodes of an anime, its specials and where they are from.

    `episodes` is keyed by the number on MyAnimeList. The specials are those of
    the series, without the ones that are an entry of the `group` of their own.
    None when TheTVDB has no series for it.
    """
    mapping = anime_mappings.fetch_mapping_data()
    targets = tvdb_data.targets(mapping, media_id)
    if not targets:
        return None
    wanted = languages(language)
    shows = {show_id: _episodes(show_id, wanted) for show_id, _, _ in targets}
    numbered = {}
    for show_id, season, ranges in targets:
        for number, one in _numbered(_season(shows[show_id], season), ranges):
            numbered.setdefault(number, one)

    listed = {show_id for show_id, season, _ in targets if season}
    taken = set()
    for member in {media_id, *group}:
        for show_id, season, ranges in tvdb_data.targets(mapping, member):
            if season == 0 and show_id in listed:
                taken.update(
                    one["id"]
                    for _, one in _numbered(_season(shows[show_id], 0), ranges)
                )
    specials = sorted(
        (
            one
            for show_id in listed
            for one in shows[show_id].values()
            if one["season"] == 0 and one["id"] not in taken
        ),
        key=lambda one: (one["aired"] or "9999", one["number"] or 0),
    )
    return {
        "episodes": numbered,
        "specials": specials,
        "url": f"{SITE}{int(targets[0][0])}",
    }


def of_season(specials, group, media_id):
    """Return the specials aired while this season of the group was the latest.

    `group` is the (media id, is a season, start date) of its entries, in order
    of release. The first season also takes the earlier ones, and the last one
    the later and the undated ones. A film or extra of the group has none.
    """
    seasons = [(one, start) for one, is_season, start in group if is_season]
    ids = [one for one, _ in seasons]
    if len(group) <= 1:
        return specials
    if media_id not in ids:
        return [] if seasons else specials
    index = ids.index(media_id)
    start = seasons[index][1] if index else ""
    end = seasons[index + 1][1] if index + 1 < len(seasons) else ""
    if index + 1 < len(seasons) and not end:
        # The next one has no date yet: this one is still the latest.
        end = "9999"

    def mine(one):
        if not one["aired"]:
            return index + 1 == len(seasons)
        return one["aired"] >= start and (not end or one["aired"] < end)

    return list(filter(mine, specials))


FAILURES = (
    requests.RequestException,
    tvdb_data.UnavailableError,
    AttributeError,
    KeyError,
    TypeError,
    ValueError,
)
