"""The endpoints of music, its search and the library of songs (spec 0024)."""

import threading
from unittest import mock

from shelfaware.models import AlbumEntry, MusicAlbum, TrackEntry
from shelfaware.music import catalogue, musicbrainz

from .music_base import MUSIC, REQUEST, MusicTestCase, album_id, track_id

LIBRARY = "/api/shelfaware/v1/library/"


class ApiTestCase(MusicTestCase):
    """Requests as the front makes them."""

    def get(self, path, **query):
        """Ask one of the endpoints of music."""
        return self.client.get(f"{MUSIC}{path}", query)

    def send(self, method, path, body=None):
        """Change something."""
        return getattr(self.client, method)(
            f"{MUSIC}{path}",
            body or {},
            content_type="application/json",
        )

    def hear(self, album, **body):
        """Record every song of an album as heard."""
        return self.send("post", f"albums/{album}/hearings/", body)

    def want(self, album):
        """Put every song of an album in the library, to hear."""
        return self.send("post", f"albums/{album}/wanted/")

    def change(self, number, **body):
        """Say something of a song."""
        return self.send("patch", f"tracks/{track_id(number)}/", body)

    def songs(self, **query):
        """Return the titles of the songs of the library."""
        return [one["title"] for one in self.get("songs/", **query).json()["results"]]


class AlbumTests(ApiTestCase):
    """The page of an album."""

    def test_its_songs_heard_one_by_one_and_all_at_once(self):
        """The page counts them, and one undo takes the whole album back."""
        page = self.get(f"albums/{self.cabo}/").json()
        self.assertEqual((page["heard"], page["total"], page["score"]), (0, 2, None))
        self.send("post", f"tracks/{track_id(101)}/hearings/")

        page = self.get(f"albums/{self.cabo}/").json()
        self.assertEqual(page["heard"], 1)
        self.assertEqual(
            [(one["status"], one["times"]) for one in page["tracks"]],
            [("Completed", 1), (None, 0)],
        )

        done = self.hear(self.cabo, date="2026-03-01T12:00:00Z").json()
        self.assertEqual(done["album"]["heard"], 2)
        self.assertEqual([one["times"] for one in done["album"]["tracks"]], [2, 1])

        undone = self.send("post", "undo/", {"token": done["undo"]})
        self.assertEqual(undone.status_code, 204)
        self.assertEqual(self.get(f"albums/{self.cabo}/").json()["heard"], 1)

    def test_only_the_missing_ones(self):
        """The ones heard get no other date; with none missing nothing happens."""
        self.send("post", f"tracks/{track_id(101)}/hearings/")

        done = self.hear(self.cabo, missing=True, date=None).json()

        self.assertEqual([one["times"] for one in done["album"]["tracks"]], [1, 1])
        self.assertIsNone(done["album"]["tracks"][1]["heard_at"])
        self.assertIsNone(self.hear(self.cabo, missing=True).json()["undo"])

    def test_wanted_and_hearted(self):
        """Its heart is its own; the songs come in to hear."""
        hearted = self.send("patch", f"albums/{self.cabo}/", {"favorite": True}).json()
        self.assertTrue(hearted["album"]["favorite"])
        self.assertEqual(self.songs(), [])

        wanted = self.want(self.cabo).json()

        self.assertEqual(
            [one["status"] for one in wanted["album"]["tracks"]],
            ["Planning", "Planning"],
        )
        self.assertEqual(wanted["album"]["heard"], 0)
        self.assertIsNone(self.want(self.cabo).json()["undo"])

    def test_a_stored_page_asks_nobody(self):
        """Opening it again, and its tracks, makes no request."""
        self.get(f"albums/{self.cabo}/")
        asked = len(self.mb.asked)

        self.assertEqual(self.get(f"albums/{self.cabo}/").status_code, 200)
        self.assertEqual(self.get(f"tracks/{track_id(101)}/").status_code, 200)

        self.assertEqual(len(self.mb.asked), asked)

    def test_its_score_is_the_mean_of_its_songs(self):
        """And cannot be typed."""
        self.change(101, score=7)
        self.change(102, score=8)
        self.send("patch", f"albums/{self.cabo}/", {"score": 10})

        page = self.get(f"albums/{self.cabo}/").json()

        self.assertEqual((page["score"], page["scored"]), (7.5, 2))
        self.assertEqual([one["score"] for one in page["tracks"]], [7, 8])

    def test_another_edition(self):
        """The one chosen gives the list; the library stays as it was."""
        deluxe = self.mb.edition(
            101,
            self.cabo,
            [
                (101, "Luz de Serviço", 222000),
                (103, "Faixa Extra", 90000),
                (104, "Outra Extra", 90000),
            ],
            about="deluxe",
        )
        self.want(self.cabo)
        self.change(102, score=9)

        page = self.send(
            "patch",
            f"albums/{self.cabo}/",
            {"edition": deluxe},
        ).json()["album"]

        self.assertEqual(
            [one["title"] for one in page["tracks"]],
            ["Luz de Serviço", "Faixa Extra", "Outra Extra"],
        )
        self.assertEqual((page["heard"], page["total"], page["score"]), (0, 3, None))
        self.assertEqual(sorted(self.songs()), ["Luz de Serviço", "Maré Alta"])

    def test_an_edition_the_album_does_not_have(self):
        """Is refused."""
        answer = self.send("patch", f"albums/{self.cabo}/", {"edition": "x"})

        self.assertEqual(answer.status_code, 400)

    def test_of_another_user(self):
        """What one records the other does not see or change."""
        self.send("patch", f"albums/{self.cabo}/", {"favorite": True})
        heard = self.send("post", f"tracks/{track_id(101)}/hearings/").json()
        self.client.force_login(self.other)

        page = self.get(f"albums/{self.cabo}/").json()
        self.assertEqual((page["favorite"], page["heard"]), (False, 0))
        self.assertEqual(self.songs(), [])
        path = f"hearings/{heard['hearing']}/"
        self.assertEqual(self.send("delete", path).status_code, 404)
        self.assertEqual(self.send("patch", path, {"date": None}).status_code, 404)
        removed = self.send("delete", f"tracks/{track_id(101)}/")
        self.assertEqual(removed.status_code, 409)
        self.assertEqual(TrackEntry.objects.get().hearings.count(), 1)

    def test_anonymous(self):
        """Without a login there is nothing."""
        self.client.logout()

        self.assertEqual(self.get("songs/").status_code, 403)

    def test_busy_and_unknown(self):
        """A busy catalogue is told apart from a wrong ID."""
        self.assertEqual(self.get(f"albums/{album_id(99)}/").status_code, 404)
        self.mb.busy = 100

        answer = self.get(f"albums/{self.porto}/")

        self.assertEqual(answer.status_code, 503)
        self.assertEqual(answer.json()["provider"], "MusicBrainz")
        self.assertFalse(MusicAlbum.objects.filter(mbid=self.porto).exists())


class SongTests(ApiTestCase):
    """The page of a song."""

    def test_heard_moved_heard_again_noted_and_removed(self):
        """The whole life of a song in a library, from a catalogue not opened yet."""
        path = f"tracks/{track_id(101)}/"
        self.get("search/", kind="tracks", q="luz")
        self.assertIsNone(self.get(path).json()["status"])

        heard = self.send("post", f"{path}hearings/").json()
        self.assertEqual(heard["track"]["status"], "Completed")
        self.assertEqual(heard["track"]["hearings"][0]["id"], heard["hearing"])

        moved = self.send(
            "patch",
            f"hearings/{heard['hearing']}/",
            {"date": "2026-03-01T12:00:00Z"},
        ).json()
        self.assertEqual(
            moved["track"]["hearings"][0]["heard_at"][:10],
            "2026-03-01",
        )

        again = self.send("post", f"{path}hearings/", {"date": None}).json()
        self.assertEqual(
            [one["heard_at"] is None for one in again["track"]["hearings"]],
            [False, True],
        )
        gone = self.send("delete", f"hearings/{again['hearing']}/").json()
        self.assertEqual(len(gone["track"]["hearings"]), 1)

        said = self.change(101, note="na estrada", tags=["Praia"]).json()["track"]
        self.assertEqual((said["note"], said["tags"]), ("na estrada", ["Praia"]))

        removed = self.send("delete", path).json()
        self.assertIsNone(removed["track"]["status"])
        self.assertEqual(self.songs(), [])
        self.send("post", "undo/", {"token": removed["undo"]})
        self.assertEqual(self.get(path).json()["note"], "na estrada")

    def test_an_undo_that_is_too_late(self):
        """After another change it is refused."""
        token = self.change(101, score=3).json()["undo"]
        self.change(101, score=4)

        refused = self.send("post", "undo/", {"token": token})

        self.assertEqual(refused.status_code, 409)
        self.assertEqual(refused.json()["detail"], "changed")

    def test_only_two_statuses(self):
        """The ones of films are refused."""
        self.assertEqual(self.change(101, status="Dropped").status_code, 400)
        self.assertEqual(self.change(101, status="Planning").status_code, 200)


class SearchTests(ApiTestCase):
    """Searching the catalogue."""

    def test_each_kind_marks_what_is_already_there(self):
        """Albums, artists and tracks, each on its own."""
        self.hear(self.cabo)

        albums = self.get("search/", kind="albums", q="cabo porto").json()["albums"]
        artists = self.get("search/", kind="artists", q="sinaleiros").json()["artists"]
        tracks = self.get("search/", kind="tracks", q="maré água").json()["tracks"]

        self.assertEqual(
            {one["title"]: (one["heard"], one["total"]) for one in albums},
            {"Cabo Branco": (2, 2), "Porto Sem Farol": (0, None)},
        )
        self.assertEqual([one["in_library"] for one in artists], [True])
        self.assertEqual(
            {one["title"]: one["in_library"] for one in tracks},
            {"Maré Alta": True, "Água Viva": False},
        )

    def test_a_track_alone(self):
        """Wanted from the search, it is in the library by itself."""
        self.get("search/", kind="tracks", q="viva")
        kept = self.change(201, status="Planning")

        self.assertEqual(kept.status_code, 200)
        self.assertEqual(kept.json()["track"]["status"], "Planning")
        self.assertFalse(AlbumEntry.objects.exists())
        self.assertEqual(self.songs(), ["Água Viva"])

        self.send("post", "undo/", {"token": kept.json()["undo"]})
        self.assertFalse(TrackEntry.objects.exists())


class LibraryTests(ApiTestCase):
    """The songs of the library."""

    def setUp(self):
        """Two albums, the second added last."""
        super().setUp()
        self.hear(self.cabo)
        self.want(self.porto)

    def test_every_song_of_an_album_added(self):
        """The last album first, in the order of its tracks."""
        page = self.get("songs/").json()

        self.assertEqual(
            [one["title"] for one in page["results"]],
            ["Água Viva", "Sete Lances", "Luz de Serviço", "Maré Alta"],
        )
        self.assertEqual((page["total"], page["library_total"]), (4, 4))
        self.assertEqual(
            [(one["status"], one["times"]) for one in page["results"]],
            [("Planning", 0)] * 2 + [("Completed", 1)] * 2,
        )

    def test_by_artist_album_and_title(self):
        """Without accents, with a typing mistake, each word anywhere."""
        self.assertEqual(len(self.songs(q="os sinaleiros")), 4)
        self.assertEqual(len(self.songs(q="sinaleros")), 4)
        self.assertEqual(self.songs(q="cabo branco"), ["Luz de Serviço", "Maré Alta"])
        self.assertEqual(self.songs(q="agua viva"), ["Água Viva"])
        self.assertEqual(self.songs(q="farol lances"), ["Sete Lances"])
        self.assertEqual(self.songs(q="xyzw"), [])

    def test_title_matches_come_first_and_say_what_matched(self):
        """Then whole albums."""
        self.mb.album(3, "Luz", self.artist, [(301, "Zumbido", 1000)])
        self.want(album_id(3))

        results = self.get("songs/", q="luz").json()["results"]

        self.assertEqual(
            [(one["title"], one["matched"]) for one in results],
            [("Luz de Serviço", ["title"]), ("Zumbido", ["album"])],
        )

    def test_a_field_matched_by_less_than_another_says_nothing(self):
        """The "de" of "Luz de Serviço" when the album has it and more."""
        self.mb.album(3, "Noite de Cais", self.artist, [(301, "Zumbido de Mar", 1000)])
        self.want(album_id(3))

        results = self.get("songs/", q="noite de cais").json()["results"]

        self.assertEqual(
            [(one["title"], one["matched"]) for one in results],
            [("Zumbido de Mar", ["album"])],
        )

    def test_filters_and_pages(self):
        """Hearted, scored, to hear or heard, a few at a time."""
        self.change(101, favorite=True)
        self.change(202, score=6)

        self.assertEqual(self.songs(favorite="true"), ["Luz de Serviço"])
        self.assertEqual(self.songs(scored="true"), ["Sete Lances"])
        self.assertEqual(self.songs(status="Planning"), ["Água Viva"])
        self.assertEqual(len(self.songs(status="Completed")), 3)
        page = self.get("songs/", limit=3).json()
        self.assertEqual(page["next_offset"], 3)
        self.assertEqual(self.songs(offset=3), ["Maré Alta"])

    def test_among_all_media_only_the_hearted_and_scored(self):
        """Whole albums would bury the rest."""
        self.change(101, favorite=True)
        self.change(202, score=6)

        page = self.client.get(LIBRARY, {"songs": "true", "sort": "title"}).json()

        self.assertEqual(
            [(one["at"], one["title"]) for one in page["songs"]],
            [(0, "Luz de Serviço"), (1, "Sete Lances")],
        )
        self.assertEqual((page["total"], page["library_total"]), (2, 2))
        self.assertEqual(page["results"], [])
        found = self.client.get(LIBRARY, {"songs": "true", "q": "sinaleiros"}).json()
        self.assertEqual(found["total"], 2)
        by_genre = self.client.get(LIBRARY, {"songs": "true", "genre": "Drama"}).json()
        self.assertEqual(by_genre["songs"], [])
        unasked = self.client.get(LIBRARY).json()
        self.assertEqual((unasked["songs"], unasked["total"]), ([], 0))

    def test_hidden(self):
        """With music switched off it leaves the other screens."""
        self.send("patch", f"tracks/{track_id(101)}/", {"favorite": True})
        me = "/api/shelfaware/v1/me/"
        self.assertTrue(self.client.get(me).json()["music"])

        self.send("put", "shown/", {"shown": False})

        self.assertFalse(self.client.get(me).json()["music"])
        page = self.client.get(LIBRARY, {"songs": "true"}).json()
        self.assertEqual(page["total"], 0)


class ArtistTests(ApiTestCase):
    """The page of an artist."""

    def test_albums_newest_first_with_what_was_said(self):
        """And a stored page asks nobody."""
        self.hear(self.porto)
        self.change(201, score=7)

        page = self.get(f"artists/{self.artist}/").json()

        self.assertEqual(
            [
                (one["title"], one["heard"], one["total"], one["score"])
                for one in page["albums"]
            ],
            [("Cabo Branco", 0, None, None), ("Porto Sem Farol", 2, 2, 7)],
        )
        asked = len(self.mb.asked)
        self.get(f"artists/{self.artist}/")
        self.assertEqual(len(self.mb.asked), asked)


class PatienceTests(ApiTestCase):
    """A page does not wait for long."""

    def test_the_answer_that_comes_late_is_used(self):
        """What the cache holds is used without asking or waiting."""
        musicbrainz.album(self.cabo)

        with mock.patch.object(musicbrainz._pool, "submit", side_effect=AssertionError):
            album = catalogue.album(self.cabo)

        self.assertEqual(album.title, "Cabo Branco")

    def test_a_slow_answer_is_asked_once(self):
        """Trying again joins what is still being asked."""
        release = threading.Event()
        calls = []

        def slow(*args, **kwargs):
            calls.append(args)
            release.wait(5)
            return self.mb(*args, **kwargs)

        with (
            mock.patch("shelfaware.patience.SECONDS", 0.05),
            mock.patch(REQUEST, slow),
        ):
            for _ in range(2):
                answer = self.get(f"albums/{self.cabo}/")
                self.assertEqual(answer.status_code, 503)
            self.assertEqual(len(calls), 1)
            release.set()
            with mock.patch("shelfaware.patience.SECONDS", 5):
                self.assertEqual(self.get(f"albums/{self.cabo}/").status_code, 200)
