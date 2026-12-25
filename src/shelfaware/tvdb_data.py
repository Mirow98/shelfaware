"""What is asked of TVDB, and which of its titles an anime of MyAnimeList is."""

import requests

from app.providers import services, tvdb


class UnavailableError(Exception):
    """TVDB gave no answer, or refused the key."""


def get(path, params=None):
    """Return what TVDB answers at an address, nothing when it has no such title."""
    for attempt in range(2):
        token = tvdb.get_access_token()
        if not token:
            raise UnavailableError
        try:
            return services.api_request(
                tvdb.PROVIDER,
                "GET",
                f"{tvdb.BASE_URL}/{path}",
                params=params,
                headers={"Authorization": f"Bearer {token}"},
            )
        except requests.HTTPError as error:
            if error.response.status_code == requests.codes.not_found:
                return {}
            # An expired token is forgotten there, and asked for again here.
            if attempt or not tvdb.handle_error(error):
                raise
    raise UnavailableError


def targets(mapping, media_id):
    """Return the (show, season, ranges) of TVDB an anime is, specials last."""
    found = []
    for descriptor, ranges in (mapping.get(f"mal:{media_id}") or {}).items():
        provider, show_id, *rest = descriptor.split(":")
        if provider == "tvdb_show" and rest and rest[0][1:].isdigit():
            found.append((show_id, int(rest[0][1:]), ranges))
    return sorted(found, key=lambda target: target[1] == 0)


def page(mapping, media_id):
    """Return the ("series" or "movies", id) an anime is in TVDB, or None.

    A film may also be a special of a series: its own page says more of it.
    """
    for descriptor in mapping.get(f"mal:{media_id}") or {}:
        provider, _, movie_id = descriptor.partition(":")
        if provider == "tvdb_movie" and movie_id.isdigit():
            return "movies", movie_id
    shows = targets(mapping, media_id)
    return ("series", shows[0][0]) if shows else None
