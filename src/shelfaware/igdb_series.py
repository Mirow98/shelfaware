"""The games of a series, the only provider query of our own.

Yamtrack's game metadata does not ask IGDB for the series. The query goes
through Yamtrack's own request function, token and rate limit.
"""

import logging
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


def _query(game_id):
    """Ask IGDB for every game of the collections of one game."""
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
        data=f"fields {listed};where id = {game_id};",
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


def series_of(game_id):
    """Return the series of a game, or None when unknown or unreachable."""
    key = f"shelfaware_igdb_series_{game_id}"
    series = cache.get(key)
    if series is None:
        try:
            # False marks "no series", so it is not asked again for a day.
            series = _pick(_query(int(game_id)), int(game_id)) or False
        except (services.ProviderAPIError, requests.RequestException, KeyError):
            # The page works without the tab.
            logger.warning("IGDB series of %s not available", game_id, exc_info=True)
            return None
        cache.set(key, series)
    return series or None
