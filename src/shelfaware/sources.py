"""Requests Yamtrack does not make: what is popular in each media.

They go through Yamtrack's own request function, tokens and rate limits, and
are made by the background job only (see discover_fill.py).
"""

import requests
from django.conf import settings
from django.core.cache import cache

from app.models import MediaTypes, Sources
from app.providers import igdb, mal, services, tmdb

# TMDB genre, and IGDB theme.
ANIMATION = 16
EROTIC = 42
# IGDB popularity type: visits to the game's page.
VISITS = 1
# IGDB game types worth suggesting: games, standalone expansions, remakes,
# remasters and expanded games. The rest is DLC, updates and packs.
GAMES = (0, 4, 8, 9, 10)
# More than the screen shows, so there is something left after filtering.
TMDB_PAGES = 2
MAL_LIMIT = 50
IGDB_LIMIT = 80


def clean_image(url):
    """Return the cover address, empty for Yamtrack's "no image"."""
    return url if url and url != settings.IMG_NONE else ""


def _entry(media_id, title, image):
    return {"media_id": str(media_id), "title": title, "image": clean_image(image)}


def _request(source, method, url, **kwargs):
    try:
        return services.api_request(source, method, url, **kwargs)
    except requests.exceptions.HTTPError as error:
        raise services.ProviderAPIError(source, error) from error


def _japanese_animation(one):
    """Tell an anime listed as a series: it is followed through MyAnimeList."""
    return ANIMATION in (one.get("genre_ids") or []) and (
        one.get("original_language") == "ja"
        or "JP" in (one.get("origin_country") or [])
    )


def _trending(media_type):
    """Return what TMDB says is trending this week."""
    kind = "movie" if media_type == MediaTypes.MOVIE.value else "tv"
    found = []
    for page in range(1, TMDB_PAGES + 1):
        response = _request(
            Sources.TMDB.value,
            "GET",
            f"{tmdb.base_url}/trending/{kind}/week",
            params={**tmdb.base_params, "page": page},
        )
        for one in response["results"]:
            adult = one.get("adult") or one.get("softcore")
            if adult and not settings.TMDB_NSFW:
                continue
            if kind == "tv" and _japanese_animation(one):
                continue
            image = tmdb.get_image_url(one.get("poster_path"))
            found.append(_entry(one["id"], tmdb.get_title(one), image))
    return found


def _airing():
    """Return the anime airing now, in MyAnimeList's order."""
    params = {"ranking_type": "airing", "limit": MAL_LIMIT, "fields": "title"}
    if settings.MAL_NSFW:
        params["nsfw"] = "true"
    response = _request(
        Sources.MAL.value,
        "GET",
        f"{mal.base_url}/anime/ranking",
        params=params,
        headers={"X-MAL-CLIENT-ID": settings.MAL_API},
    )
    return [
        _entry(one["node"]["id"], one["node"]["title"], mal.get_image_url(one["node"]))
        for one in response["data"]
    ]


def _igdb(path, data):
    """Ask IGDB, renewing the access token once if it was revoked."""
    for attempt in (1, 2):
        try:
            return services.api_request(
                Sources.IGDB.value,
                "POST",
                f"{igdb.base_url}/{path}",
                data=data,
                headers={
                    "Client-ID": settings.IGDB_ID,
                    "Authorization": f"Bearer {igdb.get_access_token()}",
                },
            )
        except requests.exceptions.HTTPError as error:
            # Raises unless it was the token, which it then forgets.
            igdb.handle_error(error)
            if attempt == 2:  # noqa: PLR2004
                raise services.ProviderAPIError(Sources.IGDB.value, error) from error
    return []


def _most_visited():
    """Return the games most visited on IGDB, the most popular first."""
    popular = _igdb(
        "popularity_primitives",
        f"fields game_id; where popularity_type = {VISITS}; "
        f"sort value desc; limit {IGDB_LIMIT};",
    )
    ids = [one["game_id"] for one in popular]
    if not ids:
        return []
    listed = ",".join(str(game_id) for game_id in ids)
    games = {
        one["id"]: one
        for one in _igdb(
            "games",
            "fields name,cover.image_id,game_type,themes,version_parent; "
            f"where id = ({listed}); limit {IGDB_LIMIT};",
        )
    }
    found = []
    for game_id in ids:
        game = games.get(game_id)
        if not game or game.get("game_type") not in GAMES:
            continue
        if game.get("version_parent"):
            continue
        if EROTIC in (game.get("themes") or []) and not settings.IGDB_NSFW:
            continue
        found.append(_entry(game_id, game["name"], igdb.get_image_url(game)))
    return found


def unique(entries):
    """Keep the first place of each title: a provider's pages can overlap."""
    seen = {}
    for entry in entries:
        seen.setdefault(str(entry["media_id"]), entry)
    return list(seen.values())


def popular(media_type):
    """Return the ranking of a media type, in order."""
    if media_type == MediaTypes.ANIME.value:
        return unique(_airing())
    if media_type == MediaTypes.GAME.value:
        return unique(_most_visited())
    return unique(_trending(media_type))


def sequels(media_id):
    """Return the anime MyAnimeList calls sequels of one.

    Yamtrack's metadata lists the related anime without saying how they relate.
    """
    response = _request(
        Sources.MAL.value,
        "GET",
        f"{mal.base_url}/anime/{media_id}",
        params={"fields": "related_anime"},
        headers={"X-MAL-CLIENT-ID": settings.MAL_API},
    )
    return [
        _entry(
            one["node"]["id"],
            one["node"]["title"],
            mal.get_image_url(one["node"]),
        )
        for one in response.get("related_anime") or []
        if one.get("relation_type") == "sequel"
    ]


def anime_relations(media_id):
    """Return one anime of MyAnimeList with how each related one relates to it."""
    response = _request(
        Sources.MAL.value,
        "GET",
        f"{mal.base_url}/anime/{media_id}",
        params={
            "fields": "media_type,num_episodes,start_date,status,related_anime",
        },
        headers={"X-MAL-CLIENT-ID": settings.MAL_API},
    )
    return {
        "title": response["title"],
        "image": clean_image(mal.get_image_url(response)),
        "kind": response.get("media_type") or "",
        "episodes": response.get("num_episodes") or None,
        "start_date": response.get("start_date") or "",
        "airing_status": response.get("status") or "",
        "relations": [
            [str(one["node"]["id"]), one.get("relation_type") or ""]
            for one in response.get("related_anime") or []
        ],
    }


def animation_name():
    """Return TMDB's name for animation, in the language of the instance."""
    key = f"shelfaware_tmdb_animation_{settings.TMDB_LANG}"
    name = cache.get(key)
    if name is None:
        response = _request(
            Sources.TMDB.value,
            "GET",
            f"{tmdb.base_url}/genre/tv/list",
            params=tmdb.base_params,
        )
        name = next(
            (one["name"] for one in response["genres"] if one["id"] == ANIMATION),
            "Animation",
        )
        cache.set(key, name)
    return name
