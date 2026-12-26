"""Videos and pictures of a title, and what of them may reach the page (spec 0016).

Every provider goes through the checks here: only pictures of its own host in the
four formats covers are opened in, and only YouTube videos, of which only the id
is kept. What does not match is dropped, and the page shows the rest.
"""

import logging
import re

import requests
from django.conf import settings
from django.core.cache import cache

from app.models import MediaTypes, Sources
from app.providers import mal, services, tmdb
from shelfaware import patience

logger = logging.getLogger(__name__)

MAX_VIDEOS = 24
MAX_PICTURES = 30
# Trailers first, then teasers, then what else the provider has.
KINDS = ("trailer", "teaser", "other")
# The languages of the interface.
LANGUAGES = ("pt", "en")

# A file name of a picture, in the formats of covers.FORMATS. No dots before the
# extension, so no path climbs.
FILE = r"[A-Za-z0-9_-]+\.(?i:jpe?g|png|webp|gif)"
TMDB_PATH = re.compile(rf"/{FILE}")
TMDB_IMAGES = "https://image.tmdb.org/t/p"
MAL_PICTURE = re.compile(
    rf"https://cdn\.myanimelist\.net/images/anime/(?:[A-Za-z0-9_-]+/)*{FILE}",
)
IGDB_ID = re.compile(r"[a-z0-9_]{1,40}")
IGDB_IMAGES = "https://images.igdb.com/igdb/image/upload"
YOUTUBE_ID = re.compile(r"[A-Za-z0-9_-]{11}")
YOUTUBE_ADDRESS = re.compile(
    r"https://(?:youtu\.be/|(?:www\.)?youtube\.com/watch\?v=)"
    r"([A-Za-z0-9_-]{11})(?:[?&][A-Za-z0-9_=&.-]*)?",
)


def matches(pattern, value):
    """Return the match of a whole text, or None for anything else."""
    return pattern.fullmatch(value) if isinstance(value, str) else None


def rows(value):
    """Return the objects of a list a provider sent, whatever else came in it."""
    if not isinstance(value, list):
        return []
    return [row for row in value if isinstance(row, dict)]


def _part(value, key):
    return value.get(key) if isinstance(value, dict) else None


def video(youtube_id, name, *, kind="other", language=None):
    """Return a video of the page, or None when the id is not one of YouTube."""
    if not matches(YOUTUBE_ID, youtube_id):
        return None
    return {
        "name": name if isinstance(name, str) else "",
        "youtube_id": youtube_id,
        "kind": kind,
        "language": language,
    }


def _picture(small, large, *, upright=False):
    return {"small": small, "large": large, "upright": upright}


def tmdb_picture(row):
    """Return a picture of TMDB, in an address of ours."""
    path = row.get("file_path")
    if not matches(TMDB_PATH, path):
        return None
    # The original is several times larger than the screen needs.
    return _picture(f"{TMDB_IMAGES}/w780{path}", f"{TMDB_IMAGES}/w1280{path}")


def mal_picture(row):
    """Return a picture of MyAnimeList: other covers, so upright."""
    small, large = row.get("medium"), row.get("large")
    if not matches(MAL_PICTURE, large):
        return None
    small = small if matches(MAL_PICTURE, small) else large
    return _picture(small, large, upright=True)


def igdb_picture(row):
    """Return a picture of IGDB, which gives an id and no address."""
    image_id = row.get("image_id")
    if not matches(IGDB_ID, image_id):
        return None
    return _picture(
        f"{IGDB_IMAGES}/t_screenshot_med/{image_id}.jpg",
        f"{IGDB_IMAGES}/t_1080p/{image_id}.jpg",
    )


def _unique(found, key):
    kept = {}
    for one in found:
        if one:
            kept.setdefault(one[key], one)
    return list(kept.values())


def assemble(videos, pictures):
    """Put the accepted ones in order, or return None when there is nothing."""
    # The rarer language first, so the limit does not cut it; the page reorders
    # within each kind by the language of the interface.
    videos = sorted(
        _unique(videos, "youtube_id"),
        key=lambda one: (KINDS.index(one["kind"]), one["language"] != "pt"),
    )[:MAX_VIDEOS]
    pictures = _unique(pictures, "large")[:MAX_PICTURES]
    if not videos and not pictures:
        return None
    return {"videos": videos, "pictures": pictures}


def _from_tmdb(media_type, media_id):
    kind = "movie" if media_type == MediaTypes.MOVIE.value else "tv"
    answer = services.api_request(
        Sources.TMDB.value,
        "GET",
        f"{tmdb.base_url}/{kind}/{int(media_id)}",
        params={
            **tmdb.base_params,
            "append_to_response": "videos,images",
            # Few titles have videos in Portuguese.
            "include_video_language": "pt,en",
            # The pictures with no text on them.
            "include_image_language": "null",
        },
    )
    found = rows(_part(_part(answer, "videos"), "results"))
    # What the studio published itself comes first.
    found.sort(key=lambda row: not row.get("official"))
    videos = [
        video(
            row.get("key"),
            row.get("name"),
            kind=str(row.get("type")).lower()
            if row.get("type") in ("Trailer", "Teaser")
            else "other",
            language=row.get("iso_639_1")
            if row.get("iso_639_1") in LANGUAGES
            else None,
        )
        for row in found
        if row.get("site") == "YouTube"
    ]
    backdrops = rows(_part(_part(answer, "images"), "backdrops"))
    return videos, [tmdb_picture(row) for row in backdrops], len(backdrops)


def _from_mal(media_id):
    answer = services.api_request(
        Sources.MAL.value,
        "GET",
        f"{mal.base_url}/anime/{int(media_id)}",
        params={"fields": "pictures,videos"},
        headers={"X-MAL-CLIENT-ID": settings.MAL_API},
    )
    videos = []
    # Not in MyAnimeList's reference: without it, the pictures still show.
    for row in rows(_part(answer, "videos")):
        found = matches(YOUTUBE_ADDRESS, row.get("url"))
        videos.append(video(found[1], row.get("title")) if found else None)
    pictures = rows(_part(answer, "pictures"))
    return videos, [mal_picture(row) for row in pictures], len(pictures)


def _keep(key, media_type, media_id):
    if media_type == MediaTypes.ANIME.value:
        videos, pictures, sent = _from_mal(media_id)
    else:
        videos, pictures, sent = _from_tmdb(media_type, media_id)
    if sent and not any(pictures):
        # The provider may have moved its pictures to another address.
        logger.warning("No picture of %s %s accepted", media_type, media_id)
    found = assemble(videos, pictures) or False
    cache.set(key, found)
    return found


def of(media_type, media_id):
    """Return the gallery of a film, series or anime, or None.

    Kept for a day, "none" included; a failure is not, and the page does without.
    """
    key = f"shelfaware_gallery_{media_type}_{media_id}"
    found = cache.get(key)
    if found is None:
        anime = media_type == MediaTypes.ANIME.value
        provider = Sources.MAL.value if anime else Sources.TMDB.value
        try:
            found = patience.ask(provider, _keep, key, media_type, media_id)
        except (services.ProviderAPIError, requests.RequestException):
            logger.warning(
                "Gallery of %s %s not available",
                media_type,
                media_id,
                exc_info=True,
            )
            return None
    return found or None
