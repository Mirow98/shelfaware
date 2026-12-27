"""The songs of a user's library, and the search over them.

A song is in the library when it has a record of its own: to hear, or heard. Its
album says nothing about that.
"""

import re
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

from django.db.models import Case, Count, F, Max, When

from shelfaware.models import (
    MusicCredit,
    MusicPosition,
    MusicPreference,
    TrackEntry,
    TrackHearing,
    TrackTag,
)
from shelfaware.text import fold

FIELDS = ("title", "artist", "album")
# Shorter words match only as written: one mistake would match too much.
MISTAKE_FROM = 4
TWO_MISTAKES_FROM = 8


def shown(user):
    """Tell whether the user wants music at all."""
    return not MusicPreference.objects.filter(user=user, hidden=True).exists()


def set_shown(user, *, wanted):
    """Show or hide music for a user."""
    MusicPreference.objects.update_or_create(
        user=user,
        defaults={"hidden": not wanted},
    )


@dataclass(frozen=True)
class Song:
    """What is needed to list, filter and search one song."""

    track_id: int
    mbid: str
    title: str
    # ((artist ID, name, joining words), ...)
    artists: tuple
    # The album it is shown with: (ID, title, cover), or None.
    album: tuple | None
    # The titles of every stored album it is on.
    albums: tuple
    disc: int
    number: int
    status: str
    score: Decimal | None
    favorite: bool
    # The tags, folded.
    tags: frozenset
    added_at: datetime
    changed_at: datetime
    # How many times it was heard, and the last day known.
    times: int
    finished: datetime | None

    @property
    def artist_text(self):
        """Return the artists as one line."""
        return "".join(name + joined for _, name, joined in self.artists)


def credits_of(**where):
    """Return ((artist ID, name, joining words), ...) by album or track ID."""
    found = {}
    rows = MusicCredit.objects.filter(**where).order_by("position")
    for album_id, track_id, artist, name, joined in rows.values_list(
        "album_id",
        "track_id",
        "artist__mbid",
        "name",
        "joined",
    ):
        found.setdefault(track_id or album_id, []).append((artist, name, joined))
    return {key: tuple(value) for key, value in found.items()}


def songs(user):
    """Return every song of the user's library."""
    entries = list(
        TrackEntry.objects.filter(user=user).select_related("track__album"),
    )
    heard = {
        entry_id: (times, latest)
        for entry_id, times, latest in TrackHearing.objects.filter(entry__user=user)
        .values("entry_id")
        .annotate(times=Count("id"), latest=Max("heard_at"))
        .values_list("entry_id", "times", "latest")
    }
    tags = {}
    for track_id, key in TrackTag.objects.filter(tag__user=user).values_list(
        "track_id",
        "tag__key",
    ):
        tags.setdefault(track_id, set()).add(key)
    # Every album it is on, and its place on the one it is shown with.
    albums, places = {}, {}
    on_albums = MusicPosition.objects.filter(track__entries__user=user)
    for track_id, home, album_id, title, disc, number in on_albums.order_by(
        # The standard edition is read last, so its place is the one that stays.
        Case(When(edition=F("album__edition"), then=1), default=0),
    ).values_list(
        "track_id",
        "track__album_id",
        "album_id",
        "album__title",
        "disc",
        "number",
    ):
        albums.setdefault(track_id, {})[album_id] = title
        if album_id == home:
            places[track_id] = (disc, number)
    of_tracks = credits_of(track__entries__user=user)

    result = []
    for entry in entries:
        track = entry.track
        album = track.album
        times, latest = heard.get(entry.id, (0, None))
        disc, number = places.get(track.id, (0, 0))
        result.append(
            Song(
                track_id=track.id,
                mbid=track.mbid,
                title=track.title,
                artists=of_tracks.get(track.id, ()),
                album=(album.mbid, album.title, album.image) if album else None,
                albums=tuple(albums.get(track.id, {}).values())
                or ((album.title,) if album else ()),
                disc=disc,
                number=number,
                status=entry.status,
                score=entry.score,
                favorite=entry.favorite,
                tags=frozenset(tags.get(track.id, ())),
                added_at=entry.created_at,
                changed_at=entry.changed_at,
                times=times,
                finished=latest,
            ),
        )
    return result


def in_album_order(found):
    """Sort songs by the last added; the ones added at once, by album and place."""
    return sorted(
        found,
        key=lambda song: (
            -song.added_at.timestamp(),
            fold(song.album[1]) if song.album else "",
            song.disc,
            song.number,
            fold(song.title),
        ),
    )


# --- Search -------------------------------------------------------------------


def words(text):
    """Return the words of a text without case, accents or punctuation."""
    return re.findall(r"[^\W_]+", fold(text))


def _close(term, word):
    """Tell whether a typed word means this one, or its beginning."""
    if term in word:
        return True
    if len(term) < MISTAKE_FROM:
        return False
    allowed = 2 if len(term) >= TWO_MISTAKES_FROM else 1
    if len(word) < len(term) - allowed:
        return False
    # Edit distance between the term and every beginning of the word.
    row = list(range(len(word) + 1))
    for i, typed in enumerate(term, start=1):
        previous, row = row, [i]
        for j, letter in enumerate(word, start=1):
            row.append(
                min(
                    previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (typed != letter)
                ),
            )
        if min(row) > allowed:
            return False
    return min(row) <= allowed


def search(found, text):
    """Return (song, fields that matched) for the songs with every word typed.

    Songs matched by their title come first, then whole albums in track order.
    """
    terms = words(text)
    if not terms:
        return [(song, ()) for song in found]
    split = [
        (
            song,
            [
                words(song.title),
                words(song.artist_text),
                words(" ".join(song.albums)),
            ],
        )
        for song in found
    ]
    # Each word of the library is compared once, however many songs have it.
    vocabulary = {word for _, fields in split for field in fields for word in field}
    hits = {term: {word for word in vocabulary if _close(term, word)} for term in terms}
    matched = []
    for song, fields in split:
        by_field = [
            {term for term in terms if not hits[term].isdisjoint(field)}
            for field in fields
        ]
        if set().union(*by_field) == set(terms):
            # "Noite de Cais" is the album: the "de" in a title says nothing.
            names = tuple(
                name
                for name, found_in in zip(FIELDS, by_field, strict=True)
                if found_in and not any(found_in < other for other in by_field)
            )
            matched.append((song, names))
    matched.sort(
        key=lambda pair: (
            "title" not in pair[1],
            fold(pair[0].album[1]) if pair[0].album else "",
            pair[0].disc,
            pair[0].number,
        ),
    )
    return matched


def described(song, matched=()):
    """Describe a song the way the front shows it."""
    album = None
    if song.album:
        album = {"mbid": song.album[0], "title": song.album[1]}
    return {
        "mbid": song.mbid,
        "title": song.title,
        "artists": artists(song.artists),
        "album": album,
        "image": (song.album[2] or None) if song.album else None,
        "score": None if song.score is None else float(song.score),
        "favorite": song.favorite,
        "status": song.status,
        "times": song.times,
        "heard_at": song.finished,
        "matched": list(matched),
    }


def artists(credited):
    """Describe credits the way the front shows them."""
    return [
        {"mbid": mbid, "name": name, "joined": joined}
        for mbid, name, joined in credited
    ]


def page(user, *, q="", status=(), favorite=False, scored=False, offset=0, limit=40):
    """Return one page of the music library."""
    everything = songs(user)
    wanted = set(status)
    kept = [
        song
        for song in everything
        if (not wanted or song.status in wanted)
        and (not favorite or song.favorite)
        and (not scored or song.score is not None)
    ]
    matched = search(kept if words(q) else in_album_order(kept), q)
    end = offset + limit
    return {
        "results": [described(song, names) for song, names in matched[offset:end]],
        "total": len(matched),
        "library_total": len(everything),
        "next_offset": end if end < len(matched) else None,
    }


def among_titles(user):
    """Return the songs that go with the other titles: the hearted and the scored.

    Whole albums and imports would bury films and series under every song they have.
    """
    if not shown(user):
        return []
    return [song for song in songs(user) if song.favorite or song.score is not None]


def filtered(found, filters):
    """Return the songs that pass the filters of the library of all media."""
    # What only films, series or games have.
    of_titles = (
        "genres",
        "platforms",
        "studios",
        "developers",
        "publishers",
        "played_on",
        "steam",
        "year_from",
        "year_to",
        "list",
    )
    if any(filters.get(name) for name in of_titles):
        return []
    statuses = set(filters.get("status") or ())
    minimum = filters.get("min_score")
    tags = {fold(name) for name in filters.get("tags") or ()}
    kept = [
        song
        for song in found
        if (not statuses or song.status in statuses)
        and (minimum is None or (song.score is not None and song.score >= minimum))
        and (not filters.get("finished") or song.finished is not None)
        and (not filters.get("unrated") or song.score is None)
        and (not filters.get("favorite") or song.favorite)
        and tags <= song.tags
    ]
    q = filters.get("q", "")
    return [song for song, _ in search(kept, q)] if words(q) else kept


def anything(user):
    """Tell whether the user has any song at all."""
    return TrackEntry.objects.filter(user=user).exists()
