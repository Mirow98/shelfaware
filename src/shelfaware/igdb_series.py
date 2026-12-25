"""The series, videos and pictures of a game, the only provider query of our own.

Yamtrack's game metadata does not ask IGDB for them. One query brings all, and goes
through Yamtrack's own request function, token and rate limit.
"""

import logging
import re
from datetime import datetime

import requests
from django.conf import settings
from django.core.cache import cache
from django.utils import timezone

from app.models import MediaTypes, Sources
from app.providers import igdb, services

logger = logging.getLogger(__name__)

# IGDB game types that are a part of the story: main games and standalone
# expansions. The rest (DLC, editions, remasters, mods, packs) would repeat
# titles; those of one game are in its "expansions and editions".
PARTS = (0, 4)

IMAGES = "https://images.igdb.com/igdb/image/upload"
YOUTUBE_ID = re.compile(r"[\w-]{6,20}")


def _query(game_id):
    """Ask IGDB for the collections of a game, its videos and its pictures."""
    fields = (
        "name",
        "games.name",
        "games.game_type",
        "games.version_parent",
        "games.first_release_date",
        "games.cover.image_id",
    )
    listed = ",".join(f"collections.{field}" for field in fields)
    return services.api_request(
        Sources.IGDB.value,
        "POST",
        f"{igdb.base_url}/games",
        data=f"fields {listed},videos.name,videos.video_id,"
        f"screenshots.image_id,artworks.image_id;where id = {game_id};",
        headers={
            "Client-ID": settings.IGDB_ID,
            "Authorization": f"Bearer {igdb.get_access_token()}",
        },
    )


def _day(timestamp):
    if timestamp is None:
        return None
    zone = timezone.get_current_timezone()
    return datetime.fromtimestamp(timestamp, tz=zone).date().isoformat()


def _parts(games, game_id):
    """Keep the released or dated parts of the story, and this game."""
    kept = [
        game
        for game in games
        if game["id"] == game_id
        or (
            game.get("game_type") in PARTS
            and not game.get("version_parent")
            # Without a date they are announcements with no name yet.
            and game.get("first_release_date") is not None
        )
    ]
    # In release order; the ones without a date last.
    kept.sort(
        key=lambda game: (
            game.get("first_release_date") is None,
            game.get("first_release_date") or 0,
            game["name"],
        ),
    )
    return [
        {
            "source": Sources.IGDB.value,
            "media_type": MediaTypes.GAME.value,
            "media_id": game["id"],
            "title": game["name"],
            "image": igdb.get_image_url(game),
            "release_date": _day(game.get("first_release_date")),
        }
        for game in kept
    ]


def _pick(response, game_id):
    """Return the most specific collection that has this game and another."""
    found = []
    for collection in (response[0] if response else {}).get("collections") or []:
        parts = _parts(collection.get("games") or [], game_id)
        ids = [part["media_id"] for part in parts]
        if game_id in ids and len(parts) > 1:
            found.append({"name": collection["name"], "items": parts})
    return min(found, key=lambda one: len(one["items"]), default=None)


def _gallery(response):
    """Return the videos and pictures of a game, or None when it has none."""
    row = response[0] if response else {}
    videos = [
        {"name": video.get("name") or "", "youtube_id": video["video_id"]}
        for video in row.get("videos") or []
        # It becomes part of an address.
        if YOUTUBE_ID.fullmatch(video.get("video_id") or "")
    ]
    # What the game looks like first, then the drawings about it.
    images = [*(row.get("screenshots") or []), *(row.get("artworks") or [])]
    pictures = [
        {
            "small": f"{IMAGES}/t_screenshot_med/{image['image_id']}.jpg",
            "large": f"{IMAGES}/t_1080p/{image['image_id']}.jpg",
        }
        for image in images
        if image.get("image_id")
    ]
    return {"videos": videos, "pictures": pictures} if videos or pictures else None


def _known(kind, game_id):
    """Return one part of what IGDB says, or None when unknown or unreachable."""
    keys = {
        "series": f"shelfaware_igdb_series_{game_id}",
        "gallery": f"shelfaware_igdb_gallery_{game_id}",
    }
    found = cache.get(keys[kind])
    if found is None:
        try:
            response = _query(int(game_id))
            # False marks "none", so it is not asked again for a day.
            answer = {
                "series": _pick(response, int(game_id)) or False,
                "gallery": _gallery(response) or False,
            }
        except (services.ProviderAPIError, requests.RequestException, KeyError):
            # The page works without the tabs.
            logger.warning("IGDB extras of %s not available", game_id, exc_info=True)
            return None
        for name, key in keys.items():
            cache.set(key, answer[name])
        found = answer[kind]
    return found or None


def series_of(game_id):
    """Return the series of a game, or None when unknown or unreachable."""
    return _known("series", game_id)


def gallery_of(game_id):
    """Return the videos and pictures of a game, or None."""
    return _known("gallery", game_id)
