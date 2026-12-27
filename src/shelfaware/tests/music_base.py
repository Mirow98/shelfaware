"""An invented MusicBrainz, answering in the shape of the real one."""

import re
from difflib import SequenceMatcher
from unittest import mock

import requests
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import Client, TestCase

from shelfaware.music import lrclib, musicbrainz

MUSIC = "/api/shelfaware/v1/music/"
REQUEST = "shelfaware.music.musicbrainz.services.api_request"
ONE_LETTER_OFF = 0.8


def mbid(kind, number):
    """Return an ID that says what it stands for."""
    return f"{kind:0>8}-0000-4000-8000-{number:012d}"


def artist_id(number):
    """Return the ID of an invented artist."""
    return mbid("a", number)


def album_id(number):
    """Return the ID of an invented album."""
    return mbid("b", number)


def track_id(number):
    """Return the ID of an invented recording."""
    return mbid("c", number)


def release_id(number):
    """Return the ID of an invented edition."""
    return mbid("d", number)


def http_error(status):
    """Return what a request with this answer raises."""
    response = requests.Response()
    response.status_code = status
    return requests.HTTPError(response=response)


class Catalogue:
    """What the invented MusicBrainz holds, and the questions it was asked."""

    def __init__(self):
        """Start empty."""
        self.artists = {}
        self.albums = {}
        self.releases = {}
        self.asked = []
        # IDs that now answer as another one.
        self.joined = {}
        # How many of the next requests are told it is busy.
        self.busy = 0
        # What LRCLIB has, as it answers, and what it was asked.
        self.lyrics = []
        self.lyrics_asked = []
        self.lyrics_down = False

    def artist(self, number, name, kind="Group"):
        """Add an artist."""
        self.artists[artist_id(number)] = {"name": name, "type": kind}
        return artist_id(number)

    def album(
        self,
        number,
        title,
        artist,
        songs,
        *,
        primary="Album",
        secondary=(),
        date="2019-03-01",
        cover=True,
    ):
        """Add an album with one edition of these songs, numbered from number*100."""
        self.albums[album_id(number)] = {
            "title": title,
            "artist": artist,
            "primary-type": primary,
            "secondary-types": list(secondary),
            "first-release-date": date,
        }
        self.edition(number * 100, album_id(number), songs, date=date, cover=cover)
        return album_id(number)

    def edition(
        self,
        number,
        album,
        songs,
        *,
        date="2019-03-01",
        about="",
        cover=True,
        form="CD",
        discs=None,
    ):
        """Add an edition; `songs` are (number of the recording, title, length)."""
        self.releases[release_id(number)] = {
            "album": album,
            "date": date,
            "disambiguation": about,
            "cover": cover,
            "discs": discs or [(form, songs)],
        }
        return release_id(number)

    def _credit(self, artist):
        data = self.artists[artist]
        return [
            {
                "name": data["name"],
                "joinphrase": "",
                "artist": {"id": artist, "name": data["name"], "type": data["type"]},
            },
        ]

    def _group(self, album):
        data = self.albums[album]
        return {
            "id": album,
            "title": data["title"],
            "primary-type": data["primary-type"],
            "secondary-types": data["secondary-types"],
            "first-release-date": data["first-release-date"],
            "artist-credit": self._credit(data["artist"]),
        }

    def _release(self, release, *, tracks):
        data = self.releases[release]
        group = self._group(data["album"])
        media = []
        for disc, (form, songs) in enumerate(data["discs"], start=1):
            one = {"position": disc, "format": form, "track-count": len(songs)}
            if tracks:
                one["tracks"] = [
                    {
                        "position": position,
                        "title": title,
                        "length": length,
                        "artist-credit": group["artist-credit"],
                        "recording": {
                            "id": track_id(number),
                            "title": title,
                            "video": False,
                        },
                    }
                    for position, (number, title, length) in enumerate(songs, start=1)
                ]
            media.append(one)
        return {
            "id": release,
            "title": group["title"],
            "status": "Official",
            "date": data["date"],
            "disambiguation": data["disambiguation"],
            "cover-art-archive": {"front": data["cover"]},
            "artist-credit": group["artist-credit"],
            "release-group": group,
            "media": media,
        }

    def _recording(self, number):
        found = []
        first = None
        for release, data in self.releases.items():
            for _, songs in data["discs"]:
                for song in songs:
                    if song[0] == number:
                        first = first or (song, data["album"])
                        found.append(self._release(release, tracks=False))
        if not first:
            raise http_error(404)
        (_, title, length), album = first
        return {
            "id": track_id(number),
            "title": title,
            "length": length,
            "score": 100,
            "artist-credit": self._group(album)["artist-credit"],
            "releases": found,
        }

    def words(self, title, artist, **fields):
        """Add lyrics of a song to LRCLIB."""
        self.lyrics.append(
            {
                "trackName": title,
                "artistName": artist,
                "albumName": "",
                "duration": 200,
                "instrumental": False,
                "plainLyrics": None,
                "syncedLyrics": None,
                **fields,
            },
        )

    def _lrclib(self, path, params):
        """Answer as LRCLIB: the exact song asked, or what a search finds."""
        self.lyrics_asked.append((path, params))
        if self.lyrics_down:
            raise http_error(500)
        same = [one for one in self.lyrics if one["trackName"] == params["track_name"]]
        if path == "search":
            return same
        for one in same:
            if (
                one["artistName"] == params["artist_name"]
                and one["albumName"] == params.get("album_name", "")
                and abs(one["duration"] - params.get("duration", 0)) <= 2
            ):
                return one
        raise http_error(404)

    def __call__(self, provider, method, url, params=None, headers=None, **kwargs):
        """Answer as `services.api_request` would."""
        if url.startswith(lrclib.API):
            assert headers["User-Agent"] == musicbrainz.USER_AGENT
            return self._lrclib(url.removeprefix(f"{lrclib.API}/"), params)
        path = url.removeprefix(f"{musicbrainz.API}/")
        self.asked.append(path)
        assert headers["User-Agent"] == musicbrainz.USER_AGENT
        if self.busy:
            self.busy -= 1
            raise http_error(503)
        kind, _, key = path.partition("/")
        key = self.joined.get(key, key)
        if kind == "release" and not key:
            album = self.joined.get(params["release-group"], params["release-group"])
            return {
                "releases": [
                    self._release(release, tracks=False)
                    for release, data in self.releases.items()
                    if data["album"] == album
                ],
            }
        if kind == "release" and key in self.releases:
            return self._release(key, tracks=True)
        if kind == "release-group" and key in self.albums:
            return self._group(key)
        if kind == "release-group" and "query" in params:
            return {
                "release-groups": [
                    self._group(album) | {"score": 100, "count": 1}
                    for album, data in self.albums.items()
                    if _matches(params["query"], data["title"])
                ],
            }
        if kind == "release-group" and "artist" in params:
            groups = [
                self._group(album)
                for album, data in self.albums.items()
                if data["artist"] == params["artist"]
            ]
            return {"release-groups": groups, "release-group-count": len(groups)}
        if kind == "artist" and key in self.artists:
            return {"id": key, **self.artists[key]}
        if kind == "artist" and "query" in params:
            return {
                "artists": [
                    {"id": artist, "score": 100, **data}
                    for artist, data in self.artists.items()
                    if _matches(params["query"], data["name"])
                ],
            }
        if kind == "recording" and key:
            return self._recording(int(key.rsplit("-", 1)[1]))
        if kind == "recording":
            numbers = sorted(
                {
                    song[0]
                    for data in self.releases.values()
                    for _, songs in data["discs"]
                    for song in songs
                    if _matches(params["query"], song[1])
                },
            )
            return {"recordings": [self._recording(number) for number in numbers]}
        raise http_error(404)


def _matches(query, title):
    """Tell whether a search built by the client names a word of this title."""
    words = [word.lower() for word in title.split()]
    loose = re.findall(r":(\w+)~1", query.lower())
    return any(f':"{word}"' in query.lower() for word in words) or any(
        SequenceMatcher(None, asked, word).ratio() > ONE_LETTER_OFF
        for asked in loose
        for word in words
    )


class MusicTestCase(TestCase):
    """Two users and a catalogue with one artist and two albums."""

    def setUp(self):
        """Log one of them in and answer for MusicBrainz."""
        cache.clear()
        self.user = get_user_model().objects.create_user(
            username="ana",
            password="x-1234567",
        )
        self.other = get_user_model().objects.create_user(
            username="bia",
            password="x-1234567",
        )
        self.client = Client()
        self.client.force_login(self.user)

        self.mb = Catalogue()
        self.artist = self.mb.artist(1, "Os Sinaleiros")
        self.cabo = self.mb.album(
            1,
            "Cabo Branco",
            self.artist,
            [(101, "Luz de Serviço", 222000), (102, "Maré Alta", 180000)],
        )
        self.porto = self.mb.album(
            2,
            "Porto Sem Farol",
            self.artist,
            [(201, "Água Viva", 200000), (202, "Sete Lances", 240000)],
            date="2016-09-10",
        )
        patcher = mock.patch(REQUEST, self.mb)
        patcher.start()
        self.addCleanup(patcher.stop)
        waits = mock.patch.object(musicbrainz, "WAIT", 0)
        waits.start()
        self.addCleanup(waits.stop)
