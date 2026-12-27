"""Recording albums and tracks, and taking it back (spec 0024)."""

from datetime import UTC, datetime

from shelfaware.actions import QuickActionError
from shelfaware.models import (
    AlbumEntry,
    AlbumHearing,
    Favorite,
    Tag,
    TrackEntry,
)
from shelfaware.music import catalogue, records

from .music_base import MusicTestCase, track_id

DAY = datetime(2026, 3, 1, 12, tzinfo=UTC)


class RecordingTests(MusicTestCase):
    """Each action, then its undo."""

    def setUp(self):
        """Store the album that is recorded."""
        super().setUp()
        self.album = catalogue.album(self.cabo)
        self.song = catalogue.track(track_id(101))

    def entry(self):
        """Return the user's record of the album."""
        return AlbumEntry.objects.get(user=self.user, album=self.album)

    def test_add_and_undo(self):
        """Taking an addition back leaves no trace."""
        token = records.add_album(self.user, self.album, "Planning")

        self.assertEqual(self.entry().status, "Planning")
        self.assertIsNone(records.add_album(self.user, self.album, "Completed"))
        self.assertEqual(self.entry().status, "Planning")

        records.undo(self.user, token)

        self.assertFalse(AlbumEntry.objects.exists())

    def test_added_as_heard(self):
        """Heard without a date, or on the day told."""
        records.add_album(self.user, self.album, "Completed", score=8.5, date=None)

        self.assertEqual(self.entry().score, 8.5)
        self.assertEqual(
            list(self.entry().hearings.values_list("heard_at", flat=True)),
            [None],
        )

    def test_finishing_asks_the_day(self):
        """The status records when, once."""
        records.add_album(self.user, self.album, "In progress")

        records.change_album(
            self.user,
            self.album,
            {"status": "Completed", "date": DAY},
        )
        token = records.change_album(self.user, self.album, {"status": "Completed"})

        self.assertEqual(
            list(self.entry().hearings.values_list("heard_at", flat=True)),
            [DAY],
        )
        records.undo(self.user, token)
        self.assertEqual(self.entry().status, "Completed")

    def test_finishing_without_a_date_given_is_today(self):
        """As for the other titles."""
        records.add_album(self.user, self.album, "Planning")

        records.change_album(self.user, self.album, {"status": "Completed"})

        self.assertIsNotNone(self.entry().hearings.get().heard_at)

    def test_heard_again(self):
        """Another day beside the first, undone alone."""
        records.add_album(self.user, self.album, "Completed", date=DAY)

        token = records.hear_again(self.user, self.album, None)

        self.assertEqual(self.entry().hearings.count(), 2)
        records.undo(self.user, token)
        self.assertEqual(self.entry().hearings.get().heard_at, DAY)

    def test_only_a_heard_album_is_heard_again(self):
        """Before that, the status is what says it."""
        records.add_album(self.user, self.album, "Planning")

        with self.assertRaises(QuickActionError):
            records.hear_again(self.user, self.album)

    def test_change_and_undo(self):
        """Score, note, tags and favourite come back as they were."""
        records.add_album(self.user, self.album, "Completed", score=7, date=DAY)
        before = self.entry()

        token = records.change_album(
            self.user,
            self.album,
            {"score": 9.5, "note": "de novo", "favorite": True, "tags": ["Praia"]},
        )

        self.assertEqual(self.entry().note, "de novo")
        records.undo(self.user, token)
        entry = self.entry()
        self.assertEqual((entry.score, entry.note, entry.favorite), (7, "", False))
        self.assertEqual(entry.changed_at, before.changed_at)
        self.assertFalse(Tag.objects.exists())

    def test_undo_after_another_change(self):
        """What changed since is not overwritten."""
        records.add_album(self.user, self.album, "Planning")
        token = records.change_album(self.user, self.album, {"score": 6})
        records.change_album(self.user, self.album, {"note": "outra"})

        with self.assertRaises(QuickActionError) as raised:
            records.undo(self.user, token)

        self.assertEqual(raised.exception.reason, "changed")
        self.assertEqual(self.entry().note, "outra")

    def test_undo_of_another_user(self):
        """A token is only good for who made it."""
        token = records.add_album(self.user, self.album, "Planning")

        with self.assertRaises(QuickActionError):
            records.undo(self.other, token)

        self.assertTrue(AlbumEntry.objects.exists())

    def test_tags_are_shared_with_the_other_titles(self):
        """A tag of an album lasts while something has it."""
        records.add_album(self.user, self.album, "Planning")
        records.change_album(self.user, self.album, {"tags": ["Rever"]})
        records.change_album(self.user, self.album, {"tags": []})
        self.assertFalse(Tag.objects.exists())

    def test_remove_keeps_what_was_said_of_the_songs(self):
        """A scored song does not leave with its album."""
        records.add_album(self.user, self.album, "Completed")
        records.change_track(self.user, self.song, {"score": 9})

        records.remove_album(self.user, self.album)

        self.assertFalse(AlbumEntry.objects.exists())
        self.assertFalse(AlbumHearing.objects.exists())
        self.assertEqual(TrackEntry.objects.get().score, 9)

    def test_a_track_on_its_own(self):
        """A hearted song is recorded without its album."""
        token = records.change_track(self.user, self.song, {"favorite": True})

        self.assertFalse(AlbumEntry.objects.exists())
        self.assertFalse(Favorite.objects.exists())
        self.assertTrue(TrackEntry.objects.get().favorite)

        records.undo(self.user, token)
        self.assertFalse(TrackEntry.objects.exists())

    def test_a_track_that_says_nothing_is_not_kept(self):
        """Taking everything back removes the record, and undo brings it."""
        records.change_track(self.user, self.song, {"score": 8, "kept": True})
        records.change_track(self.user, self.song, {"kept": False})

        token = records.change_track(self.user, self.song, {"score": None})

        self.assertFalse(TrackEntry.objects.exists())
        records.undo(self.user, token)
        self.assertEqual(TrackEntry.objects.get().score, 8)
