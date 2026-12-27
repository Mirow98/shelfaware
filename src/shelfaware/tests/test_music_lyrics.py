"""Lyrics and video of a track (spec 0024, part B)."""

from datetime import timedelta

from django.test import Client, SimpleTestCase
from django.utils import timezone

from shelfaware.models import MusicTrack, TrackExtra
from shelfaware.music import catalogue, lrc, video

from .music_base import MUSIC, track_id
from .test_music_api import ApiTestCase

ARTIST = "Os Sinaleiros"
SONG = "Luz de Serviço"
WORDS = "uma luz acesa\nno cais"
TIMED = "[00:01.00] uma luz acesa\n[00:05.20] no cais"
LINES = [{"at": 1000, "text": "uma luz acesa"}, {"at": 5200, "text": "no cais"}]


class TimesTests(SimpleTestCase):
    """Reading the time of each line."""

    def test_shapes_of_a_time(self):
        """One to three digits after the seconds, or none, and long songs."""
        text = "[00:01] a\n[00:02.5] b\n[00:03.25]c\n[01:04.125] d\n[100:00.00] e"

        self.assertEqual(
            [line["at"] for line in lrc.lines(text)],
            [1000, 2500, 3250, 64125, 6000000],
        )
        self.assertEqual(lrc.plain(text), "a\nb\nc\nd\ne")

    def test_a_chorus_written_once(self):
        """Is repeated at each of its times."""
        text = "[00:10.00][00:30.00] refrão\n[00:20.00] verso"

        self.assertEqual(lrc.plain(text), "refrão\nverso\nrefrão")

    def test_what_is_not_a_line_sung(self):
        """The file about itself, and the times inside a line, are left out."""
        about = "[ar:Os Sinaleiros]\n[length: 3:20]\n"
        text = f"{about}[00:01.00] <00:01.00> uma <00:01.50> luz"

        self.assertEqual(lrc.lines(text), [{"at": 1000, "text": "uma luz"}])

    def test_broken_or_missing_times(self):
        """A line without a time keeps its place; with no time at all, no lines."""
        text = "[00:01.00] a\n[0x:99] b\nsolta\n[00:03.00] c"

        self.assertEqual(
            [(line["at"], line["text"]) for line in lrc.lines(text)],
            [(1000, "a"), (None, "[0x:99] b"), (None, "solta"), (3000, "c")],
        )
        self.assertEqual(lrc.lines("[Refrão]\numa luz"), [])
        self.assertEqual(lrc.plain("[Refrão]\numa luz"), "[Refrão]\numa luz")


class LyricsTests(ApiTestCase):
    """What a track says."""

    def setUp(self):
        """Store the album, so that its tracks are there."""
        super().setUp()
        self.get(f"albums/{self.cabo}/")
        self.path = f"tracks/{track_id(101)}/lyrics/"

    def exact(self, **fields):
        """Put in LRCLIB the song as the catalogue knows it."""
        self.mb.words(
            SONG,
            ARTIST,
            albumName="Cabo Branco",
            duration=222,
            **fields,
        )

    def test_fetched_when_first_opened_and_kept(self):
        """The second reader asks nobody."""
        self.exact(plainLyrics=WORDS, syncedLyrics=TIMED)

        answer = self.get(self.path).json()

        self.assertEqual(
            answer,
            {
                "state": "found",
                "text": WORDS,
                "source": TIMED,
                "lines": LINES,
                "own": False,
            },
        )
        self.client.force_login(self.other)
        self.assertEqual(self.get(self.path).json()["text"], WORDS)
        self.assertEqual(len(self.mb.lyrics_asked), 1)

    def test_the_page_of_the_track_asks_nobody(self):
        """Only the lyrics ask LRCLIB."""
        self.get(f"tracks/{track_id(101)}/")

        self.assertEqual(self.mb.lyrics_asked, [])

    def test_a_search_finds_what_another_name_hides(self):
        """Of the same title and about the same length, the closest one."""
        self.mb.words(SONG, "Sinaleiros", duration=300, plainLyrics="outra versão")
        self.mb.words(SONG, "Sinaleiros", duration=225, plainLyrics="quase")
        self.mb.words(SONG, "Sinaleiros", duration=223, plainLyrics=WORDS)

        self.assertEqual(self.get(self.path).json()["text"], WORDS)
        self.assertEqual([path for path, _ in self.mb.lyrics_asked], ["get", "search"])

    def test_only_with_times(self):
        """The words are read from them."""
        self.exact(syncedLyrics=TIMED)

        answer = self.get(self.path).json()

        self.assertEqual((answer["text"], answer["lines"]), (WORDS, LINES))

    def test_the_times_come_from_another_entry_of_the_song(self):
        """If it is as long; the exact one stays when none has them."""
        self.exact(plainLyrics=WORDS)
        self.mb.words(SONG, "Outro", duration=226, syncedLyrics="[00:09.00] longe")
        self.assertEqual(self.get(self.path).json()["lines"], [])
        self.assertEqual([path for path, _ in self.mb.lyrics_asked], ["get", "search"])

        MusicTrack.objects.update(lyrics_state="")
        self.mb.words(SONG, "Outro", duration=223, syncedLyrics=TIMED)

        self.assertEqual(self.get(self.path).json()["lines"], LINES)

    def test_words_fetched_before_their_times_were_kept(self):
        """They are asked for once more, and are good if nobody answers."""
        MusicTrack.objects.filter(mbid=track_id(101)).update(
            lyrics=WORDS,
            lyrics_state="found",
        )
        self.mb.lyrics_down = True
        self.assertEqual(self.get(self.path).json()["text"], WORDS)

        self.mb.lyrics_down = False
        self.assertEqual(self.get(self.path).json()["text"], WORDS)
        asked = len(self.mb.lyrics_asked)
        self.get(self.path)
        self.assertEqual(len(self.mb.lyrics_asked), asked)

    def test_instrumental(self):
        """It says so."""
        self.exact(instrumental=True)

        self.assertEqual(self.get(self.path).json()["state"], "instrumental")

    def test_none_is_asked_again_only_after_a_month(self):
        """Somebody may have written them since."""
        self.assertEqual(self.get(self.path).json()["state"], "none")
        asked = len(self.mb.lyrics_asked)
        self.get(self.path)
        self.assertEqual(len(self.mb.lyrics_asked), asked)

        MusicTrack.objects.update(
            lyrics_checked_at=timezone.now() - timedelta(days=31),
        )
        self.exact(plainLyrics=WORDS)

        self.assertEqual(self.get(self.path).json()["text"], WORDS)

    def test_the_service_down_keeps_nothing(self):
        """It is asked again on a later visit."""
        self.mb.lyrics_down = True

        answer = self.get(self.path)

        self.assertEqual(answer.status_code, 503)
        self.assertEqual(answer.json()["provider"], "LRCLIB")
        self.assertEqual(MusicTrack.objects.get(mbid=track_id(101)).lyrics_state, "")

    def test_own_words_are_seen_by_their_writer_alone(self):
        """And the fetched ones can be brought back."""
        self.exact(plainLyrics=WORDS)

        self.assertEqual(
            self.send("put", self.path, {"text": "a minha"}).status_code,
            204,
        )

        mine = self.get(self.path).json()
        self.assertEqual((mine["text"], mine["lines"]), ("a minha", []))
        self.assertTrue(mine["own"])
        self.client.force_login(self.other)
        self.assertEqual(self.get(self.path).json()["text"], WORDS)
        self.client.force_login(self.user)

        self.send("delete", self.path)

        self.assertEqual(self.get(self.path).json()["text"], WORDS)
        self.assertFalse(TrackExtra.objects.exists())

    def test_own_words_with_times(self):
        """They follow the video too, and are edited with their marks."""
        self.send("put", self.path, {"text": TIMED})

        mine = self.get(self.path).json()

        self.assertEqual((mine["text"], mine["source"]), (WORDS, TIMED))
        self.assertEqual(mine["lines"], LINES)

    def test_blank_words_are_refused(self):
        """Taking them away is another request."""
        self.assertEqual(
            self.send("put", self.path, {"text": "  "}).status_code,
            400,
        )

    def test_only_for_who_logs_in(self):
        """Lyrics belong to their authors."""
        answer = Client().get(f"{MUSIC}{self.path}")

        self.assertIn(answer.status_code, (401, 403))


class VideoTests(ApiTestCase):
    """The video a user links."""

    def setUp(self):
        """Point at a track of a stored album that is not in the library."""
        super().setUp()
        self.get(f"albums/{self.cabo}/")
        self.path = f"tracks/{track_id(101)}/video/"

    def test_linked_changed_and_removed(self):
        """Only the ID is kept, for that user, and the song stays out."""
        linked = self.send(
            "put",
            self.path,
            {"url": "https://music.youtube.com/watch?v=abcDEF12345&si=x"},
        )

        self.assertEqual(linked.json(), {"video": "abcDEF12345"})
        self.assertEqual(TrackExtra.objects.get().youtube_id, "abcDEF12345")
        page = self.get(f"tracks/{track_id(101)}/").json()
        self.assertEqual((page["video"], page["status"]), ("abcDEF12345", None))
        self.assertEqual(self.songs(), [])

        self.client.force_login(self.other)
        self.assertIsNone(self.get(f"tracks/{track_id(101)}/").json()["video"])
        self.client.force_login(self.user)

        self.send("delete", self.path)

        self.assertFalse(TrackExtra.objects.exists())

    def test_how_late_the_lines_come(self):
        """Kept for the video linked, and refused without one."""
        moved = self.send("patch", self.path, {"shift": -1500})
        self.assertEqual(moved.status_code, 404)

        self.send("put", self.path, {"url": "https://youtu.be/abcDEF12345"})
        moved = self.send("patch", self.path, {"shift": -1500})

        self.assertEqual(moved.status_code, 204)
        page = self.get(f"tracks/{track_id(101)}/").json()
        self.assertEqual(page["lyrics_shift"], -1500)

    def test_the_addresses_taken(self):
        """The shapes YouTube gives a video."""
        for address in (
            "https://www.youtube.com/watch?v=abcDEF12345",
            "youtu.be/abcDEF12345?t=10",
            " http://m.youtube.com/watch?list=x&v=abcDEF12345 ",
            "https://youtube.com/shorts/abcDEF12345",
            "https://www.youtube.com/live/abcDEF12345?feature=share",
        ):
            with self.subTest(address):
                self.assertEqual(video.youtube_id(address), "abcDEF12345")

    def test_anything_else_is_refused_with_the_reason(self):
        """Nothing is stored."""
        for address, reason in (
            ("https://vimeo.com/123", "not_youtube"),
            ("https://youtube.com.example.org/watch?v=abcDEF12345", "not_youtube"),
            ("https://youtube.com@example.org/watch?v=abcDEF12345", "not_youtube"),
            ("javascript://youtube.com/watch?v=abcDEF12345", "not_youtube"),
            ("http://[youtube.com/watch", "not_youtube"),
            ("https://www.youtube.com/@canal", "no_video"),
            ("https://youtu.be/curto", "no_video"),
            ("https://www.youtube.com/playlist?list=PL123", "no_video"),
        ):
            with self.subTest(address):
                answer = self.send("put", self.path, {"url": address})
                self.assertEqual(answer.status_code, 400)
                self.assertEqual(answer.json()["detail"], reason)
        self.assertFalse(TrackExtra.objects.exists())

    def test_a_joined_track_keeps_them(self):
        """What the user added moves with the records."""
        song = MusicTrack.objects.get(mbid=track_id(101))
        old = MusicTrack.objects.create(mbid=track_id(999), title=SONG)
        TrackExtra.objects.create(user=self.user, track=old, youtube_id="abcDEF12345")

        catalogue._joined_track(old.mbid, song.mbid)

        self.assertEqual(TrackExtra.objects.get().track, song)
