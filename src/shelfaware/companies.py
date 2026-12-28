"""Who made a title: its studios, or the developers and publishers of a game.

Yamtrack keeps three companies of a film or series, and does not say what each
company of a game did, so both are asked in queries of our own.
"""

import logging

import requests
from django.conf import settings
from django.core.cache import cache

from app.models import MediaTypes, Sources
from app.providers import igdb, services, tmdb
from shelfaware import patience
from shelfaware.gallery import rows

logger = logging.getLogger(__name__)

# The fields of ItemInfo, of the API and of the filters.
ROLES = ("studios", "developers", "publishers")
TMDB_KINDS = {MediaTypes.MOVIE.value: "movie", MediaTypes.TV.value: "tv"}


def _names(found):
    """Return the names, each once and in the provider's order."""
    return list(dict.fromkeys(str(name) for name in found if name))


def _name(row):
    return row.get("name") if isinstance(row, dict) else None


def _other_names(answer):
    """Return the name in English and the names to search by, of TMDB (spec 0029)."""
    original = answer.get("original_title") or answer.get("original_name") or ""
    translated = {}
    for one in rows((answer.get("translations") or {}).get("translations")):
        data = one.get("data") or {}
        if name := data.get("title") or data.get("name"):
            translated[one.get("iso_639_1"), one.get("iso_3166_1")] = name
    english = translated.get(("en", "US")) or translated.get(("en", "GB"))
    # TMDB leaves the translation empty when it is the original name.
    if not english:
        english = original if answer.get("original_language") == "en" else ""
    names = [english, original, *(translated.get(("pt", c)) for c in ("BR", "PT"))]
    return {"english": english[:500], "names": _names(names)}


def _from_tmdb(kind, media_id):
    answer = services.api_request(
        Sources.TMDB.value,
        "GET",
        f"{tmdb.base_url}/{kind}/{int(media_id)}",
        params={**tmdb.base_params, "append_to_response": "translations"},
    )
    studios = _names(map(_name, rows(answer.get("production_companies"))))
    return {"studios": studios, **_other_names(answer)}


def _from_igdb(media_id):
    query = (
        "fields involved_companies.company.name,involved_companies.developer,"
        "involved_companies.publisher,alternative_names.name;"
        f"where id = {int(media_id)};"
    )
    for attempt in range(2):
        try:
            answer = services.api_request(
                Sources.IGDB.value,
                "POST",
                f"{igdb.base_url}/games",
                data=query,
                headers={
                    "Client-ID": settings.IGDB_ID,
                    "Authorization": f"Bearer {igdb.get_access_token()}",
                },
            )
            break
        except requests.HTTPError as error:
            # An expired token is forgotten there; any other refusal goes up.
            if attempt or not igdb.handle_error(error):
                raise
    game = answer[0] if answer else {}
    involved = rows(game.get("involved_companies"))
    return {
        "names": _names(map(_name, rows(game.get("alternative_names")))),
        # The others only ported it, or helped.
        "developers": _names(
            _name(row.get("company")) for row in involved if row.get("developer")
        ),
        "publishers": _names(
            _name(row.get("company")) for row in involved if row.get("publisher")
        ),
    }


def ask(media_type, source, media_id, details):
    """Return who made a title, and its other names when the same answer has them.

    What a failing provider raises goes up. `details` is what Yamtrack already
    asked about it.
    """
    found = {}
    if source == Sources.TMDB.value and media_type in TMDB_KINDS:
        try:
            found = _from_tmdb(TMDB_KINDS[media_type], media_id)
        except requests.HTTPError as error:
            # Gone from there: nothing to know, and no reason to stop the others.
            if error.response.status_code != requests.codes.not_found:
                raise
    elif source == Sources.IGDB.value and media_type == MediaTypes.GAME.value:
        found = _from_igdb(media_id)
    elif media_type == MediaTypes.ANIME.value:
        found = {"studios": _names(details.get("studios") or [])}
    return dict.fromkeys(ROLES, ()) | found


def _keep(key, *title):
    answer = ask(*title)
    found = {role: answer[role] for role in ROLES}
    cache.set(key, found)
    return found


def of(media_type, source, media_id, details):
    """Return who made a title for its page, kept for a day.

    Without an answer, what Yamtrack knows: some studios, and for a game nothing,
    since it would not say who did what.
    """
    key = f"shelfaware_companies_{media_type}_{source}_{media_id}"
    found = cache.get(key)
    if found is None:
        try:
            found = patience.ask(
                source,
                _keep,
                key,
                media_type,
                source,
                media_id,
                details,
            )
        except (services.ProviderAPIError, requests.RequestException):
            logger.warning(
                "Companies of %s %s not available",
                media_type,
                media_id,
                exc_info=True,
            )
            return dict.fromkeys(ROLES, ()) | {"studios": details.get("studios") or ()}
    return found
