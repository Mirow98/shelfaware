"""Recording songs and albums, and taking it back (spec 0024, part B2)."""

from datetime import UTC, datetime

from shelfaware.actions import QuickActionError
from shelfaware.models import AlbumEntry, Favorite, Tag, TrackEntry, TrackHearing
from shelfaware.music import catalogue, pages, records

from .music_base import MusicTestCase, track_id

DAY = datetime(2026, 3, 1, 12, tzinfo=UTC)


class RecordingTests(MusicTestCase):
    """Each action, then its undo."""

    def setUp(self):
        """Store the album whose songs are recorded."""
        super().setUp()
        self.album = catalogue.album(self.cabo)
        self.song = catalogue.track(track_id(101))
        self.second = catalogue.track(track_id(102))

    def entry(self, track=None):
        """Return the user's record of a song."""
        return TrackEntry.objects.get(user=self.user, track=track or self.song)

    def days(self, track=None):
        """Return the days a song was heard, as they were recorded."""
        hearings = self.entry(track).hearings.order_by("id")
        return list(hearings.values_list("heard_at", flat=True))

    def test_heard_in_one_go_and_undone(self):
        """It comes in heard, today; taking it back leaves no trace."""
        token = records.hear(self.user, [self.song])

        self.assertEqual(self.entry().status, "Completed")
        self.assertIsNotNone(self.days()[0])

        records.undo(self.user, token)

        self.assertFalse(TrackEntry.objects.exists())
        self.assertFalse(TrackHearing.objects.exists())

    def test_heard_again(self):
        """Another date beside the first, undone alone."""
        records.hear(self.user, [self.song], DAY)

        token = records.hear(self.user, [self.song], None)

        self.assertEqual(self.days(), [DAY, None])
        records.undo(self.user, token)
        self.assertEqual(self.days(), [DAY])

    def test_hearing_what_was_to_hear(self):
        """It becomes heard, and undo brings the wish back."""
        records.want(self.user, [self.song])

        token = records.hear(self.user, [self.song])

        self.assertEqual(self.entry().status, "Completed")
        records.undo(self.user, token)
        self.assertEqual((self.entry().status, self.days()), ("Planning", []))

    def test_a_score_or_a_heart_puts_it_in_as_heard(self):
        """On no known day, and without its album."""
        token = records.change_track(self.user, self.song, {"favorite": True})
        records.change_track(self.user, self.second, {"score": 8})

        self.assertEqual((self.entry().status, self.days()), ("Completed", []))
        self.assertEqual(self.entry(self.second).status, "Completed")
        self.assertFalse(AlbumEntry.objects.exists())
        self.assertFalse(Favorite.objects.exists())

        records.undo(self.user, token)
        self.assertEqual(TrackEntry.objects.get().track, self.second)

    def test_what_is_to_hear(self):
        """A score says it was heard; a heart does not."""
        records.want(self.user, [self.song])

        records.change_track(self.user, self.song, {"favorite": True})
        self.assertEqual(self.entry().status, "Planning")

        records.change_track(self.user, self.song, {"score": 7})
        self.assertEqual(self.entry().status, "Completed")

        records.change_track(self.user, self.song, {"status": "Planning", "score": 7})
        self.assertEqual(self.entry().status, "Planning")

    def test_nothing_is_said_of_a_song_that_is_not_there(self):
        """A note, a tag or a score taken away do not put it in the library."""
        for data in ({"note": "x"}, {"tags": ["x"]}, {"score": None}, {}):
            with self.subTest(data), self.assertRaises(QuickActionError):
                records.change_track(self.user, self.song, data)
        with self.assertRaises(QuickActionError):
            records.remove_track(self.user, self.song)

        self.assertFalse(TrackEntry.objects.exists())

    def test_change_and_undo(self):
        """Score, note, tags and favourite come back as they were."""
        records.hear(self.user, [self.song], DAY)
        records.change_track(self.user, self.song, {"score": 7})
        before = self.entry()

        token = records.change_track(
            self.user,
            self.song,
            {"score": 9.5, "note": "de novo", "favorite": True, "tags": ["Praia"]},
        )

        self.assertEqual(self.entry().note, "de novo")
        records.undo(self.user, token)
        entry = self.entry()
        self.assertEqual((entry.score, entry.note, entry.favorite), (7, "", False))
        self.assertEqual(entry.changed_at, before.changed_at)
        self.assertEqual(self.days(), [DAY])
        self.assertFalse(Tag.objects.exists())

    def test_a_removal_is_undone_whole(self):
        """Dates, note and tags come back with the song."""
        records.hear(self.user, [self.song], DAY)
        records.hear(self.user, [self.song], None)
        records.change_track(
            self.user,
            self.song,
            {"score": 9, "note": "n", "tags": ["Praia"]},
        )

        token = records.remove_track(self.user, self.song)

        self.assertFalse(TrackEntry.objects.exists())
        self.assertFalse(Tag.objects.exists())
        records.undo(self.user, token)
        entry = self.entry()
        self.assertEqual((entry.score, entry.note), (9, "n"))
        self.assertEqual(self.days(), [DAY, None])
        self.assertEqual(Tag.objects.get().track_tags.get().track, self.song)

    def test_a_date_moved_and_removed(self):
        """Each is undone; without dates the song is still heard."""
        records.hear(self.user, [self.song], DAY)
        hearing = records.hearing_of(self.user, TrackHearing.objects.get().id)
        self.assertIsNone(records.hearing_of(self.other, hearing.id))

        moved = records.move_hearing(self.user, hearing, None)
        self.assertEqual(self.days(), [None])
        records.undo(self.user, moved)
        self.assertEqual(self.days(), [DAY])

        removed = records.remove_hearing(
            self.user,
            records.hearing_of(self.user, hearing.id),
        )
        self.assertEqual((self.entry().status, self.days()), ("Completed", []))
        records.undo(self.user, removed)
        self.assertEqual(self.days(), [DAY])

    def test_undo_after_another_change(self):
        """What changed since is not overwritten."""
        records.want(self.user, [self.song])
        token = records.change_track(self.user, self.song, {"favorite": True})
        records.change_track(self.user, self.song, {"note": "outra"})

        with self.assertRaises(QuickActionError) as raised:
            records.undo(self.user, token)

        self.assertEqual(raised.exception.reason, "changed")
        self.assertEqual(self.entry().note, "outra")

    def test_undo_of_another_user(self):
        """A token is only good for who made it."""
        token = records.want(self.user, [self.song])

        with self.assertRaises(QuickActionError):
            records.undo(self.other, token)

        self.assertTrue(TrackEntry.objects.exists())

    def test_a_whole_album_heard(self):
        """One date for each song, and one undo for all of it."""
        records.hear(self.user, [self.song], DAY)
        songs = pages.listed(self.user, self.album)

        token = records.hear(self.user, songs, None)

        self.assertEqual((self.days(), self.days(self.second)), ([DAY, None], [None]))
        records.undo(self.user, token)
        self.assertEqual(self.days(), [DAY])
        self.assertEqual(TrackEntry.objects.count(), 1)

    def test_only_the_songs_not_heard(self):
        """One to hear is among them."""
        records.hear(self.user, [self.song], DAY)
        records.want(self.user, [self.second])

        missing = records.not_heard(self.user, pages.listed(self.user, self.album))

        self.assertEqual(missing, [self.second])

    def test_wanting_an_album_changes_no_song_already_there(self):
        """And says so when there was nothing to add."""
        records.hear(self.user, [self.song], DAY)
        songs = pages.listed(self.user, self.album)

        token = records.want(self.user, songs)

        self.assertEqual(self.entry().status, "Completed")
        self.assertEqual(self.entry(self.second).status, "Planning")
        self.assertIsNone(records.want(self.user, songs))
        records.undo(self.user, token)
        self.assertEqual(TrackEntry.objects.get().track, self.song)

    def test_the_heart_of_an_album(self):
        """It puts no song in the library, and lasts only while it says something."""
        token = records.change_album(self.user, self.album, {"favorite": True})

        self.assertTrue(AlbumEntry.objects.get().favorite)
        self.assertFalse(TrackEntry.objects.exists())
        records.undo(self.user, token)
        self.assertFalse(AlbumEntry.objects.exists())

        records.change_album(self.user, self.album, {"favorite": True})
        token = records.change_album(self.user, self.album, {"favorite": False})
        self.assertFalse(AlbumEntry.objects.exists())
        records.undo(self.user, token)
        self.assertTrue(AlbumEntry.objects.get().favorite)

    def test_how_late_the_lines_come_is_of_one_video(self):
        """Another video starts at zero again."""
        self.assertFalse(records.shift_lyrics(self.user, self.song, 500))
        records.set_extra(self.user, self.song, youtube_id="abcDEF12345")
        self.assertTrue(records.shift_lyrics(self.user, self.song, 1500))

        records.set_extra(self.user, self.song, lyrics="minha")
        page = pages.track_page(self.user, self.song)
        self.assertEqual(page["lyrics_shift"], 1500)

        records.set_extra(self.user, self.song, youtube_id="zzzDEF12345")
        page = pages.track_page(self.user, self.song)
        self.assertEqual(page["lyrics_shift"], 0)
