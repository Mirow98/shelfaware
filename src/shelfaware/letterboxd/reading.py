"""Reading the zip Letterboxd exports.

Only the six files in use are opened, in memory and by their exact names: the
profile, with the e-mail address, and what was deleted are never read.
"""

import csv
import io
import zipfile
import zlib
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation

from django.utils import timezone

MAX_BYTES = 10 * 1024 * 1024
MAX_UNPACKED = 20 * 1024 * 1024
MAX_ROWS = 50_000
# The first moving pictures: a diary date before them is a mistake.
OLDEST = date(1888, 1, 1)
WATCHED = "watched.csv"
FILES = (
    WATCHED,
    "diary.csv",
    "ratings.csv",
    "watchlist.csv",
    "likes/films.csv",
    "reviews.csv",
)
NOTE_LENGTH = 20_000


class BadFileError(Exception):
    """The file cannot be read; `reason` says why."""

    def __init__(self, reason):
        """Keep the reason, a short code."""
        super().__init__(reason)
        self.reason = reason


@dataclass
class Film:
    """One film, with everything the files say of it."""

    name: str
    year: int | None
    watched: bool = False
    watchlist: bool = False
    liked: bool = False
    marked: date | None = None
    rating: Decimal | None = None
    note: str = ""
    viewings: set = field(default_factory=set)

    @property
    def unconfirmed(self):
        """Return the day of marking, unless the diary has a viewing then."""
        if not self.marked:
            return None
        near = any(abs((one - self.marked).days) <= 1 for one in self.viewings)
        return None if near else self.marked


def _day(text):
    try:
        found = date.fromisoformat((text or "").strip())
    except ValueError:
        return None
    if OLDEST <= found <= timezone.localdate() + timedelta(days=1):
        return found
    return None


def _rating(text):
    try:
        found = Decimal((text or "").strip())
    except InvalidOperation:
        return None
    if found.is_finite() and Decimal("0.5") <= found <= 5:  # noqa: PLR2004
        return found.quantize(Decimal("0.1"))
    return None


def _tables(content):
    """Return the text of the files in use, never more than the limit."""
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            names = set(archive.namelist())
            if WATCHED not in names:
                reason = "format"
                raise BadFileError(reason)
            found, left = {}, MAX_UNPACKED
            for name in FILES:
                if name not in names:
                    continue
                # The size the zip declares may be false: count what comes out.
                with archive.open(name) as one:
                    data = one.read(left + 1)
                left -= len(data)
                if left < 0:
                    reason = "too_large"
                    raise BadFileError(reason)
                found[name] = data.decode("utf-8-sig")
    except (
        zipfile.BadZipFile,
        zlib.error,
        NotImplementedError,
        RuntimeError,  # a zip with a password
        UnicodeDecodeError,
    ) as error:
        reason = "format"
        raise BadFileError(reason) from error
    return found


def _rows(tables):
    """Yield (file, row) of every file, in the order of FILES."""
    count = 0
    for name in FILES:
        if name not in tables:
            continue
        reader = csv.DictReader(io.StringIO(tables[name], newline=""))
        try:
            if not {"Name", "Year", "Date"} <= set(reader.fieldnames or ()):
                reason = "format"
                raise BadFileError(reason)
            for row in reader:
                count += 1
                if count > MAX_ROWS:
                    reason = "too_many_rows"
                    raise BadFileError(reason)
                yield name, row
        except csv.Error as error:
            reason = "format"
            raise BadFileError(reason) from error


def _take(film, name, row):
    """Add to a film what one row of one file says."""
    if name == WATCHED:
        film.watched = True
        film.marked = _day(row.get("Date"))
    elif name in ("diary.csv", "reviews.csv"):
        film.watched = True
        day = _day(row.get("Watched Date"))
        if day:
            film.viewings.add(day)
    if name in ("diary.csv", "ratings.csv", "reviews.csv"):
        # ratings.csv, the current one, comes after the diary.
        film.rating = _rating(row.get("Rating")) or film.rating
    if name == "watchlist.csv":
        film.watchlist = True
    if name == "likes/films.csv":
        film.liked = True


def read(content):
    """Return the films of the export, joined by name and year."""
    films = {}
    reviewed = {}
    for name, row in _rows(_tables(content)):
        title = " ".join((row.get("Name") or "").replace("\0", "").split())[:500]
        if not title:
            continue
        year = (row.get("Year") or "").strip()
        year = int(year) if year.isdecimal() and len(year) == 4 else None  # noqa: PLR2004
        film = films.setdefault((title, year), Film(title, year))
        _take(film, name, row)
        text = (row.get("Review") or "").replace("\0", "").strip()
        written = row.get("Date") or ""
        if text and written >= reviewed.get((title, year), ""):
            reviewed[title, year] = written
            film.note = text[:NOTE_LENGTH]
    for film in films.values():
        # A film can be on both: what was watched is not "to watch".
        film.watchlist = film.watchlist and not film.watched
    found = [one for one in films.values() if one.watched or one.watchlist]
    if not found:
        reason = "empty"
        raise BadFileError(reason)
    return found
