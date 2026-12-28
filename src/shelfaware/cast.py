"""The characters of an anime, with their pictures and voices (spec 0017).

Yamtrack asks MyAnimeList for no cast. TVDB has pictures and voices, of the whole
series; without it, MyAnimeList has the characters of each season and no voices.
"""

import logging
import re
import unicodedata

import requests
from django.conf import settings
from django.core.cache import cache

from app.models import Sources
from app.providers import mal, services
from integrations.webhooks import anime_mappings
from shelfaware import patience, tvdb_data
from shelfaware.gallery import FILE, matches, rows

logger = logging.getLogger(__name__)

MAX_CHARACTERS = 30
# MyAnimeList does not put the main ones first, so more than those are asked for.
MOST_ASKED = 100
# Only pictures of these addresses reach the page.
TVDB_PICTURE = re.compile(
    rf"https://artworks\.thetvdb\.com/banners/(?:[A-Za-z0-9_-]+/)*{FILE}",
)
MAL_PICTURE = re.compile(
    rf"https://cdn\.myanimelist\.net/images/characters/(?:[A-Za-z0-9_-]+/)*{FILE}",
)
SLUG = re.compile(r"[a-z0-9-]+")
LATIN = re.compile(r"[A-Za-z\u00c0-\u024f]")
VOICE = re.compile(r"\s*\(voice\)", re.IGNORECASE)
WORD = re.compile(r"[a-z0-9]+")
# The others wrote it, or directed it.
PLAYED = ("Actor", "Guest Star")
FAILURES = (
    tvdb_data.UnavailableError,
    services.ProviderAPIError,
    requests.RequestException,
)
NOBODY = {"cast": [], "cast_source": None}


def _name(text):
    """Return a name without what is not read here.

    "カンナ / Kanna" is one name in two alphabets, "Chihiro / Sen" is two names.
    """
    if not isinstance(text, str):
        return ""
    parts = [part.strip() for part in VOICE.sub("", text).split(" / ")]
    return " / ".join([part for part in parts if LATIN.search(part)] or parts)


def _character(name, voice, image, pattern):
    return {
        "name": _name(voice),
        "character": _name(name),
        "image": image if matches(pattern, image) else None,
    }


def _order(row):
    place = row.get("sort")
    return not row.get("isFeatured"), place if isinstance(place, int) else MOST_ASKED


def _from_tvdb(media_id):
    """Return the cast in TVDB and its page there, empty when it has none."""
    page = tvdb_data.page(anime_mappings.fetch_mapping_data(), media_id)
    if not page:
        return NOBODY
    kind, tvdb_id = page
    title = tvdb_data.get(f"{kind}/{tvdb_id}/extended").get("data") or {}
    found = [
        _character(
            row.get("name"),
            row.get("personName"),
            row.get("image"),
            TVDB_PICTURE,
        )
        for row in sorted(rows(title.get("characters")), key=_order)
        if row.get("name") and row.get("peopleType") in PLAYED
    ]
    slug = title.get("slug")
    # Its terms ask for a direct link.
    address = f"{kind}/{slug}" if matches(SLUG, slug) else ""
    return {
        "cast": found,
        "cast_source": {"name": "TheTVDB", "url": f"https://thetvdb.com/{address}"},
    }


def _from_mal(media_id):
    """Return the characters in MyAnimeList. The address is not in its reference."""
    answer = services.api_request(
        Sources.MAL.value,
        "GET",
        f"{mal.base_url}/anime/{int(media_id)}/characters",
        params={"fields": "first_name,last_name,main_picture", "limit": MOST_ASKED},
        headers={"X-MAL-CLIENT-ID": settings.MAL_API},
    )
    found = []
    for row in sorted(
        rows(answer.get("data")),
        key=lambda row: row.get("role") != "Main",
    ):
        node = row.get("node") or {}
        names = (node.get("first_name"), node.get("last_name"))
        found.append(
            _character(
                " ".join(name for name in names if name),
                "",
                (node.get("main_picture") or {}).get("medium"),
                MAL_PICTURE,
            ),
        )
    return NOBODY | {"cast": [one for one in found if one["character"]]}


def _good(found):
    """Whether at least half of the characters have a picture."""
    cast = found["cast"]
    return bool(cast) and 2 * sum(bool(one["image"]) for one in cast) >= len(cast)


def _keep(key, ask, media_id):
    found = ask(media_id)
    cache.set(key, found)
    return found


def _asked(provider, ask, media_id):
    """Return what one provider says of the cast, or None when it cannot."""
    key = f"shelfaware_cast_{provider}_{media_id}"
    try:
        found = cache.get(key)
        if found is None:
            found = patience.ask(provider, _keep, key, ask, media_id)
    except FAILURES:
        logger.warning("Cast of anime %s not available", media_id, exc_info=True)
        return None
    except (AttributeError, KeyError, TypeError, ValueError):
        # The page does without the cast of an answer in another shape.
        logger.exception("Cast of anime %s unreadable", media_id)
        return None
    return found


def _providers():
    return (("tvdb", _from_tvdb), (Sources.MAL.value, _from_mal))


def _words(text):
    """Return the words of a name, so that their order and accents do not count."""
    plain = unicodedata.normalize("NFKD", VOICE.sub("", text or ""))
    plain = "".join(one for one in plain if not unicodedata.combining(one))
    return frozenset(WORD.findall(plain.lower()))


def pictures(media_id):
    """Return a function giving the picture of a character of an anime.

    It takes the names of the character and of who voices it, as another source
    tells them, and returns None when no picture is surely theirs.
    """
    characters, voices = {}, {}
    for provider, ask in _providers():
        found = _asked(provider, ask, media_id)
        for one in found["cast"] if found else []:
            if not one["image"]:
                continue
            characters.setdefault(_words(one["character"]), one["image"])
            if one["name"]:
                voices.setdefault(_words(one["name"]), set()).add(one["image"])

    def of_one(character, voice):
        for name in (character or "").split(" / "):
            if (words := _words(name)) and words in characters:
                return characters[words]
        # Who voices one character only here can only be voicing that one.
        theirs = voices.get(_words(voice), set())
        return next(iter(theirs)) if len(theirs) == 1 else None

    return of_one


def of(media_id):
    """Return the cast of an anime and who to credit for it.

    What each provider says is kept for a day, "none" included. A failure is not, so
    a later visit asks that one again.
    """
    best = NOBODY
    for provider, ask in _providers():
        found = _asked(provider, ask, media_id)
        if found is None:
            continue
        if _good(found):
            best = found
            break
        # A cast with few pictures is still better than none.
        best = best if best["cast"] else found
    if not best["cast"]:
        best = NOBODY
    return best | {"cast": best["cast"][:MAX_CHARACTERS]}
