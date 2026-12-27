"""Lyrics, from LRCLIB, read into a state, a text and the times of its lines.

Nothing here touches the database: it is asked through `patience`, on a thread.
"""

import requests
from pyrate_limiter import RedisBucket
from requests_ratelimiter import LimiterAdapter

from app.providers import services
from shelfaware.music import lrc
from shelfaware.music.musicbrainz import USER_AGENT
from shelfaware.music.shelf import words

PROVIDER = "lrclib"
HOST = "https://lrclib.net"
API = f"{HOST}/api"
# A version this many seconds longer or shorter is taken to have the same words.
SAME_LENGTH = 5
# For the times of the lines to be the same it has to be closer.
SAME_TIMES = 2
# The longest song it takes a duration of.
LONGEST = 3600
MAX_TEXT = 20_000
# With a time on every line.
MAX_TIMED = 2 * MAX_TEXT

# Instance-wide, well under what it allows an app that says who it is.
services.session.mount(
    HOST,
    LimiterAdapter(
        per_second=1,
        bucket_class=RedisBucket,
        bucket_kwargs={
            "redis": services.redis_db,
            "bucket_key": f"{services.bucket_key}_{PROVIDER}",
        },
        max_retries=1,
    ),
)


def _get(path, params):
    """Return what it answers, None when it has nothing."""
    try:
        return services.api_request(
            PROVIDER,
            "GET",
            f"{API}/{path}",
            params=params,
            headers={"User-Agent": USER_AGENT},
        )
    except requests.HTTPError as error:
        if error.response.status_code == requests.codes.not_found:
            return None
        raise


def _plain(text):
    """Write apostrophes the way people type them."""
    return text.replace("\u2019", "'")


def _written(answer, name):
    """Return a text of the answer, clean."""
    return (answer.get(name) or "").replace("\r\n", "\n").strip()


def _closest(found, title, seconds, *, timed=False):
    """Choose, among what a search found, the same song of about the same length."""

    def apart(one):
        length = one.get("duration")
        return abs(length - seconds) if seconds and length else 0

    furthest = SAME_TIMES if timed else SAME_LENGTH

    same = [
        one
        for one in found
        if words(_plain(str(one.get("trackName")))) == words(_plain(title))
        and apart(one) <= furthest
        and (one.get("syncedLyrics") or not timed)
    ]
    # One with words says more than one marked as instrumental.
    return min(
        same,
        key=lambda one: (not one.get("plainLyrics"), apart(one)),
        default=None,
    )


def _searched(title, first_artist):
    asked = {"track_name": _plain(title), "artist_name": _plain(first_artist)}
    return _get("search", asked) or []


def find(title, artists, first_artist, album, seconds):
    """Return (state, text, the text with times): "found", "instrumental" or "none".

    It is asked for the exact song first. A name written another way, of the album
    or of two artists, hides it from that question, so a search follows. It also
    follows words without times: another entry of the song may have them.
    """
    asked = {"track_name": _plain(title), "artist_name": _plain(artists)}
    if album:
        asked["album_name"] = _plain(album)
    if seconds and seconds <= LONGEST:
        asked["duration"] = seconds
    answer = _get("get", asked)
    if not answer:
        found = _searched(title, first_artist)
        answer = _closest(found, title, seconds, timed=True)
        answer = answer or _closest(found, title, seconds)
    elif seconds and not answer.get("instrumental") and not answer.get("syncedLyrics"):
        found = _searched(title, first_artist)
        answer = _closest(found, title, seconds, timed=True) or answer
    if not answer:
        return "none", "", ""
    if answer.get("instrumental"):
        return "instrumental", "", ""
    timed = _written(answer, "syncedLyrics")
    if len(timed) > MAX_TIMED or not lrc.lines(timed):
        timed = ""
    text = (_written(answer, "plainLyrics") or lrc.plain(timed))[:MAX_TEXT]
    return ("found", text, timed) if text else ("none", "", "")
