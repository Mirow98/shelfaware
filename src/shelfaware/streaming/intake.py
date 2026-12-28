"""Receiving viewings from any source: the one format they all use.

A source hands over a list of dictionaries: `kind` ("movie", "episode" or
"unknown"), `title` (the series, for an episode) and `watched_at` (a moment or
only a day), and whatever else it knows: `external_id`, `external_series_id`,
`year`, `season`, `episode`, `season_size` (how many episodes the service says
the season has), `season_name`, `episode_name`, `air_date` (the day the episode
first aired), and `progress` (percentage) or `seconds_watched`. Nothing here
touches the library.
"""

from datetime import date, datetime, timedelta
from datetime import time as clock
from typing import NamedTuple

from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime

from shelfaware.models import StreamingTitle, StreamingViewing, SyncBatch
from shelfaware.streaming import names

# Netflix started streaming after this; an older date is a mistake.
OLDEST = date(1998, 1, 1)
KINDS = {
    "movie": StreamingTitle.Kind.MOVIE,
    "episode": StreamingTitle.Kind.SERIES,
    "unknown": StreamingTitle.Kind.UNKNOWN,
}
# All a viewing may say. An address open to the outside accepts nothing else, so
# a cookie or a password has nowhere to go.
FIELDS = frozenset(
    {
        "kind",
        "title",
        "watched_at",
        "external_id",
        "external_series_id",
        "year",
        "season",
        "episode",
        "season_size",
        "season_name",
        "episode_name",
        "air_date",
        "progress",
        "seconds_watched",
    },
)


class InvalidViewingError(ValueError):
    """A viewing that cannot be accepted."""


class Received(NamedTuple):
    """What became of a list of viewings."""

    new: int
    repeated: int
    # Positions in the list of the ones that could not be accepted.
    refused: list


def _text(entry, field, limit):
    value = entry.get(field)
    if isinstance(value, dict | list):
        raise InvalidViewingError
    text = " ".join(str(value or "").split())[:limit]
    # Half of an emoji, or a null: no database keeps them.
    if "\0" in text or any("\ud800" <= one <= "\udfff" for one in text):
        raise InvalidViewingError
    return text


def _number(entry, field, limit):
    value = entry.get(field)
    if value is None or value == "":
        return None
    if isinstance(value, bool) or not isinstance(value, int | float | str):
        raise InvalidViewingError
    try:
        number = int(float(value))
    except (ValueError, OverflowError) as error:
        raise InvalidViewingError from error
    if not 0 <= number <= limit:
        raise InvalidViewingError
    return number


def _moment(value):
    """Return when it was watched; a day alone is taken at midday.

    Midday, so that no time zone shows the day before or after.
    """
    moment = value if isinstance(value, datetime) else None
    day = value if isinstance(value, date) and not moment else None
    if isinstance(value, str):
        try:
            day = parse_date(value) if len(value) <= len("2000-01-01") else None
            moment = None if day else parse_datetime(value)
        except ValueError as error:
            raise InvalidViewingError from error
    if day:
        moment = datetime.combine(day, clock(12))
    if not moment:
        raise InvalidViewingError
    if timezone.is_naive(moment):
        moment = timezone.make_aware(moment)
    try:
        local = timezone.localtime(moment).date()
    except OverflowError as error:  # the first or last day a date can be
        raise InvalidViewingError from error
    # A day of slack: the source may be ahead of the instance's time zone.
    if not OLDEST <= local <= timezone.localdate() + timedelta(days=1):
        raise InvalidViewingError
    return moment.replace(second=0, microsecond=0)


def _aired(entry):
    """Return the day an episode aired, or None when it is not a believable one.

    Only a hint to find the episode: a bad one does not refuse the viewing.
    """
    try:
        day = parse_date(_text(entry, "air_date", 10))
    except ValueError:
        return None
    if day and date(1900, 1, 1) <= day <= timezone.localdate() + timedelta(days=366):
        return day
    return None


def _read(entry, *, strict=False):
    """Check one viewing and return its title and its own fields."""
    if not isinstance(entry, dict) or not isinstance(entry.get("kind"), str):
        raise InvalidViewingError
    if strict and set(entry) - FIELDS:
        raise InvalidViewingError
    if entry["kind"] not in KINDS:
        raise InvalidViewingError
    kind = KINDS[entry["kind"]]
    name = _text(entry, "title", 500)
    if not name:
        raise InvalidViewingError
    episode = kind == StreamingTitle.Kind.SERIES
    title = {
        "kind": kind,
        "name": name,
        "key": names.key(name)[:500],
        "external_id": _text(
            entry,
            "external_series_id" if episode else "external_id",
            100,
        ),
        "year": _number(entry, "year", 3000) or None,
    }
    moment = _moment(entry.get("watched_at"))
    viewing = {
        "external_id": _text(entry, "external_id", 100),
        "watched_at": moment,
        "day": timezone.localtime(moment).date(),
        "season": _number(entry, "season", 1000),
        "episode": _number(entry, "episode", 100_000),
        "season_size": _number(entry, "season_size", 10_000),
        # Numbers from a source replace the ones a person gave.
        "answered": False,
        "season_name": _text(entry, "season_name", 200),
        "episode_name": _text(entry, "episode_name", 500),
        "air_date": _aired(entry),
        "progress": _number(entry, "progress", 100),
        "seconds_watched": _number(entry, "seconds_watched", 10_000_000),
    }
    viewing["item_key"] = _item_key(viewing) if kind != "movie" else ""
    return title, viewing


def _item_key(viewing):
    """Tell one episode of a title from another with what the source gave."""
    if viewing["external_id"]:
        return viewing["external_id"]
    if viewing["season"] is not None and viewing["episode"] is not None:
        return f"s{viewing['season']}e{viewing['episode']}"
    parts = [viewing["season_name"], viewing["episode_name"]]
    return "|".join(names.key(part) if part else "" for part in parts)[:500]


# Crunchyroll shows two episodes as one, their names split by a backslash.
JOINING_SERVICE = "crunchyroll"
JOINED = " \\ "


def _halves(service, entry):
    """Split a viewing of two joined episodes into one for each.

    The numbers and the day are of the joined one, and would point elsewhere:
    each half is found by its name.
    """
    if service != JOINING_SERVICE or not isinstance(entry, dict):
        return [entry]
    name = entry.get("episode_name")
    if entry.get("kind") != "episode" or not isinstance(name, str):
        return [entry]
    halves = [one.strip() for one in name.split(JOINED)]
    if len(halves) != 2 or not all(halves):
        return [entry]
    kept = {k: v for k, v in entry.items() if k not in ("episode", "air_date")}
    first = kept | {"episode_name": halves[0]}
    second = kept | {"episode_name": halves[1]}
    if isinstance(entry.get("external_id"), str) and entry["external_id"]:
        second["external_id"] = f"{entry['external_id'][:98]}#2"
    return [first, second]


class _Titles:
    """The rows of a user's titles on one service, found or created."""

    def __init__(self, user, service):
        self.user = user
        self.service = service
        rows = list(StreamingTitle.objects.filter(user=user, service=service))
        self.by_id = {row.external_id: row for row in rows if row.external_id}
        self.by_name = {}
        for row in rows:
            self.by_name.setdefault((row.kind, row.key), []).append(row)

    def row(self, title):
        """Return the row of a title, by the service's id and then by name."""
        external_id = title["external_id"]
        if external_id in self.by_id:
            return self.by_id[external_id]
        same = self.by_name.get((title["kind"], title["key"]), [])
        if external_id:
            # Another id under the same name is another title.
            same = [row for row in same if not row.external_id]
        if same:
            row = same[0]
            if external_id:
                row.external_id = external_id
                row.save(update_fields=["external_id", "updated_at"])
                self.by_id[external_id] = row
            return row
        row = StreamingTitle.objects.create(
            user=self.user,
            service=self.service,
            **title,
        )
        self.by_name.setdefault((row.kind, row.key), []).append(row)
        if external_id:
            self.by_id[external_id] = row
        return row


def _further(new, old):
    """Tell whether a viewing got further than the one already stored."""
    for field in ("progress", "seconds_watched"):
        if new[field] is not None and getattr(old, field) is not None:
            return new[field] > getattr(old, field)
    # Not saying how much means it was watched.
    return new["progress"] is None and new["seconds_watched"] is None


class _Arrival:
    """One batch being stored, against what had arrived before."""

    def __init__(self, batch):
        self.batch = batch
        self.stored = {
            (row.title_id, row.item_key, row.day): row
            for row in StreamingViewing.objects.filter(
                title__user=batch.user,
                title__service=batch.service,
            )
        }
        self.unfinished = {}
        for row in self.stored.values():
            if row.state == StreamingViewing.State.UNFINISHED:
                self.unfinished.setdefault((row.title_id, row.item_key), []).append(row)
        self.new = {}
        self.revived = 0
        self.repeated = 0
        # A sync undone while still sending keeps what arrives as undone too.
        self.state = StreamingViewing.State.PENDING
        if batch.state == SyncBatch.State.UNDONE:
            self.state = StreamingViewing.State.UNDONE

    def take(self, title, viewing):
        """Store one viewing, or count it as received before."""
        where = (title.pk, viewing["item_key"], viewing["day"])
        if where in self.new:
            self.repeated += 1
            self.batch.repeated += 1
            if _further(viewing, self.new[where]):
                _update(self.new[where], viewing)
        elif where in self.stored:
            self._again(self.stored[where], viewing)
        else:
            self._replace_unfinished(where, viewing)
            self.new[where] = StreamingViewing(
                batch=self.batch,
                title=title,
                state=self.state,
                **viewing,
            )

    def _again(self, old, viewing):
        """Deal with one that is already stored."""
        # What was undone comes back when the user sends the file.
        if old.state == old.State.UNDONE and self.batch.origin == SyncBatch.Origin.FILE:
            _update(old, viewing)
            old.batch = self.batch
            old.state = old.State.PENDING
            old.save()
            self.revived += 1
            return
        self.repeated += 1
        if old.state == old.State.UNDONE and old.batch_id != self.batch.pk:
            self.batch.undone += 1
            return
        # A part sent twice does not make its viewings repeated ones.
        if old.batch_id != self.batch.pk:
            self.batch.repeated += 1
        self._resume(old, viewing)

    def _resume(self, old, viewing):
        """Take up again what was unfinished and advanced on the same day."""
        if old.state == old.State.UNFINISHED and _further(viewing, old):
            _update(old, viewing)
            old.batch = self.batch
            old.state = self.state
            old.save()

    def _replace_unfinished(self, where, viewing):
        """Drop the same item left halfway earlier, which this one replaces."""
        for earlier in self.unfinished.pop(where[:2], []):
            if earlier.day < viewing["day"] and _further(viewing, earlier):
                earlier.delete()


def _update(row, viewing):
    for field, value in viewing.items():
        setattr(row, field, value)


@transaction.atomic
def receive(user, service, origin, entries, *, language=""):
    """Store a list of viewings and return the batch; nothing is recognised yet.

    What was already received is only counted. The exception is an unfinished
    viewing that comes back further along, which takes the earlier one's place.
    """
    batch = SyncBatch.objects.create(
        user=user,
        service=service,
        origin=origin,
        language=language,
    )
    add(batch, entries)
    return batch


@transaction.atomic
def add(batch, entries, *, strict=False):
    """Store viewings in a batch, which may receive more later.

    With `strict`, one that says anything besides FIELDS is refused.
    """
    titles = _Titles(batch.user, batch.service)
    arrival = _Arrival(batch)
    refused = []
    for position, entry in enumerate(entries):
        try:
            read = [
                _read(one, strict=strict) for one in _halves(batch.service, entry)
            ]
        except InvalidViewingError:
            batch.invalid += 1
            refused.append(position)
            continue
        for title, viewing in read:
            moment = viewing["watched_at"]
            batch.latest_at = max(batch.latest_at or moment, moment)
            arrival.take(titles.row(title), viewing)

    StreamingViewing.objects.bulk_create(arrival.new.values(), batch_size=500)
    batch.save(
        update_fields=["repeated", "undone", "invalid", "latest_at", "updated_at"],
    )
    return Received(len(arrival.new) + arrival.revived, arrival.repeated, refused)
