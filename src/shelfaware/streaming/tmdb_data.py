"""The TMDB queries of our own, through Yamtrack's request function.

Yamtrack's search gives neither year nor original name, and its metadata is in
the language of the instance. Services name things in the user's language, so
both are asked in that one too.
"""

import requests
from django.conf import settings
from django.core.cache import cache

from app.models import Sources
from app.providers import services, tmdb

# What TMDB accepts in one request.
SEASONS_PER_REQUEST = 20
SEARCH_PAGES = 3
# The genre of TMDB that tells an anime from a live-action of the same name.
ANIMATION = 16
CACHE_SECONDS = 60 * 60 * 24


def languages(source_language):
    """Return the languages to ask in: the service's, the instance's, English."""
    found = []
    for language in (source_language, settings.TMDB_LANG, "en-US"):
        if not language:
            continue
        wanted = "en-US" if language.lower().startswith("en") else language
        if wanted not in found:
            found.append(wanted)
    return found


def _ask(path, language, **params):
    try:
        return services.api_request(
            Sources.TMDB.value,
            "GET",
            f"{tmdb.base_url}/{path}",
            params={**tmdb.base_params, "language": language, **params},
        )
    except requests.exceptions.HTTPError as error:
        tmdb.handle_error(error)


def _year(date):
    return int(date[:4]) if date and date[:4].isdigit() else None


def _animated(data):
    """Tell whether the details of a title say it is an animation."""
    return any(one.get("id") == ANIMATION for one in data.get("genres") or [])


def _result(media_type, found):
    return {
        "media_type": media_type,
        "source": Sources.TMDB.value,
        "media_id": str(found["id"]),
        "title": found.get("title") or found.get("name") or "",
        "original_title": found.get("original_title")
        or found.get("original_name")
        or "",
        "year": _year(found.get("release_date") or found.get("first_air_date")),
        "image": tmdb.get_image_url(found.get("poster_path")),
        "animated": ANIMATION in (found.get("genre_ids") or []),
    }


def search(media_type, query, language):
    """Return the movies or series a name finds, most relevant first."""
    cache_key = f"shelfaware_tmdb_search_{media_type}_{language}_{query}"
    found = cache.get(cache_key)
    if found is None:
        params = {"query": query}
        if settings.TMDB_NSFW:
            params["include_adult"] = "true"
        found = []
        page = pages = 1
        while page <= min(pages, SEARCH_PAGES):
            data = _ask(f"search/{media_type}", language, page=page, **params)
            found += [_result(media_type, one) for one in data.get("results") or []]
            pages = data.get("total_pages") or 1
            page += 1
        cache.set(cache_key, found, CACHE_SECONDS)
    return found


def image_url(path):
    """Return the address of a picture of TMDB, or None without one."""
    return tmdb.get_image_url(path) if path else None


def _season(data):
    return {
        "number": data["season_number"],
        "name": data.get("name") or "",
        "episodes": [
            {
                "number": episode["episode_number"],
                "name": episode.get("name") or "",
                "air_date": episode.get("air_date"),
                "runtime": episode.get("runtime"),
                "still": episode.get("still_path"),
            }
            for episode in data.get("episodes") or []
        ],
    }


def show(media_id, language):
    """Return every season and episode of a series, in one language."""
    cache_key = f"shelfaware_tmdb_episodes_{media_id}_{language}"
    data = cache.get(cache_key)
    if data is None:
        base = _ask(f"tv/{media_id}", language, append_to_response="external_ids")
        numbers = [one["season_number"] for one in base.get("seasons") or []]
        seasons = []
        for start in range(0, len(numbers), SEASONS_PER_REQUEST):
            wanted = [
                f"season/{number}"
                for number in numbers[start : start + SEASONS_PER_REQUEST]
            ]
            answer = _ask(
                f"tv/{media_id}",
                language,
                append_to_response=",".join(wanted),
            )
            seasons += [_season(answer[name]) for name in wanted if name in answer]
        data = {
            "title": base.get("name") or "",
            "year": _year(base.get("first_air_date")),
            "tvdb_id": (base.get("external_ids") or {}).get("tvdb_id"),
            "animated": _animated(base),
            "seasons": seasons,
        }
        cache.set(cache_key, data, CACHE_SECONDS)
    return data


def movie(media_id, language):
    """Return the year and the runtime of a movie."""
    cache_key = f"shelfaware_tmdb_movie_{media_id}_{language}"
    data = cache.get(cache_key)
    if data is None:
        answer = _ask(f"movie/{media_id}", language)
        data = {
            "title": answer.get("title") or "",
            "year": _year(answer.get("release_date")),
            "runtime": answer.get("runtime"),
            "animated": _animated(answer),
        }
        cache.set(cache_key, data, CACHE_SECONDS)
    return data
