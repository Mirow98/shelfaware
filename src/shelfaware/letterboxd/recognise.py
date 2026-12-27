"""Which film of the catalogue a name of Letterboxd is.

Its export has no id of TMDB or IMDb, only name and year. It is a list of films,
so films are looked for first; only without one is the name taken for an episode
of a series of episodes, or for a series.
"""

from app.models import MediaTypes
from shelfaware.models import StreamingTitle
from shelfaware.streaming import matching, tmdb_data

MOVIE = MediaTypes.MOVIE.value
SERIES = MediaTypes.TV.value


def _search(media_type, name, key, year, language):
    """Return the results with this name and year, and the others."""
    exact, others = {}, {}
    for one_language in tmdb_data.languages(language):
        for result in tmdb_data.search(media_type, name, one_language):
            bucket = exact if matching._same(result, key, year) else others
            bucket.setdefault(result["media_id"], result)
        if exact:
            break
    return list(exact.values()), [
        one for media_id, one in others.items() if media_id not in exact
    ]


def _settle(found, year, held):
    """Return the one meant among several of a name, or None.

    The only one; else the only one of the exact year; else, of those, the only
    one the library already has.
    """
    if len(found) == 1:
        return found[0]
    exact = [one for one in found if year and one["year"] == year]
    if len(exact) == 1:
        return exact[0]
    mine = [one for one in exact or found if one["media_id"] in held]
    return mine[0] if len(mine) == 1 else None


def _as_an_episode(row, language):
    """Read "Series: Episode", listed as a film, when the series has it.

    The year is of the episode, so it is not compared with the series.
    """
    for series, episode in matching.suffixes(row.name):
        found, _ = matching._search((SERIES,), series, None, language)
        if found and matching.find_episode(
            found["media_id"],
            language,
            episode_names=[episode],
        ):
            return found
    return None


def recognise(row, library, language):
    """Set on a title which one of the catalogue it is, or put it in review."""
    held = {
        media_id
        for (media_type, _), same in library.by_name.items()
        if media_type == MOVIE
        for media_id in same
    }
    films, others = _search(MOVIE, row.name, row.key, row.year, language)
    found = _settle(films, row.year, held)
    if not films:
        found = _as_an_episode(row, language)
        if not found:
            found, series = matching._search((SERIES,), row.name, row.year, language)
            others = others or series
    if found:
        matching.matched_as(row, found)
    else:
        row.state = StreamingTitle.State.REVIEW
        # Those of the exact year first.
        films.sort(key=lambda one: one["year"] != row.year)
        row.candidates = [*films, *others][: matching.MAX_CANDIDATES]
    row.save()
