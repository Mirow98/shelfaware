"""The library in the CSV Letterboxd imports: films only.

`tmdbID` names each film without guessing. Watched films and the watchlist are
two files, as Letterboxd imports them in different places.
"""

import csv
import io
from collections import Counter
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal

from django.utils import timezone

from app.models import Anime, MediaTypes, Movie, Sources, Status
from integrations.webhooks import anime_mappings
from shelfaware.letterboxd import SERVICE, extras
from shelfaware.models import (
    ItemInfo,
    LetterboxdFilm,
    StreamingTitle,
    TaggedItem,
)

# Letterboxd refuses files above this; a little under, to be sure.
MAX_BYTES = 1_000_000
# More films than this on one day are worth a warning.
CROWDED = 10


@dataclass
class Film:
    """One film of the library, ready to be written."""

    tmdb_id: str
    title: str
    year: int | None = None
    score: Decimal | None = None
    days: list = field(default_factory=list)
    tags: list = field(default_factory=list)
    note: str = ""


@dataclass
class Library:
    """What goes to Letterboxd and what stays."""

    watched: list
    watchlist: list
    # Anime with no id of a film: series, or films the mapping does not know.
    left_anime: int = 0
    # Added by hand: there is nothing to name them by.
    left_manual: int = 0


def _films_of_anime():
    """Return the TMDB id of the film of each anime that has one."""
    found = {}
    for source, targets in anime_mappings.fetch_mapping_data().items():
        if not source.startswith("tmdb_movie:"):
            continue
        for target in targets:
            mal_id = anime_mappings._parse_mal_descriptor(target)
            if mal_id is not None:
                found.setdefault(str(mal_id), source.split(":")[1])
    return found


def _groups(user):
    """Return the entries of each film, by TMDB id, and what has no id."""
    groups, left_anime, left_manual = {}, set(), set()
    for entry in Movie.objects.filter(user=user).select_related("item"):
        if entry.item.source != Sources.TMDB.value:
            left_manual.add(entry.item_id)
            continue
        groups.setdefault(entry.item.media_id, []).append(entry)
    anime = list(Anime.objects.filter(user=user).select_related("item"))
    films = _films_of_anime() if anime else {}
    for entry in anime:
        tmdb_id = films.get(entry.item.media_id)
        if entry.item.source != Sources.MAL.value or not tmdb_id:
            left_anime.add(entry.item_id)
            continue
        groups.setdefault(tmdb_id, []).append(entry)
    return groups, len(left_anime), len(left_manual)


def _marked(user):
    """Return the day each film was only marked, as the last import told."""
    rows = LetterboxdFilm.objects.filter(
        title__user=user,
        title__service=SERVICE,
        marked__isnull=False,
    )
    return dict(rows.values_list("title__media_id", "marked"))


def _matched_years(user):
    """Return the year of each film the imports recognised, by TMDB id."""
    rows = StreamingTitle.objects.filter(
        user=user,
        source=Sources.TMDB.value,
        media_type=MediaTypes.MOVIE.value,
        matched_year__isnull=False,
    )
    return dict(rows.values_list("media_id", "matched_year"))


def _film(tmdb_id, entries, years, tags, marked):
    entries.sort(key=lambda one: (one.created_at, one.pk), reverse=True)
    item = entries[0].item
    scores = [one.score for one in entries if one.score is not None]
    days = {
        timezone.localdate(one.end_date)
        for one in entries
        if one.end_date and not extras.of_marking(one.end_date, marked)
    }
    return Film(
        tmdb_id,
        item.title,
        year=years.get(item.pk) or years.get(tmdb_id),
        score=scores[0] if scores else None,
        days=sorted(days),
        tags=tags.get(item.pk, []),
        note=next((one.notes for one in entries if one.notes), ""),
    )


def library(user):
    """Read what the user has of films."""
    groups, left_anime, left_manual = _groups(user)
    items = [one.item_id for entries in groups.values() for one in entries]
    # By item (an int) when the library knows it, else by TMDB id (a str).
    years = _matched_years(user) | dict(
        ItemInfo.objects.filter(item_id__in=items).values_list("item_id", "year"),
    )
    tags = {}
    for item_id, name in (
        TaggedItem.objects.filter(tag__user=user, item_id__in=items)
        .order_by("tag__name")
        .values_list("item_id", "tag__name")
    ):
        tags.setdefault(item_id, []).append(name)
    marked = _marked(user)

    found = Library([], [], left_anime, left_manual)
    for tmdb_id, entries in groups.items():
        watched = [one for one in entries if one.status == Status.COMPLETED.value]
        if watched:
            film = _film(tmdb_id, watched, years, tags, marked.get(tmdb_id))
            found.watched.append(film)
        elif any(one.status == Status.PLANNING.value for one in entries):
            film = _film(tmdb_id, list(entries), years, tags, None)
            found.watchlist.append(film)
    for films in (found.watched, found.watchlist):
        films.sort(key=lambda one: (one.title.casefold(), one.tmdb_id))
    return found


def crowded(films):
    """Return the days with many films, which would fill the diary."""
    counts = Counter(day for film in films for day in film.days)
    return sorted(
        ((day, count) for day, count in counts.items() if count > CROWDED),
        key=lambda one: (-one[1], one[0]),
    )


def _stars(score):
    """Turn 1 to 10 into 0.5 to 5 stars, to the nearest half."""
    if score is None:
        return ""
    halves = int(Decimal(score).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    return f"{halves / 2:g}" if halves else ""


def _rows(film, *, dates, tags, notes):
    """Return the rows of a film: one per viewing when dates go."""
    base = {
        "tmdbID": film.tmdb_id,
        "Title": film.title,
        "Year": film.year or "",
        "Rating": _stars(film.score),
    }
    days = film.days if dates else []
    rows = []
    for position, day in enumerate(days or [None]):
        row = dict(base)
        if dates:
            row["WatchedDate"] = day.isoformat() if day else ""
            row["Rewatch"] = "Yes" if position else ""
        if tags:
            # Letterboxd keeps tags only in diary entries.
            row["Tags"] = ", ".join(film.tags) if day else ""
        if notes:
            # Once, on the latest viewing.
            row["Review"] = film.note if position == max(len(days) - 1, 0) else ""
        rows.append(row)
    return rows


def _line(values):
    out = io.StringIO()
    csv.writer(out).writerow(values)
    return out.getvalue()


def _parts(columns, rows):
    """Return the CSV in pieces Letterboxd takes, each with the header."""
    header = _line(columns)
    parts, lines, size = [], [], len(header.encode())
    for row in rows:
        line = _line([row.get(column, "") for column in columns])
        length = len(line.encode())
        if lines and size + length > MAX_BYTES:
            parts.append(header + "".join(lines))
            lines, size = [], len(header.encode())
        lines.append(line)
        size += length
    if lines:
        parts.append(header + "".join(lines))
    return parts


def watched_files(films, *, dates=False, tags=False, notes=False):
    """Return the files of the watched films."""
    columns = ["tmdbID", "Title", "Year", "Rating"]
    if dates:
        columns += ["WatchedDate", "Rewatch"]
    # Without a date there is no diary entry to hold them.
    tags = tags and dates
    if tags:
        columns.append("Tags")
    if notes:
        columns.append("Review")
    rows = [
        row
        for film in films
        for row in _rows(film, dates=dates, tags=tags, notes=notes)
    ]
    return _parts(columns, rows)


def watchlist_files(films):
    """Return the files of the films to watch."""
    rows = [
        {"tmdbID": film.tmdb_id, "Title": film.title, "Year": film.year or ""}
        for film in films
    ]
    return _parts(["tmdbID", "Title", "Year"], rows)
