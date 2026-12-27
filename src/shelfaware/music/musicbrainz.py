"""The public catalogue of music, MusicBrainz, read into plain dictionaries.

MusicBrainz asks for one request per second and a User-Agent that says who is
asking. It answers 503 when busy, and its searches can be refused several times
in a row, so a question is asked again and again on a thread of its own. The page
waits a few seconds; the thread goes on, and the next try joins it or finds the
answer in the cache. Nothing here touches the database, because of that thread.
"""

import hashlib
import json
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import requests
from django.conf import settings
from django.core.cache import cache
from pyrate_limiter import RedisBucket
from requests_ratelimiter import LimiterAdapter

from app.providers import services
from shelfaware import patience
from shelfaware.text import fold

PROVIDER = "musicbrainz"
HOST = "https://musicbrainz.org"
API = f"{HOST}/ws/2"
COVERS = "https://coverartarchive.org/release-group"
# The address of the public repository, never a person's.
USER_AGENT = f"Shelfaware/{settings.VERSION} (https://github.com/Mirow98/shelfaware)"
VARIOUS_ARTISTS = "89ad4ac3-39f7-470e-963a-56509c546377"
BUSY = 503
# About twenty seconds of trying.
ATTEMPTS = 12
WAIT = 1
CACHE_SECONDS = 60 * 60 * 24
SEARCH_LIMIT = 20
# Shorter words have too many neighbours to be matched loosely.
LOOSE_FROM = 4
# Cover versions rank like the original, so many are read to find it.
TRACKS_READ = 100
BROWSE_LIMIT = 100
ARTIST_PAGES = 3
# Formats that carry video: their tracks are not songs of the album.
VIDEO_FORMATS = ("DVD", "Blu-ray", "VHS", "LaserDisc", "HD-DVD", "VCD", "UMD")
# Which edition gives the track list when several came out on the same day.
FORMAT_ORDER = ("Digital Media", "CD")
# Release groups that are talk, not music.
TALK = ("Audiobook", "Audio drama", "Interview", "Spokenword")

# Instance-wide, in Redis, as the other processes must count too.
services.session.mount(
    HOST,
    LimiterAdapter(
        per_second=1,
        bucket_class=RedisBucket,
        bucket_kwargs={
            "redis": services.redis_db,
            "bucket_key": f"{services.bucket_key}_musicbrainz",
        },
        max_retries=3,
    ),
)

# Its own threads: waiting here for the limiter must not hold back the others.
_pool = ThreadPoolExecutor(max_workers=6, thread_name_prefix="musicbrainz")
# The questions still being asked, so that trying again does not ask twice.
_asking = {}
_lock = threading.Lock()


class BusyError(requests.RequestException):
    """MusicBrainz kept saying it is busy."""


class MissingError(Exception):
    """The catalogue has nothing with that ID."""


def _get(path, params):
    """Ask once per second, again while busy."""
    for attempt in range(ATTEMPTS):
        try:
            return services.api_request(
                PROVIDER,
                "GET",
                f"{API}/{path}",
                params={**params, "fmt": "json"},
                headers={"User-Agent": USER_AGENT},
            )
        except requests.HTTPError as error:
            status = error.response.status_code
            if status == requests.codes.not_found:
                raise MissingError(path) from error
            if status != BUSY:
                raise
        if attempt + 1 < ATTEMPTS:
            time.sleep(WAIT)
    msg = "MusicBrainz is busy"
    raise BusyError(msg)


def _key(name, args):
    digest = hashlib.sha256(json.dumps(args).encode()).hexdigest()[:32]
    return f"shelfaware_mb_{name}_{digest}"


def _cached(function):
    """Keep what a question returned, and tell it apart from a new question."""

    def cached(*args):
        key = _key(function.__name__, args)
        answer = cache.get(key)
        if answer is None:
            answer = function(*args)
            cache.set(key, answer, CACHE_SECONDS)
        return answer

    cached.key = lambda *args: _key(function.__name__, args)
    return cached


def ask(question, *args):
    """Return the answer for a page, which waits only a few seconds for it."""
    key = question.key(*args)
    answer = cache.get(key)
    if answer is not None:
        return answer
    with _lock:
        future = _asking.get(key)
        started = future is None
        if started:
            future = _asking[key] = _pool.submit(question, *args)
    if started:
        future.add_done_callback(lambda _: _asking.pop(key, None))
    try:
        return future.result(timeout=patience.SECONDS)
    except TimeoutError as error:
        msg = f"{PROVIDER} did not answer in {patience.SECONDS} seconds"
        raise patience.NoAnswerError(msg) from error


# --- Reading what comes back ---------------------------------------------------


def cover_url(album_id):
    """Return where the cover of an album is, if the archive has one."""
    return f"{COVERS}/{album_id}/front-500"


def _credits(data):
    return [
        {
            "artist": one["artist"]["id"],
            "artist_name": one["artist"]["name"],
            "artist_kind": one["artist"].get("type") or "",
            "name": one.get("name") or one["artist"]["name"],
            "joined": one.get("joinphrase") or "",
        }
        for one in data.get("artist-credit", [])
    ]


def _kind(group):
    secondary = group.get("secondary-types") or []
    for name in ("Soundtrack", "Live", "Compilation"):
        if name in secondary:
            return name.lower()
    primary = (group.get("primary-type") or "").lower()
    if secondary or primary not in ("album", "single", "ep"):
        return "other"
    return primary


def _album(group, credited=None):
    return {
        "mbid": group["id"],
        "title": group["title"],
        "kind": _kind(group),
        "released": (group.get("first-release-date") or "")[:10],
        "credits": _credits(group if "artist-credit" in group else credited or {}),
        "image": cover_url(group["id"]),
    }


def _words(text):
    """Return the words of what was typed, without what the search would read."""
    return re.findall(r"\w+", text)[:8]


def _term(word, *, loose):
    """Quote a word, or let it differ by a letter. Lower case is never an operator."""
    if loose and len(word) >= LOOSE_FROM:
        return f"{word.lower()}~1"
    return f'"{word}"'


def _every_word(text, fields, *, loose):
    """Ask for each word in one of these fields."""
    return " AND ".join(
        "("
        + " OR ".join(f"{field}:{_term(word, loose=loose)}" for field in fields)
        + ")"
        for word in _words(text)
    )


def _search(entity, text, fields, limit, *, also=""):
    """Search for the words as typed, then, finding nothing, for ones close to them."""
    found = []
    for loose in (False, True):
        query = _every_word(text, fields, loose=loose) + also
        found = _get(entity, {"query": query, "limit": limit})[f"{entity}s"]
        if found or all(len(word) < LOOSE_FROM for word in _words(text)):
            break
    return found


@_cached
def search_albums(query):
    """Return albums whose title or artist has every word, most released first."""
    if not _words(query):
        return []
    fields = ("releasegroup", "artist")
    found = _search("release-group", query, fields, SEARCH_LIMIT * 2)
    found.sort(key=lambda one: -one.get("count", 0))
    return [_album(one) for one in found[:SEARCH_LIMIT]]


@_cached
def search_artists(query):
    """Return artists by name, as the catalogue ranks them."""
    if not _words(query):
        return []
    fields = ("artist", "alias", "sortname")
    found = _search("artist", query, fields, SEARCH_LIMIT // 2)
    return [
        {
            "mbid": one["id"],
            "name": one["name"],
            "kind": one.get("type") or "",
            "about": one.get("disambiguation") or "",
            "country": one.get("country") or "",
        }
        for one in found
    ]


def _home_of(releases):
    """Choose the album a recording is best shown with: the first plain one."""

    def order(release):
        group = release.get("release-group", {})
        plain = not group.get("secondary-types")
        primary = group.get("primary-type")
        return (
            release.get("status") != "Official",
            not (plain and primary == "Album"),
            not (plain and primary in ("EP", "Single")),
            release.get("date") or "9999",
        )

    usable = [one for one in releases if one.get("release-group")]
    return min(usable, key=order) if usable else None


def _track_found(data):
    release = _home_of(data.get("releases", []))
    # When the song first came out, not when the release at hand did.
    first = (data.get("first-release-date") or "")[:10]
    album = None
    if release:
        group = release["release-group"]
        album = _album(group, release if "artist-credit" in release else data)
        dates = [album["released"], first, (release.get("date") or "")[:10]]
        album["released"] = album["released"] or min(filter(None, dates), default="")
    return {
        "mbid": data["id"],
        "title": data["title"],
        "length": data.get("length"),
        "credits": _credits(data),
        "album": album,
    }


@_cached
def search_tracks(query):
    """Return songs by title, artist or album, the most released recording of each."""
    if not _words(query):
        return []
    found = _search(
        "recording",
        query,
        ("recording", "artist", "release"),
        TRACKS_READ,
        also=" AND status:official AND video:false",
    )
    found.sort(key=lambda one: -len(one.get("releases", [])))
    songs = {}
    for one in found:
        credited = _credits(one)
        key = (fold(one["title"]), credited[0]["artist"] if credited else "")
        songs.setdefault(key, one)
    results = [_track_found(one) for one in list(songs.values())[:SEARCH_LIMIT]]
    # What a search returns has every release; looking one up returns only some,
    # so this answer is what opening the track uses.
    for one in results:
        cache.set(_key("track", (one["mbid"],)), one, CACHE_SECONDS)
    return results


@_cached
def track(mbid):
    """Return one recording and the album it is best shown with."""
    data = _get(
        f"recording/{mbid}",
        {"inc": "artist-credits+releases+release-groups"},
    )
    return _track_found(data)


def _media(release):
    """Return the discs of a release that carry songs."""
    return [
        disc
        for disc in release.get("media", [])
        if not (disc.get("format") or "").startswith(VIDEO_FORMATS)
    ]


def _count(release):
    return sum(disc.get("track-count", 0) for disc in _media(release))


def _order(release):
    """Sort key among editions: the earliest, then the usual formats."""
    formats = [disc.get("format") for disc in _media(release)]
    rank = next(
        (at for at, name in enumerate(FORMAT_ORDER) if name in formats),
        len(FORMAT_ORDER),
    )
    return (release.get("date") or "9999", rank, release["id"])


def _about(release):
    return release.get("disambiguation") or ""


def _editions(releases):
    """Return one edition of each length, the standard one first.

    Releases of the same length are pressings of the same list, for the most part.
    The standard one is the earliest with the number of tracks most releases have.
    """
    releases = [one for one in releases if _count(one)]
    counts = [_count(one) for one in releases]
    usual = max(set(counts), key=lambda n: (counts.count(n), -n), default=0)
    distinct = {}
    # A release with nothing to tell it apart stands for its length.
    for one in sorted(releases, key=lambda one: (bool(_about(one)), _order(one))):
        distinct.setdefault(_count(one), one)
    ordered = sorted(
        distinct.values(),
        key=lambda one: (_count(one) != usual, _order(one)),
    )
    return [
        {
            "id": one["id"],
            "title": one["title"],
            "date": (one.get("date") or "")[:10],
            "about": _about(one),
            "tracks": _count(one),
        }
        for one in ordered
    ]


def _releases(mbid, *, official):
    params = {
        "release-group": mbid,
        "inc": "media+artist-credits+release-groups",
        "limit": BROWSE_LIMIT,
    }
    if official:
        params["status"] = "official"
    return _get("release", params).get("releases", [])


@_cached
def edition_tracks(release_id):
    """Return the songs of one edition, by disc and number."""
    data = _get(f"release/{release_id}", {"inc": "recordings+artist-credits"})
    tracks = []
    for disc in _media(data):
        for one in disc.get("tracks", []):
            recording = one["recording"]
            if recording.get("video"):
                continue
            tracks.append(
                {
                    "mbid": recording["id"],
                    "title": one.get("title") or recording["title"],
                    "length": one.get("length") or recording.get("length"),
                    "disc": disc.get("position", 1),
                    "number": one["position"],
                    "credits": _credits(one if "artist-credit" in one else recording),
                },
            )
    return tracks


@_cached
def album(mbid):
    """Return an album with its editions and the tracks of the standard one.

    The ID that comes back differs from the one asked when the catalogue joined
    two entries.
    """
    releases = _releases(mbid, official=True) or _releases(mbid, official=False)
    if releases:
        group = releases[0]["release-group"]
        credited = releases[0]
    else:
        # A joined or unreleased entry: ask for the group itself.
        group = _get(f"release-group/{mbid}", {"inc": "artist-credits"})
        credited = None
        if group["id"] != mbid:
            releases = _releases(group["id"], official=False)
    found = _album(group, credited)
    editions = _editions(releases)
    edition = editions[0]["id"] if editions else ""
    covered = any(one.get("cover-art-archive", {}).get("front") for one in releases)
    return found | {
        "image": found["image"] if covered else "",
        "editions": editions,
        "edition": edition,
        "tracks": edition_tracks(edition) if edition else [],
    }


@_cached
def artist(mbid):
    """Return an artist and their albums."""
    data = _get(f"artist/{mbid}", {})
    groups = []
    for page in range(ARTIST_PAGES):
        answer = _get(
            "release-group",
            {
                "artist": data["id"],
                # Leaves out what only circulates as bootleg or promotion.
                "release-group-status": "website-default",
                "inc": "artist-credits",
                "limit": BROWSE_LIMIT,
                "offset": page * BROWSE_LIMIT,
            },
        )
        groups += answer["release-groups"]
        if len(groups) >= answer.get("release-group-count", 0):
            break
    return {
        "mbid": data["id"],
        "name": data["name"],
        "kind": data.get("type") or "",
        "albums": [
            _album(one)
            for one in groups
            if one.get("primary-type") != "Broadcast"
            and not set(TALK) & set(one.get("secondary-types") or [])
        ],
    }
