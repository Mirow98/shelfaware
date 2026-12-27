"""Keep what MusicBrainz says, and follow the entries it joins.

Opening what is stored asks nobody. What is not there yet is fetched first and
saved after: the question runs on another thread, without the database.
"""

from django.db import transaction
from django.utils import timezone

from shelfaware.models import (
    AlbumEntry,
    MusicAlbum,
    MusicArtist,
    MusicCredit,
    MusicPosition,
    MusicTrack,
    TrackEntry,
    TrackExtra,
    TrackTag,
)
from shelfaware.music import musicbrainz
from shelfaware.music.records import HEARD


def album(mbid):
    """Return an album with its tracks, fetched the first time."""
    stored = MusicAlbum.objects.filter(mbid=mbid, checked_at__isnull=False).first()
    if stored:
        return stored
    return store_album(mbid, musicbrainz.ask(musicbrainz.album, mbid))


def edition(one, edition_id):
    """Make sure the tracks of an edition of a stored album are there."""
    if not one.positions.filter(edition=edition_id).exists():
        tracks = musicbrainz.ask(musicbrainz.edition_tracks, edition_id)
        store_edition(one, edition_id, tracks)


def artist(mbid):
    """Return an artist with their albums listed, fetched the first time."""
    stored = MusicArtist.objects.filter(
        mbid=mbid,
        albums_checked_at__isnull=False,
    ).first()
    if stored:
        return stored
    return store_artist(mbid, musicbrainz.ask(musicbrainz.artist, mbid))


def track(mbid):
    """Return a track, fetched the first time with the album it is shown with."""
    stored = MusicTrack.objects.filter(mbid=mbid).first()
    if stored:
        return stored
    return store_track(mbid, musicbrainz.ask(musicbrainz.track, mbid))


def _artist_of(credit):
    one, created = MusicArtist.objects.get_or_create(
        mbid=credit["artist"],
        defaults={"name": credit["artist_name"], "kind": credit["artist_kind"]},
    )
    if not created and one.name != credit["artist_name"]:
        one.name = credit["artist_name"]
        one.save(update_fields=["name"])
    return one


def _set_credits(credited, **of):
    """Make these the credits of an album or of a track."""
    MusicCredit.objects.filter(**of).delete()
    MusicCredit.objects.bulk_create(
        MusicCredit(
            artist=_artist_of(one),
            position=position,
            name=one["name"],
            joined=one["joined"],
            **of,
        )
        for position, one in enumerate(credited)
    )


def list_album(data):
    """Keep what a listing says of an album, without its tracks.

    What was fetched of an album is better than what a listing says of it.
    """
    one, created = MusicAlbum.objects.get_or_create(
        mbid=data["mbid"],
        defaults={name: data[name] for name in ("title", "kind", "released", "image")},
    )
    if not created and not one.checked_at:
        for name in ("title", "kind", "released", "image"):
            setattr(one, name, data[name])
        one.save()
    if data["credits"] and (created or not one.checked_at):
        _set_credits(data["credits"], album=one)
    return one


def _joined_album(asked, found):
    """Move to the new entry what pointed at the one the catalogue did away with."""
    old = MusicAlbum.objects.filter(mbid=asked).first()
    if not old:
        return
    new = MusicAlbum.objects.filter(mbid=found).first()
    if not new:
        old.mbid = found
        old.checked_at = None
        old.save(update_fields=["mbid", "checked_at"])
        return
    for entry in AlbumEntry.objects.filter(album=old):
        kept = AlbumEntry.objects.filter(album=new, user=entry.user).first()
        if not kept:
            entry.album = new
            entry.save(update_fields=["album"])
            continue
        kept.favorite = kept.favorite or entry.favorite
        kept.edition = kept.edition or entry.edition
        kept.save()
    MusicTrack.objects.filter(album=old).update(album=new)
    old.delete()


def _joined_track(asked, found):
    old = MusicTrack.objects.filter(mbid=asked).first()
    if not old:
        return
    new = MusicTrack.objects.filter(mbid=found).first()
    if not new:
        old.mbid = found
        old.save(update_fields=["mbid"])
        return
    for entry in TrackEntry.objects.filter(track=old):
        kept = TrackEntry.objects.filter(track=new, user=entry.user).first()
        if not kept:
            entry.track = new
            entry.save(update_fields=["track"])
            continue
        entry.hearings.update(entry=kept)
        if HEARD in (kept.status, entry.status):
            kept.status = HEARD
        kept.favorite = kept.favorite or entry.favorite
        kept.score = entry.score if kept.score is None else kept.score
        kept.note = kept.note or entry.note
        kept.save()
    for tagged in TrackTag.objects.filter(track=old):
        TrackTag.objects.get_or_create(tag=tagged.tag, track=new)
    for extra in TrackExtra.objects.filter(track=old):
        kept, created = TrackExtra.objects.get_or_create(
            track=new,
            user=extra.user,
            defaults={
                "lyrics": extra.lyrics,
                "youtube_id": extra.youtube_id,
                "lyrics_shift": extra.lyrics_shift,
            },
        )
        if not created:
            kept.lyrics = kept.lyrics or extra.lyrics
            if not kept.youtube_id:
                kept.youtube_id = extra.youtube_id
                kept.lyrics_shift = extra.lyrics_shift
            kept.save()
    old.delete()


@transaction.atomic
def store_album(asked, data):
    """Save a fetched album with the tracks of its standard edition."""
    if data["mbid"] != asked:
        _joined_album(asked, data["mbid"])
    one = list_album(data)
    for name in ("title", "kind", "released", "image", "editions"):
        setattr(one, name, data[name])
    one.edition = data["edition"]
    one.checked_at = timezone.now()
    one.save()
    _set_credits(data["credits"], album=one)
    if one.edition:
        store_edition(one, one.edition, data["tracks"])
    return one


@transaction.atomic
def store_edition(one, edition_id, tracks):
    """Save which tracks an edition has, and where."""
    MusicPosition.objects.filter(album=one, edition=edition_id).delete()
    for data in tracks:
        song, created = MusicTrack.objects.get_or_create(
            mbid=data["mbid"],
            defaults={
                "title": data["title"],
                "length_ms": data["length"],
                "album": one,
            },
        )
        if created or not song.credits.exists():
            _set_credits(data["credits"], track=song)
        MusicPosition.objects.update_or_create(
            album=one,
            edition=edition_id,
            disc=data["disc"],
            number=data["number"],
            defaults={"track": song},
        )


@transaction.atomic
def store_artist(asked, data):
    """Save an artist and list their albums."""
    old = MusicArtist.objects.filter(mbid=asked).first()
    one = MusicArtist.objects.filter(mbid=data["mbid"]).first()
    if old and one and old != one:
        MusicCredit.objects.filter(artist=old).update(artist=one)
        old.delete()
    elif old and not one:
        old.mbid = data["mbid"]
        one = old
    one = one or MusicArtist(mbid=data["mbid"])
    one.name = data["name"]
    one.kind = data["kind"]
    one.albums_checked_at = timezone.now()
    one.save()
    for listed in data["albums"]:
        list_album(listed)
    return one


@transaction.atomic
def store_track(asked, data):
    """Save one track, and the album it is shown with."""
    if data["mbid"] != asked:
        _joined_track(asked, data["mbid"])
    album_of = list_album(data["album"]) if data["album"] else None
    song, created = MusicTrack.objects.get_or_create(
        mbid=data["mbid"],
        defaults={
            "title": data["title"],
            "length_ms": data["length"],
            "album": album_of,
        },
    )
    if not created and not song.album:
        song.album = album_of
        song.save(update_fields=["album"])
    if created or not song.credits.exists():
        _set_credits(data["credits"], track=song)
    return song
