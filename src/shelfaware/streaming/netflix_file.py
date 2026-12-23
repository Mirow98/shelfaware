"""Reading the history files Netflix offers, into the viewings of the intake.

Two files are read: the quick one of a profile (title and day) and the
`ViewingActivity.csv` of the personal data, which has every profile, with the
moment and how long was watched. The file is read and thrown away.
"""

import csv
import io
import re
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta

from shelfaware.streaming import names

MAX_BYTES = 10 * 1024 * 1024
MAX_ROWS = 50_000
MAX_EXAMPLES = 10
# Pieces of one viewing: the same item again this soon.
PIECES_WITHIN = timedelta(days=2)
DAYS_IN_A_MONTH = 12
TWO_DIGITS = 2
# The columns, as they may be written, in lower case.
TITLE = ("title", "título", "titulo")
DATE = ("date", "data")
PROFILE = ("profile name",)
START = ("start time",)
DURATION = ("duration",)
SUPPLEMENTAL = ("supplemental video type",)

# A segment that names a season, compared after names.key().
SEASON = re.compile(
    r"(?:temporada|season|parte|part|volume|livro|book) \d+\b.*"
    r"|minisserie|miniserie|limited series",
)
EPISODE_SUFFIX = re.compile(r"\s*\((?:Episode|Epis[oó]dio) \d+\)$")
LANGUAGES = {
    "pt-BR": re.compile(r"\b(?:temporada|minisserie|episodio|parte|capitulo)\b"),
    "en-US": re.compile(r"\b(?:season|limited series|episode|part|chapter)\b"),
}


class BadFileError(Exception):
    """A file that cannot be imported; nothing of it is stored."""

    def __init__(self, reason):
        """Keep the reason, a short code the front translates."""
        super().__init__(reason)
        self.reason = reason


class ChoiceNeededError(Exception):
    """Something only the user knows: the file has to be sent again with it."""

    def __init__(self, what, options):
        """Keep what is asked and what there is to choose from."""
        super().__init__(what)
        self.what = what
        self.options = options


@dataclass
class Reading:
    """What was read of a file."""

    entries: list = field(default_factory=list)
    language: str = ""
    unreadable: int = 0
    # Line numbers of the first rows that could not be read.
    examples: list = field(default_factory=list)

    def skip(self, line):
        """Count a row that could not be read."""
        self.unreadable += 1
        if len(self.examples) < MAX_EXAMPLES:
            self.examples.append(line)


def _text(data):
    if data.startswith(b"PK"):
        reason = "zip"
        raise BadFileError(reason)
    if len(data) > MAX_BYTES:
        reason = "too_large"
        raise BadFileError(reason)
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        encodings = ("utf-16",)
    else:
        # A file saved again by a spreadsheet may no longer be UTF-8.
        encodings = ("utf-8-sig", "cp1252")
    for encoding in encodings:
        try:
            text = data.decode(encoding)
        except UnicodeDecodeError:
            continue
        if "\x00" not in text:
            return text
    reason = "format"
    raise BadFileError(reason)


def _column(header, wanted):
    return next((header.index(name) for name in wanted if name in header), None)


def _rows(text):
    """Return the header in lower case and the rows with their line numbers."""
    if not text.strip():
        reason = "empty"
        raise BadFileError(reason)
    first = text.lstrip().split("\n", 1)[0]
    delimiter = max((",", ";", "\t"), key=first.count)
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    try:
        header = [name.strip().lower() for name in next(reader)]
        rows = []
        for row in reader:
            if not any(cell.strip() for cell in row):
                continue
            rows.append((reader.line_num, row))
            if len(rows) > MAX_ROWS:
                reason = "too_many_rows"
                raise BadFileError(reason)
    except csv.Error as error:
        reason = "format"
        raise BadFileError(reason) from error
    return header, rows


# --- Names -------------------------------------------------------------------


def _split(title):
    return [part.strip() for part in EPISODE_SUFFIX.sub("", title).split(": ")]


def _label_at(parts):
    """Return where the season segment is: between a series and an episode."""
    for index in range(1, len(parts) - 1):
        if SEASON.fullmatch(names.key(parts[index])):
            return index
    return None


class _Names:
    """Tell movies from episodes, with the help of the other rows."""

    def __init__(self, titles):
        split = [_split(title) for title in set(titles)]
        # Series that show a season somewhere in the file.
        self.series = set()
        # "Series: Season name" seen with more than one episode.
        episodes = {}
        for parts in split:
            index = _label_at(parts)
            if index:
                self.series.add(names.key(": ".join(parts[:index])))
            elif len(parts) >= len(("series", "season", "episode")):
                where = names.key(parts[0]), names.key(parts[1])
                episodes.setdefault(where, set()).add(": ".join(parts[2:]))
        self.named_seasons = {
            where for where, found in episodes.items() if len(found) > 1
        }

    def read(self, title):
        """Return the fields of a viewing that its name tells."""
        parts = _split(title)
        index = _label_at(parts)
        if index:
            return self._episode(parts[:index], parts[index], parts[index + 1 :])
        if len(parts) > 1:
            if names.key(parts[0]) in self.series:
                return self._episode(parts[:1], "", parts[1:])
            if (names.key(parts[0]), names.key(parts[1])) in self.named_seasons:
                return self._episode(parts[:1], parts[1], parts[2:])
            # "Mission: Impossible" or a series and its episode: ask TMDB.
            return {"kind": "unknown", "title": ": ".join(parts)}
        return {"kind": "movie", "title": parts[0]}

    @staticmethod
    def _episode(series, season_name, episode):
        return {
            "kind": "episode",
            "title": ": ".join(series),
            "season_name": season_name,
            "episode_name": ": ".join(episode),
        }


def _language(titles):
    """Guess the language of the account from the labels of seasons and episodes."""
    counts = dict.fromkeys(LANGUAGES, 0)
    for title in titles:
        parts = _split(title)
        for part in parts[1:]:
            key = names.key(part)
            for language, pattern in LANGUAGES.items():
                counts[language] += bool(pattern.search(key))
    best = max(counts, key=counts.get)
    return best if counts[best] else ""


# --- The quick file ----------------------------------------------------------


def _numbers(text):
    """Return the three numbers of a date, or None."""
    parts = re.split(r"[/.\-]", text.strip())
    if len(parts) != len(("day", "month", "year")):
        return None
    if not all(part.isdigit() for part in parts):
        return None
    return parts


def _date(parts, order):
    """Read the parts of a date as "dmy" or "mdy"; a leading year is ISO."""
    if len(parts[0]) > TWO_DIGITS:
        year, month, day = (int(part) for part in parts)
    else:
        first, second, year = (int(part) for part in parts)
        day, month = (first, second) if order == "dmy" else (second, first)
        if len(parts[2]) <= TWO_DIGITS:
            year += 2000
    try:
        return date(year, month, day)
    except ValueError:
        return None


def _order(dates, chosen):
    """Tell whether the file writes the day or the month first, or ask."""
    short = [parts for parts in dates if len(parts[0]) <= TWO_DIGITS]
    day_first = any(int(parts[0]) > DAYS_IN_A_MONTH for parts in short)
    month_first = any(int(parts[1]) > DAYS_IN_A_MONTH for parts in short)
    if day_first != month_first:
        return "dmy" if day_first else "mdy"
    if day_first and month_first:
        reason = "format"
        raise BadFileError(reason)
    if chosen in ("dmy", "mdy") or not short:
        return chosen or "dmy"
    examples = ["/".join(parts) for parts in short[:3]]
    what = "date_order"
    raise ChoiceNeededError(what, _written_out(examples))


def _written_out(examples):
    """Show what the first dates would be either way, for the user to choose."""
    return [
        {
            "value": order,
            "examples": [
                {"written": text, "date": str(_date(_numbers(text), order) or "")}
                for text in examples
            ],
        }
        for order in ("dmy", "mdy")
    ]


def _quick(header, rows, date_order):
    title_at, date_at = _column(header, TITLE), _column(header, DATE)
    reading = Reading()
    found = []
    for line, row in rows:
        title = row[title_at].strip() if title_at < len(row) else ""
        parts = _numbers(row[date_at]) if date_at < len(row) else None
        if title and parts:
            found.append((line, title, parts))
        else:
            reading.skip(line)

    order = _order([parts for _, _, parts in found], date_order)
    titles = [title for _, title, _ in found]
    reader = _Names(titles)
    reading.language = _language(titles)
    for line, title, parts in found:
        day = _date(parts, order)
        if day:
            reading.entries.append(reader.read(title) | {"watched_at": day})
        else:
            reading.skip(line)
    return reading


# --- The complete file -------------------------------------------------------


def _seconds(text):
    """Read "01:02:03" as seconds, or None."""
    parts = text.strip().split(":")
    if len(parts) != len(("h", "m", "s")) or not all(part.isdigit() for part in parts):
        return None
    hours, minutes, seconds = (int(part) for part in parts)
    return hours * 3600 + minutes * 60 + seconds


def _moment(text):
    try:
        moment = datetime.fromisoformat(text.strip())
    except ValueError:
        return None
    # The file is written in UTC.
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


def _merged(pieces):
    """Join the pieces of one viewing: the time added up, the last moment."""
    viewings = []
    for moment, seconds in sorted(pieces):
        if viewings and moment - viewings[-1][0] <= PIECES_WITHIN:
            viewings[-1] = (moment, viewings[-1][1] + seconds)
        else:
            viewings.append((moment, seconds))
    return viewings


def _complete(header, rows, profiles):
    at = {
        key: _column(header, wanted)
        for key, wanted in (
            ("profile", PROFILE),
            ("start", START),
            ("duration", DURATION),
            ("title", TITLE),
            ("supplemental", SUPPLEMENTAL),
        )
    }

    def cell(row, key):
        index = at[key]
        return row[index].strip() if index is not None and index < len(row) else ""

    everyone = sorted({cell(row, "profile") for _, row in rows} - {""})
    if len(everyone) > 1 and not profiles:
        what = "profiles"
        raise ChoiceNeededError(what, everyone)

    reading = Reading()
    pieces = {}
    for line, row in rows:
        # Other people's rows are dropped here and never stored.
        if profiles and cell(row, "profile") not in profiles:
            continue
        if cell(row, "supplemental"):
            continue
        title = cell(row, "title")
        moment, seconds = _moment(cell(row, "start")), _seconds(cell(row, "duration"))
        if not title or not moment or seconds is None:
            reading.skip(line)
            continue
        pieces.setdefault(title, []).append((moment, seconds))

    reader = _Names(pieces)
    reading.language = _language(pieces)
    for title, found in pieces.items():
        fields = reader.read(title)
        reading.entries += [
            fields | {"watched_at": moment, "seconds_watched": seconds}
            for moment, seconds in _merged(found)
        ]
    return reading


def read(data, *, profiles=(), date_order=""):
    """Read a history file into viewings.

    Raise BadFileError for what is not one, and ChoiceNeededError when the
    profile or the order of the dates has to be said.
    """
    header, rows = _rows(_text(data))
    if _column(header, TITLE) is None:
        reason = "format"
        raise BadFileError(reason)
    if _column(header, START) is not None and _column(header, DURATION) is not None:
        reading = _complete(header, rows, set(profiles))
    elif _column(header, DATE) is not None:
        reading = _quick(header, rows, date_order)
    else:
        reason = "format"
        raise BadFileError(reason)
    if not reading.entries:
        reason = "empty"
        raise BadFileError(reason)
    return reading
