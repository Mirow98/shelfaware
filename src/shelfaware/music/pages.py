"""What the pages of music show: an album, an artist, a track and a search."""

from django.db.models import Avg, Count

from shelfaware.models import (
    AlbumEntry,
    AlbumTag,
    MusicAlbum,
    MusicCredit,
    TrackEntry,
    TrackExtra,
)
from shelfaware.music import musicbrainz, shelf


def _image(album):
    return album.image or None


def _colors(album):
    if not album.background:
        return None
    return {
        "background": album.background,
        "accent": album.accent,
        "text": album.text,
    }


def _score(value):
    return None if value is None else float(value)


def _card(album, credited, entry=None):
    """Describe an album in a row of albums."""
    return {
        "mbid": album.mbid,
        "title": album.title,
        "kind": album.kind,
        "released": album.released,
        "image": _image(album),
        "artists": shelf.artists(credited.get(album.id, ())),
        "status": entry.status if entry else None,
        "score": _score(entry.score) if entry else None,
    }


def _cards(user, albums):
    """Describe albums, newest first, with what the user said of each."""
    ids = [album.id for album in albums]
    credited = shelf.credits_of(album_id__in=ids)
    entries = {
        entry.album_id: entry
        for entry in AlbumEntry.objects.filter(user=user, album_id__in=ids)
    }
    ordered = sorted(albums, key=lambda album: album.released, reverse=True)
    return [_card(album, credited, entries.get(album.id)) for album in ordered]


def _entry(user, album):
    entry = AlbumEntry.objects.filter(user=user, album=album).first()
    if not entry:
        return None
    tags = AlbumTag.objects.filter(tag__user=user, album=album)
    return {
        "status": entry.status,
        "score": _score(entry.score),
        "note": entry.note,
        "favorite": entry.favorite,
        "edition": entry.edition or album.edition,
        "tags": list(tags.order_by("tag__key").values_list("tag__name", flat=True)),
        "added_at": entry.created_at,
        # The last day first; a day nobody knows goes last.
        "hearings": [
            {"id": one.id, "heard_at": one.heard_at}
            for one in sorted(
                entry.hearings.all(),
                key=lambda one: (
                    one.heard_at is None,
                    -one.heard_at.timestamp() if one.heard_at else 0,
                ),
            )
        ],
    }


def album_page(user, album):
    """Return everything the page of a stored album shows."""
    entry = _entry(user, album)
    edition = entry["edition"] if entry else album.edition
    positions = list(
        album.positions.filter(edition=edition).select_related("track"),
    )
    ids = [one.track_id for one in positions]
    credited = shelf.credits_of(track_id__in=ids)
    records = {
        one.track_id: one
        for one in TrackEntry.objects.filter(user=user, track_id__in=ids)
    }
    tracks = []
    for one in positions:
        record = records.get(one.track_id)
        tracks.append(
            {
                "mbid": one.track.mbid,
                "title": one.track.title,
                "length": one.track.length_ms,
                "disc": one.disc,
                "number": one.number,
                "artists": shelf.artists(credited.get(one.track_id, ())),
                "score": _score(record.score) if record else None,
                "favorite": bool(record and record.favorite),
                "kept": bool(record and record.kept),
            },
        )
    average = TrackEntry.objects.filter(
        user=user,
        track_id__in=ids,
        score__isnull=False,
    ).aggregate(score=Avg("score"), count=Count("id"))
    credits_of_album = shelf.credits_of(album_id=album.id)
    by_same = MusicAlbum.objects.filter(
        credits__artist__mbid__in=[
            mbid
            for mbid, _, _ in credits_of_album.get(album.id, ())
            if mbid != musicbrainz.VARIOUS_ARTISTS
        ],
    ).exclude(pk=album.pk)
    return {
        "mbid": album.mbid,
        "title": album.title,
        "kind": album.kind,
        "released": album.released,
        "image": _image(album),
        "colors": _colors(album),
        "artists": shelf.artists(credits_of_album.get(album.id, ())),
        "entry": entry,
        "edition": edition,
        "editions": album.editions,
        "tracks": tracks,
        "track_average": (
            {"score": float(average["score"]), "count": average["count"]}
            if average["count"]
            else None
        ),
        "others": _cards(user, list(by_same.distinct())),
    }


def artist_page(user, artist):
    """Return everything the page of a stored artist shows."""
    albums = MusicAlbum.objects.filter(credits__artist=artist).distinct()
    return {
        "mbid": artist.mbid,
        "name": artist.name,
        "kind": artist.kind,
        "albums": _cards(user, list(albums)),
    }


def track_page(user, track):
    """Return everything the page of a stored track shows."""
    albums = list(MusicAlbum.objects.filter(positions__track=track).distinct())
    if track.album and track.album not in albums:
        albums.append(track.album)
    record = TrackEntry.objects.filter(user=user, track=track).first()
    extra = TrackExtra.objects.filter(user=user, track=track).first()
    mine = next((one for one in shelf.songs(user) if one.track_id == track.id), None)
    home = track.album
    if mine and mine.album:
        home = next((one for one in albums if one.mbid == mine.album[0]), home)
    place = home.positions.filter(track=track).first() if home else None
    credited = shelf.credits_of(track_id=track.id)
    return {
        "mbid": track.mbid,
        "title": track.title,
        "length": track.length_ms,
        "artists": shelf.artists(credited.get(track.id, ())),
        "album": _cards(user, [home])[0] if home else None,
        "colors": _colors(home) if home else None,
        "disc": place.disc if place else None,
        "number": place.number if place else None,
        "albums": _cards(user, albums),
        "score": _score(record.score) if record else None,
        "favorite": bool(record and record.favorite),
        "kept": bool(record and record.kept),
        "in_library": mine is not None,
        "video": (extra.youtube_id or None) if extra else None,
    }


def search_albums(user, query):
    """Return the albums of a search, marking those already in the library."""
    found = musicbrainz.ask(musicbrainz.search_albums, query)
    entries = dict(
        AlbumEntry.objects.filter(
            user=user,
            album__mbid__in=[one["mbid"] for one in found],
        ).values_list("album__mbid", "status"),
    )
    return [
        {
            "mbid": one["mbid"],
            "title": one["title"],
            "kind": one["kind"],
            "released": one["released"],
            "image": one["image"],
            "artists": _named(one["credits"]),
            "status": entries.get(one["mbid"]),
            "score": None,
        }
        for one in found
    ]


def search_artists(user, query):
    """Return the artists of a search, marking those with something in the library."""
    found = musicbrainz.ask(musicbrainz.search_artists, query)
    ids = [one["mbid"] for one in found]
    mine = set(
        MusicCredit.objects.filter(
            artist__mbid__in=ids,
            album__entries__user=user,
        ).values_list("artist__mbid", flat=True),
    ) | set(
        MusicCredit.objects.filter(
            artist__mbid__in=ids,
            track__entries__user=user,
        ).values_list("artist__mbid", flat=True),
    )
    return [one | {"in_library": one["mbid"] in mine} for one in found]


def search_tracks(user, query):
    """Return the songs of a search, marking those already in the library."""
    found = musicbrainz.ask(musicbrainz.search_tracks, query)
    mine = {song.mbid for song in shelf.songs(user)} if found else set()
    return [
        {
            "mbid": one["mbid"],
            "title": one["title"],
            "length": one["length"],
            "artists": _named(one["credits"]),
            "album": (
                {
                    name: one["album"][name]
                    for name in ("mbid", "title", "released", "image")
                }
                if one["album"]
                else None
            ),
            "in_library": one["mbid"] in mine,
        }
        for one in found
    ]


def _named(credited):
    return [
        {"mbid": one["artist"], "name": one["name"], "joined": one["joined"]}
        for one in credited
    ]
