"""What the pages of music show: an album, an artist, a track and a search."""

from django.db.models import Count, F, Max

from shelfaware.models import (
    AlbumEntry,
    MusicAlbum,
    MusicCredit,
    MusicPosition,
    TrackEntry,
    TrackExtra,
    TrackTag,
)
from shelfaware.music import musicbrainz, shelf
from shelfaware.music.records import HEARD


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


def tallies(user, albums):
    """Return {album ID: (songs heard, songs, mean score, songs scored)}.

    Of the edition the user chose. An album whose tracks were never fetched is not
    there.
    """
    chosen = {album.id: album.edition for album in albums}
    of_theirs = AlbumEntry.objects.filter(user=user, album_id__in=chosen)
    chosen |= dict(
        of_theirs.exclude(edition="").values_list("album_id", "edition"),
    )
    songs = {}
    rows = MusicPosition.objects.filter(album_id__in=chosen)
    for album_id, edition, track_id in rows.values_list(
        "album_id",
        "edition",
        "track_id",
    ):
        if edition == chosen[album_id]:
            songs.setdefault(album_id, set()).add(track_id)
    mine = {
        track_id: (status, score)
        for track_id, status, score in TrackEntry.objects.filter(
            user=user,
            track__positions__album_id__in=chosen,
        ).values_list("track_id", "status", "score")
    }
    found = {}
    for album_id, tracks in songs.items():
        said = [mine[one] for one in tracks if one in mine]
        scores = [score for _, score in said if score is not None]
        found[album_id] = (
            sum(status == HEARD for status, _ in said),
            len(tracks),
            float(sum(scores) / len(scores)) if scores else None,
            len(scores),
        )
    return found


def _tallied(tally):
    """Describe what was heard and scored of an album."""
    heard, total, score, scored = tally or (0, None, None, 0)
    return {"heard": heard, "total": total, "score": score, "scored": scored}


def _card(album, credited, tally):
    """Describe an album in a row of albums."""
    return {
        "mbid": album.mbid,
        "title": album.title,
        "kind": album.kind,
        "released": album.released,
        "image": _image(album),
        "artists": shelf.artists(credited.get(album.id, ())),
        **_tallied(tally),
    }


def _cards(user, albums):
    """Describe albums, newest first, with what the user heard of each."""
    credited = shelf.credits_of(album_id__in=[album.id for album in albums])
    counted = tallies(user, albums)
    ordered = sorted(albums, key=lambda album: album.released, reverse=True)
    return [_card(album, credited, counted.get(album.id)) for album in ordered]


def listed(user, album):
    """Return the tracks of the edition the user sees, each once."""
    entry = AlbumEntry.objects.filter(user=user, album=album).first()
    edition = (entry and entry.edition) or album.edition
    rows = album.positions.filter(edition=edition).select_related("track")
    return list(dict.fromkeys(one.track for one in rows))


def album_page(user, album):
    """Return everything the page of a stored album shows."""
    entry = AlbumEntry.objects.filter(user=user, album=album).first()
    edition = (entry and entry.edition) or album.edition
    positions = list(
        album.positions.filter(edition=edition).select_related("track"),
    )
    ids = [one.track_id for one in positions]
    credited = shelf.credits_of(track_id__in=ids)
    records = {
        one.track_id: one
        for one in TrackEntry.objects.filter(
            user=user,
            track_id__in=ids,
        ).annotate(times=Count("hearings"), latest=Max("hearings__heard_at"))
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
                "status": record.status if record else None,
                "times": record.times if record else 0,
                "heard_at": record.latest if record else None,
                "score": _score(record.score) if record else None,
                "favorite": bool(record and record.favorite),
            },
        )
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
        "favorite": bool(entry and entry.favorite),
        **_tallied(tallies(user, [album]).get(album.id)),
        "edition": edition,
        "editions": album.editions,
        "tracks": tracks,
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


def _hearings(entry):
    """Return the times a song was heard, the last day first, the unknown last."""
    return [
        {"id": one.id, "heard_at": one.heard_at}
        for one in entry.hearings.order_by(F("heard_at").desc(nulls_last=True), "-id")
    ]


def track_page(user, track):
    """Return everything the page of a stored track shows."""
    albums = list(MusicAlbum.objects.filter(positions__track=track).distinct())
    home = track.album
    if home and home not in albums:
        albums.append(home)
    record = TrackEntry.objects.filter(user=user, track=track).first()
    extra = TrackExtra.objects.filter(user=user, track=track).first()
    tags = TrackTag.objects.filter(tag__user=user, track=track)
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
        "status": record.status if record else None,
        "score": _score(record.score) if record else None,
        "favorite": bool(record and record.favorite),
        "note": record.note if record else "",
        "tags": list(tags.order_by("tag__key").values_list("tag__name", flat=True)),
        "hearings": _hearings(record) if record else [],
        "video": (extra.youtube_id or None) if extra else None,
        "lyrics_shift": extra.lyrics_shift if extra else 0,
    }


def search_albums(user, query):
    """Return the albums of a search, with what was heard of those stored."""
    found = musicbrainz.ask(musicbrainz.search_albums, query)
    stored = MusicAlbum.objects.filter(mbid__in=[one["mbid"] for one in found])
    ids = {album.mbid: album.id for album in stored}
    counted = tallies(user, list(stored))
    return [
        {
            "mbid": one["mbid"],
            "title": one["title"],
            "kind": one["kind"],
            "released": one["released"],
            "image": one["image"],
            "artists": _named(one["credits"]),
            **_tallied(counted.get(ids.get(one["mbid"]))),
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
            album__entries__favorite=True,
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
    mine = set(
        TrackEntry.objects.filter(
            user=user,
            track__mbid__in=[one["mbid"] for one in found],
        ).values_list("track__mbid", flat=True),
    )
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
