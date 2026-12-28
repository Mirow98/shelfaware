"""What TMDB says of one episode: who made it, what the public thinks (spec 0030).

Asked apart from the page, which shows without it. A series is asked by season
and number; an episode of an anime is found by the TheTVDB id its list comes
from. Kept for a day, "nothing" included; a failure is not.
"""

import logging

import requests
from django.core.cache import cache
from django.http import Http404

from app.providers import services, tmdb
from shelfaware import (
    anime_episodes,
    anime_info,
    cast,
    details,
    episode_page,
    gallery,
    imdb,
    patience,
)

logger = logging.getLogger(__name__)

KEEP_FOR = 60 * 60 * 24
# The jobs of TMDB's crew in each block of the page.
JOBS = {
    "directors": ("Director", "Series Director"),
    "writers": ("Writer", "Screenplay", "Teleplay", "Story"),
    "storyboard": ("Storyboard Artist", "Storyboard"),
    "animation": ("Supervising Animation Director", "Animation Director"),
}
MOST_PEOPLE = 30
FACES = f"{gallery.TMDB_IMAGES}/w185"
SITE = "https://www.themoviedb.org/tv"
FAILURES = (
    services.ProviderAPIError,
    requests.RequestException,
    AttributeError,
    KeyError,
    TypeError,
    ValueError,
)


def _get(path, **params):
    return services.api_request(
        "tmdb",
        "GET",
        f"{tmdb.base_url}/{path}",
        params={**tmdb.base_params, **params},
    )


def _find(tvdb_id):
    """Return (show, season, number) on TMDB of an episode of TheTVDB, or None."""
    found = _get(f"find/{int(tvdb_id)}", external_source="tvdb_id")
    hit = gallery.rows(found.get("tv_episode_results"))
    if not hit:
        return None
    return hit[0]["show_id"], hit[0]["season_number"], hit[0]["episode_number"]


def _names(crew, jobs):
    """Return who had one of these jobs, in their order, each once."""
    found = [row.get("name") for job in jobs for row in crew if row.get("job") == job]
    return list(dict.fromkeys(name for name in found if isinstance(name, str) and name))


def _person(row):
    path = row.get("profile_path")
    return {
        "name": str(row.get("name") or ""),
        "character": str(row.get("character") or ""),
        "image": f"{FACES}{path}" if gallery.matches(gallery.TMDB_PATH, path) else None,
    }


def _answer(show, season, number):
    """Return what TMDB says of the episode, in the shape of the page."""
    data = _get(
        f"tv/{int(show)}/season/{int(season)}/episode/{int(number)}",
        append_to_response="credits,images,videos,external_ids",
        # Stills carry no language; few videos have Portuguese.
        include_image_language="null,en",
        include_video_language="pt,en,ja",
    )
    credits_ = data.get("credits") or {}
    crew = gallery.rows(credits_.get("crew")) or gallery.rows(data.get("crew"))
    guests = gallery.rows(credits_.get("guest_stars")) or gallery.rows(
        data.get("guest_stars")
    )
    stills = gallery.rows((data.get("images") or {}).get("stills"))
    videos = [
        gallery.video(row.get("key"), row.get("name"))
        for row in gallery.rows((data.get("videos") or {}).get("results"))
        if row.get("site") == "YouTube"
    ]
    return {
        # Its own score has too few votes to tell anything (spec 0032).
        "imdb_id": (data.get("external_ids") or {}).get("imdb_id"),
        **{block: _names(crew, jobs) for block, jobs in JOBS.items()},
        "cast": [
            _person(row)
            for row in gallery.rows(credits_.get("cast"))[:MOST_PEOPLE]
        ],
        "guests": [_person(row) for row in guests[:MOST_PEOPLE]],
        "pictures": [
            picture for row in stills if (picture := gallery.tmdb_picture(row))
        ][: gallery.MAX_PICTURES],
        "videos": [video for video in videos if video][: gallery.MAX_VIDEOS],
        "source_url": f"{SITE}/{int(show)}/season/{int(season)}/episode/{int(number)}",
    }


def _nothing():
    return {
        "imdb_id": None,
        **{block: [] for block in JOBS},
        "cast": [],
        "guests": [],
        "pictures": [],
        "videos": [],
        "source_url": None,
    }


def _anime(tvdb_id):
    found = _find(tvdb_id)
    return _answer(*found) if found else _nothing()


def _kept(key, function, *args):
    """Return the answer of the cache, or ask and keep it."""
    found = cache.get(key)
    if found is None:
        found = function(*args)
        cache.set(key, found, KEEP_FOR)
    return found


def _tvdb_id(user, media_id, number, special):
    """Return the TheTVDB id of an episode of an anime, or None."""
    if special is not None:
        return special
    group = anime_episodes._group_of(user, media_id)  # noqa: SLF001
    found = patience.ask(
        "tvdb",
        anime_info.fetch,
        media_id,
        "en",
        [one for one, _, _ in group],
    )
    episode = found["episodes"].get(number) if found else None
    return episode["id"] if episode else None


def _ask(user, media_type, media_id, season, number, special):
    """Return what TMDB says of the episode, from the cache when it was asked."""
    try:
        if media_type == episode_page.TV:
            key = f"shelfaware_episode2_tmdb_{int(media_id)}_{season}_{number}"
            return patience.ask("tmdb", _kept, key, _answer, media_id, season, number)
        tvdb_id = _tvdb_id(user, media_id, number, special)
        if tvdb_id is None:
            return _nothing()
        key = f"shelfaware_episode2_tmdb_of_tvdb_{int(tvdb_id)}"
        return patience.ask("tmdb", _kept, key, _anime, tvdb_id)
    except requests.HTTPError as error:
        # An episode TMDB does not have is not a failure.
        if getattr(error.response, "status_code", None) == requests.codes.not_found:
            return _nothing()
        raise


def _as_characters(media_id, people):
    """Show each voice with the picture of the character, when one is found."""
    picture = cast.pictures(media_id)
    return [
        one | {"image": picture(one["character"], one["name"]) or one["image"]}
        for one in people
    ]


def of(user, media_type, source, media_id, code):
    """Return what is said of an episode; raise one of FAILURES when TMDB cannot."""
    if episode_page.SOURCES.get(media_type) != source:
        msg = "title not found"
        raise Http404(msg)
    details.check_identity(user, media_type, source, media_id)
    season, number, special = episode_page.parse(media_type, code)
    found = dict(_ask(user, media_type, media_id, season, number, special))
    if media_type == episode_page.ANIME and (found["cast"] or found["guests"]):
        for block in ("cast", "guests"):
            found[block] = _as_characters(media_id, found[block])
    # Apart from what is kept of TMDB: the file of IMDb changes on its own days.
    imdb_id = found.pop("imdb_id")
    score = imdb.of(imdb_id)
    return found | {
        "score": score[0] if score else None,
        "votes": score[1] if score else 0,
        "score_url": imdb.url(imdb_id) if score else None,
    }
