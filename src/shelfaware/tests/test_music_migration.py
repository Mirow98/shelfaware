"""The records of the albums go to their songs (spec 0024, part B2)."""

from datetime import UTC, datetime
from importlib import import_module
from unittest import mock

from django.contrib.auth import get_user_model
from django.db import connection
from django.db.migrations import RunPython
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase

BEFORE = [("shelfaware", "0027_lyrics_video")]
AFTER = [("shelfaware", "0030_drop_album_records")]
DAY = datetime(2026, 3, 1, 12, tzinfo=UTC)
CONVERT = import_module("shelfaware.migrations.0029_album_records_to_songs")


def migrate(to):
    """Bring the tables to a migration and return the models as they were there."""
    executor = MigrationExecutor(connection)
    executor.migrate(to)
    return MigrationExecutor(connection).loader.project_state(to).apps


class AlbumRecordsToSongsTests(TransactionTestCase):
    """Each rule of the conversion, on tables as they were."""

    def setUp(self):
        """Go back to before the change, and forward again whatever happens."""
        self.addCleanup(migrate, AFTER)
        # There is no way back outside of a test: the source is dropped.
        operation = CONVERT.Migration.operations[0]
        with mock.patch.object(operation, "reverse_code", RunPython.noop):
            self.apps = migrate(BEFORE)
        self.user = get_user_model().objects.create_user(username="ana").id
        self.other = get_user_model().objects.create_user(username="bia").id

    def old(self, name, /, **fields):
        """Record something in a table as it was."""
        return self.apps.get_model("shelfaware", name).objects.create(**fields)

    def album(self, number, *songs):
        """Store an album whose standard edition has these songs."""
        album = self.old("MusicAlbum", mbid=f"b{number}", title="B", edition="e1")
        for at, song in enumerate(songs, start=1):
            self.place(album, "e1", at, song)
        return album

    def place(self, album, edition, number, song):
        """Put a song in an edition."""
        self.old(
            "MusicPosition",
            album=album,
            edition=edition,
            disc=1,
            number=number,
            track=song,
        )

    def song(self, number, **fields):
        """Store a song."""
        return self.old("MusicTrack", mbid=f"c{number}", title="C", **fields)

    def record(self, song, user=None):
        """Return the record of a song after the change."""
        return self.now.get_model("shelfaware", "TrackEntry").objects.get(
            user_id=user or self.user,
            track_id=song.id,
        )

    def migrated(self):
        """Run the change."""
        self.now = migrate(AFTER)

    def test_a_heard_album(self):
        """Its songs were heard on its dates, with its tags; the note comes once."""
        one, two = self.song(1), self.song(2)
        album = self.album(1, one, two)
        entry = self.old(
            "AlbumEntry",
            user_id=self.user,
            album=album,
            status="Completed",
            score=9,
            note="na estrada",
        )
        self.old("AlbumHearing", entry=entry, heard_at=DAY)
        self.old("AlbumHearing", entry=entry, heard_at=None)
        tag = self.old("Tag", user_id=self.user, key="praia", name="Praia")
        self.old("AlbumTag", tag=tag, album=album)

        self.migrated()

        for song in (one, two):
            record = self.record(song)
            self.assertEqual((record.status, record.score), ("Completed", None))
            self.assertEqual(
                list(record.hearings.order_by("id").values_list("heard_at", flat=True)),
                [DAY, None],
            )
            self.assertEqual(record.track.tags.get().tag_id, tag.id)
        self.assertEqual(self.record(one).note, "na estrada")
        self.assertEqual(self.record(two).note, "")
        entries = self.now.get_model("shelfaware", "AlbumEntry").objects
        self.assertFalse(entries.exists())

    def test_an_album_not_heard_yet(self):
        """Its songs are to hear, but the one with a score was heard."""
        one, two = self.song(1), self.song(2)
        album = self.album(1, one, two)
        self.old(
            "AlbumEntry",
            user_id=self.user,
            album=album,
            status="In progress",
            favorite=True,
        )
        self.old("TrackEntry", user_id=self.user, track=two, score=8)

        self.migrated()

        self.assertEqual(self.record(one).status, "Planning")
        scored = self.record(two)
        self.assertEqual((scored.status, scored.score), ("Completed", 8))
        entries = self.now.get_model("shelfaware", "AlbumEntry").objects
        self.assertTrue(entries.get().favorite)

    def test_the_edition_chosen(self):
        """Gives the songs, and the choice is kept."""
        one, extra = self.song(1), self.song(2)
        album = self.album(1, one)
        self.place(album, "e2", 1, extra)
        self.old(
            "AlbumEntry",
            user_id=self.user,
            album=album,
            status="Completed",
            edition="e2",
        )

        self.migrated()

        entries = self.now.get_model("shelfaware", "TrackEntry").objects
        self.assertEqual(entries.get().track_id, extra.id)
        albums = self.now.get_model("shelfaware", "AlbumEntry").objects
        self.assertEqual(albums.get().edition, "e2")

    def test_songs_on_their_own(self):
        """Hearted was heard, only kept is to hear; each user has their own."""
        one, two = self.song(1), self.song(2)
        self.old("TrackEntry", user_id=self.user, track=one, favorite=True)
        self.old("TrackEntry", user_id=self.other, track=two, kept=True)

        self.migrated()

        self.assertEqual(self.record(one).status, "Completed")
        self.assertEqual(self.record(two, self.other).status, "Planning")

    def test_lyrics_are_asked_for_once_more(self):
        """Only the ones found: their times were thrown away."""
        found = self.song(1, lyrics="a", lyrics_state="found", lyrics_checked_at=DAY)
        none = self.song(2, lyrics_state="none", lyrics_checked_at=DAY)

        self.migrated()

        tracks = self.now.get_model("shelfaware", "MusicTrack").objects
        found, none = tracks.get(id=found.id), tracks.get(id=none.id)
        self.assertEqual((found.lyrics, found.lyrics_checked_at), ("a", None))
        self.assertEqual(none.lyrics_checked_at, DAY)
