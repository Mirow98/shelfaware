"""The endpoints of music, its search and the library of songs (spec 0024)."""

import threading
from unittest import mock

from shelfaware.models import AlbumEntry, MusicAlbum, Tag, TrackEntry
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

    def add(self, album, status="Completed", **body):
        """Put an album in the library."""
        return self.send("post", f"albums/{album}/", {"status": status, **body})

    def songs(self, **query):
        """Return the titles of the songs of the library."""
        return [one["title"] for one in self.get("songs/", **query).json()["results"]]


class AlbumTests(ApiTestCase):
    """The page of an album."""

    def test_added_scored_noted_finished_undone_and_removed(self):
        """The whole life of an album in a library."""
        added = self.add(self.cabo, "In progress")

        self.assertEqual(added.status_code, 201)
        self.assertEqual(added.json()["album"]["entry"]["status"], "In progress")

        path = f"albums/{self.cabo}/"
        changed = self.send(
            "patch",
            path,
            {"score": 8.5, "note": "na estrada", "tags": ["Praia"]},
        ).json()["album"]["entry"]
        self.assertEqual((changed["score"], changed["note"]), (8.5, "na estrada"))
        self.assertEqual(changed["tags"], ["Praia"])

        done = self.send(
            "patch",
            path,
            {"status": "Completed", "date": "2026-03-01T12:00:00Z"},
        ).json()
        self.assertEqual(len(done["album"]["entry"]["hearings"]), 1)

        undone = self.send("post", "undo/", {"token": done["undo"]})
        self.assertEqual(undone.status_code, 204)
        entry = self.get(path).json()["entry"]
        self.assertEqual((entry["status"], entry["hearings"]), ("In progress", []))

        self.assertEqual(self.send("delete", path).status_code, 204)
        self.assertIsNone(self.get(path).json()["entry"])
        self.assertFalse(Tag.objects.exists())

    def test_an_undo_that_is_too_late(self):
        """After another change it is refused."""
        token = self.add(self.cabo, "Planning").json()["undo"]
        self.send("patch", f"albums/{self.cabo}/", {"score": 3})

        refused = self.send("post", "undo/", {"token": token})

        self.assertEqual(refused.status_code, 409)
        self.assertEqual(refused.json()["detail"], "changed")

    def test_heard_again_and_deleted(self):
        """Another date, and one less."""
        self.add(self.cabo)
        again = self.send("post", f"albums/{self.cabo}/hearings/", {"date": None})

        self.assertEqual(again.status_code, 201)
        hearings = again.json()["album"]["entry"]["hearings"]
        self.assertEqual([one["heard_at"] is None for one in hearings], [False, True])

        self.send("delete", f"hearings/{hearings[1]['id']}/")

        entry = self.get(f"albums/{self.cabo}/").json()["entry"]
        self.assertEqual(len(entry["hearings"]), 1)

    def test_a_stored_page_asks_nobody(self):
        """Opening it again, and its tracks, makes no request."""
        self.get(f"albums/{self.cabo}/")
        asked = len(self.mb.asked)

        self.assertEqual(self.get(f"albums/{self.cabo}/").status_code, 200)
        self.assertEqual(self.get(f"tracks/{track_id(101)}/").status_code, 200)

        self.assertEqual(len(self.mb.asked), asked)

    def test_the_average_of_the_tracks(self):
        """It stands beside the score of the album."""
        self.add(self.cabo, score=10)
        self.send("patch", f"tracks/{track_id(101)}/", {"score": 7})
        self.send("patch", f"tracks/{track_id(102)}/", {"score": 8})

        page = self.get(f"albums/{self.cabo}/").json()

        self.assertEqual(page["track_average"], {"score": 7.5, "count": 2})
        self.assertEqual(page["entry"]["score"], 10)
        self.assertEqual([one["score"] for one in page["tracks"]], [7, 8])

    def test_another_edition(self):
        """The one chosen gives the tracks, and a scored song stays."""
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
        self.add(self.cabo)
        self.send("patch", f"tracks/{track_id(102)}/", {"score": 9})

        page = self.send(
            "patch",
            f"albums/{self.cabo}/",
            {"edition": deluxe},
        ).json()["album"]

        self.assertEqual(
            [one["title"] for one in page["tracks"]],
            ["Luz de Serviço", "Faixa Extra", "Outra Extra"],
        )
        self.assertEqual(
            sorted(self.songs()),
            ["Faixa Extra", "Luz de Serviço", "Maré Alta", "Outra Extra"],
        )

    def test_an_edition_the_album_does_not_have(self):
        """Is refused."""
        self.add(self.cabo)

        answer = self.send("patch", f"albums/{self.cabo}/", {"edition": "x"})

        self.assertEqual(answer.status_code, 400)

    def test_of_another_user(self):
        """What one records the other does not see or change."""
        self.add(self.cabo, score=9)
        self.client.force_login(self.other)

        self.assertIsNone(self.get(f"albums/{self.cabo}/").json()["entry"])
        self.assertEqual(self.songs(), [])
        changed = self.send("patch", f"albums/{self.cabo}/", {"score": 1})
        self.assertEqual(changed.status_code, 409)
        self.assertEqual(AlbumEntry.objects.get().score, 9)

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


class SearchTests(ApiTestCase):
    """Searching the catalogue."""

    def test_each_kind_marks_what_is_already_there(self):
        """Albums, artists and tracks, each on its own."""
        self.add(self.cabo, "Planning")

        albums = self.get("search/", kind="albums", q="cabo porto").json()["albums"]
        artists = self.get("search/", kind="artists", q="sinaleiros").json()["artists"]
        tracks = self.get("search/", kind="tracks", q="maré água").json()["tracks"]

        self.assertEqual(
            {one["title"]: one["status"] for one in albums},
            {"Cabo Branco": "Planning", "Porto Sem Farol": None},
        )
        self.assertEqual([one["in_library"] for one in artists], [True])
        self.assertEqual(
            {one["title"]: one["in_library"] for one in tracks},
            {"Maré Alta": True, "Água Viva": False},
        )

    def test_a_track_alone(self):
        """Kept from the search, it is in the library and its album is not."""
        self.get("search/", kind="tracks", q="viva")
        kept = self.send("patch", f"tracks/{track_id(201)}/", {"kept": True})

        self.assertEqual(kept.status_code, 200)
        self.assertTrue(kept.json()["track"]["in_library"])
        self.assertFalse(AlbumEntry.objects.exists())
        self.assertEqual(self.songs(), ["Água Viva"])

        self.send("post", "undo/", {"token": kept.json()["undo"]})
        self.assertFalse(TrackEntry.objects.exists())


class LibraryTests(ApiTestCase):
    """The songs of the library."""

    def setUp(self):
        """Two albums, the second added last."""
        super().setUp()
        self.add(self.cabo, "Completed")
        self.add(self.porto, "Planning")

    def test_every_song_of_an_album_added(self):
        """The last album first, in the order of its tracks."""
        page = self.get("songs/").json()

        self.assertEqual(
            [one["title"] for one in page["results"]],
            ["Água Viva", "Sete Lances", "Luz de Serviço", "Maré Alta"],
        )
        self.assertEqual((page["total"], page["library_total"]), (4, 4))
        self.assertEqual(page["statuses"], ["Completed", "Planning"])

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
        self.add(album_id(3))

        results = self.get("songs/", q="luz").json()["results"]

        self.assertEqual(
            [(one["title"], one["matched"]) for one in results],
            [("Luz de Serviço", ["title"]), ("Zumbido", ["album"])],
        )

    def test_filters_and_pages(self):
        """Hearted, scored, by the status of the album, a few at a time."""
        self.send("patch", f"tracks/{track_id(101)}/", {"favorite": True})
        self.send("patch", f"tracks/{track_id(202)}/", {"score": 6})

        self.assertEqual(self.songs(favorite="true"), ["Luz de Serviço"])
        self.assertEqual(self.songs(scored="true"), ["Sete Lances"])
        self.assertEqual(self.songs(status="Planning"), ["Água Viva", "Sete Lances"])
        page = self.get("songs/", limit=3).json()
        self.assertEqual(page["next_offset"], 3)
        self.assertEqual(self.songs(offset=3), ["Maré Alta"])

    def test_among_all_media_only_the_hearted_and_scored(self):
        """Albums would bury the rest."""
        self.send("patch", f"tracks/{track_id(101)}/", {"favorite": True})
        self.send("patch", f"tracks/{track_id(202)}/", {"score": 6})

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
        self.add(self.porto, score=7)

        page = self.get(f"artists/{self.artist}/").json()

        self.assertEqual(
            [(one["title"], one["status"], one["score"]) for one in page["albums"]],
            [("Cabo Branco", None, None), ("Porto Sem Farol", "Completed", 7)],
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
