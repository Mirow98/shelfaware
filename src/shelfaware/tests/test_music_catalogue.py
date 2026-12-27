"""What comes from MusicBrainz and how it is kept (spec 0024)."""

from shelfaware.models import (
    AlbumEntry,
    MusicAlbum,
    MusicArtist,
    MusicTrack,
    TrackEntry,
)
from shelfaware.music import catalogue, musicbrainz, records

from .music_base import MusicTestCase, album_id, release_id, track_id


class CatalogueTests(MusicTestCase):
    """Fetching, keeping and following what the catalogue joins."""

    def test_an_album_is_fetched_once(self):
        """Opening a stored album asks nobody."""
        album = catalogue.album(self.cabo)

        self.assertEqual(album.title, "Cabo Branco")
        self.assertEqual(album.kind, "album")
        self.assertEqual(album.released, "2019-03-01")
        self.assertEqual(album.image, musicbrainz.cover_url(self.cabo))
        self.assertEqual([one.name for one in album.credits.all()], ["Os Sinaleiros"])
        self.assertEqual(
            [(one.disc, one.number, one.track.title) for one in album.positions.all()],
            [(1, 1, "Luz de Serviço"), (1, 2, "Maré Alta")],
        )

        asked = len(self.mb.asked)
        self.assertEqual(catalogue.album(self.cabo), album)
        self.assertEqual(catalogue.track(track_id(101)).length_ms, 222000)
        self.assertEqual(len(self.mb.asked), asked)

    def test_busy_is_asked_again(self):
        """A 503 is not the end of it."""
        self.mb.busy = 2

        self.assertEqual(catalogue.album(self.cabo).title, "Cabo Branco")

    def test_always_busy_gives_up(self):
        """After a few tries it says so, and nothing is stored."""
        self.mb.busy = 100

        with self.assertRaises(musicbrainz.BusyError):
            catalogue.album(self.cabo)

        self.assertEqual(len(self.mb.asked), musicbrainz.ATTEMPTS)
        self.assertFalse(MusicAlbum.objects.exists())

    def test_unknown_id(self):
        """An ID the catalogue does not have says so."""
        with self.assertRaises(musicbrainz.MissingError):
            catalogue.album(album_id(99))

    def test_an_album_without_a_cover(self):
        """With no cover in the archive the address stays empty."""
        album = self.mb.album(
            3,
            "Sem Capa",
            self.artist,
            [(301, "Sombra", 100000)],
            cover=False,
        )

        self.assertEqual(catalogue.album(album).image, "")

    def test_the_standard_edition_is_the_usual_one(self):
        """A longer deluxe one is offered, not chosen."""
        songs = [(101, "Luz de Serviço", 222000), (102, "Maré Alta", 180000)]
        self.mb.edition(101, self.cabo, songs, date="2020-01-01", form="Vinyl")
        deluxe = self.mb.edition(
            102,
            self.cabo,
            [*songs, (103, "Faixa Extra", 90000)],
            date="2019-01-01",
            about="deluxe",
        )

        album = catalogue.album(self.cabo)

        self.assertEqual(album.edition, release_id(100))
        self.assertEqual(
            [(one["id"], one["tracks"]) for one in album.editions],
            [(release_id(100), 2), (deluxe, 3)],
        )

        catalogue.edition(album, deluxe)

        self.assertEqual(album.positions.filter(edition=deluxe).count(), 3)

    def test_video_discs_are_left_out(self):
        """A DVD that comes along is not more songs."""
        album = self.mb.album(4, "Ao Cais", self.artist, [(401, "Cais", 100000)])
        self.mb.releases[release_id(400)]["discs"].append(
            ("DVD-Video", [(402, "Making of", 900000)]),
        )

        self.assertEqual(catalogue.album(album).positions.count(), 1)

    def test_artist_lists_their_albums_without_tracks(self):
        """The albums of an artist page are only listed."""
        artist = catalogue.artist(self.artist)

        self.assertEqual(
            sorted(artist.albums.values_list("title", flat=True)),
            ["Cabo Branco", "Porto Sem Farol"],
        )
        self.assertFalse(MusicAlbum.objects.filter(checked_at__isnull=False).exists())
        asked = len(self.mb.asked)
        catalogue.artist(self.artist)
        self.assertEqual(len(self.mb.asked), asked)

    def test_search_keeps_what_opening_a_track_needs(self):
        """A track chosen in the search is stored without asking again."""
        found = musicbrainz.search_tracks("maré")
        asked = len(self.mb.asked)

        song = catalogue.track(found[0]["mbid"])

        self.assertEqual(song.title, "Maré Alta")
        self.assertEqual(song.album.title, "Cabo Branco")
        self.assertIsNone(song.album.checked_at)
        self.assertEqual(len(self.mb.asked), asked)

    def test_search_forgives_a_letter(self):
        """Finding nothing as typed, it asks once more for words close to them."""
        found = musicbrainz.search_albums("branko")

        self.assertEqual([one["title"] for one in found], ["Cabo Branco"])
        self.assertEqual(len(self.mb.asked), 2)

    def test_search_of_a_short_word_is_asked_once(self):
        """A short word has too many neighbours to be matched loosely."""
        self.assertEqual(musicbrainz.search_albums("xyz"), [])
        self.assertEqual(len(self.mb.asked), 1)

    def test_joined_albums_move_the_records(self):
        """An ID that now answers as another one takes its records along."""
        old = MusicAlbum.objects.create(mbid=album_id(9), title="Cabo Branco")
        entry = AlbumEntry.objects.create(user=self.user, album=old, favorite=True)
        self.mb.joined[album_id(9)] = self.cabo

        album = catalogue.album(album_id(9))

        self.assertEqual(album.mbid, self.cabo)
        entry.refresh_from_db()
        self.assertEqual(entry.album, album)
        self.assertEqual(MusicAlbum.objects.count(), 1)

    def test_joined_albums_keep_both_records(self):
        """When both were in the library, what was said of each is kept."""
        new = catalogue.album(self.cabo)
        old = MusicAlbum.objects.create(mbid=album_id(9), title="Cabo Branco")
        kept = AlbumEntry.objects.create(user=self.user, album=new, edition="x")
        AlbumEntry.objects.create(user=self.user, album=old, favorite=True)
        self.mb.joined[album_id(9)] = self.cabo

        catalogue.store_album(album_id(9), musicbrainz.album(album_id(9)))

        kept.refresh_from_db()
        self.assertEqual((kept.favorite, kept.edition), (True, "x"))
        self.assertEqual(AlbumEntry.objects.count(), 1)

    def test_joined_tracks_move_the_records(self):
        """The same for a recording."""
        old = MusicTrack.objects.create(mbid=track_id(999), title="Maré Alta")
        entry = TrackEntry.objects.create(
            user=self.user,
            track=old,
            status="Completed",
        )
        data = musicbrainz.track(track_id(102))

        song = catalogue.store_track(track_id(999), data)

        entry.refresh_from_db()
        self.assertEqual((entry.track, song.mbid), (song, track_id(102)))

    def test_joined_tracks_keep_both_records(self):
        """Dates and tags together, and heard wins."""
        catalogue.album(self.cabo)
        new = MusicTrack.objects.get(mbid=track_id(102))
        old = MusicTrack.objects.create(mbid=track_id(999), title="Maré Alta")
        kept = TrackEntry.objects.create(user=self.user, track=new, status="Planning")
        gone = TrackEntry.objects.create(
            user=self.user,
            track=old,
            status="Completed",
            score=8,
            note="boa",
        )
        gone.hearings.create(heard_at=None)
        records.change_track(self.user, old, {"tags": ["Praia"]})

        catalogue._joined_track(old.mbid, new.mbid)

        kept.refresh_from_db()
        self.assertEqual(
            (kept.status, kept.score, kept.note),
            ("Completed", 8, "boa"),
        )
        self.assertEqual(kept.hearings.count(), 1)
        self.assertEqual(new.tags.get().tag.name, "Praia")
        self.assertEqual(TrackEntry.objects.count(), 1)

    def test_artist_names_follow_the_catalogue(self):
        """A corrected name replaces the old one."""
        catalogue.album(self.cabo)
        self.mb.artists[self.artist]["name"] = "Sinaleiros"

        catalogue.album(self.porto)

        self.assertEqual(MusicArtist.objects.get().name, "Sinaleiros")
