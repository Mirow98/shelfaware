"""The numbers of the Dashboard: a year, or everything in the library.

What counts on a day is what "Seu mês" counts, with the same minute rule, so
the months of a year add up to it. "Everything" also counts what has no date.
Nothing here asks a provider or changes anything.
"""

from collections import Counter
from dataclasses import dataclass
from datetime import date, timedelta
from functools import cached_property

from django.apps import apps
from django.utils import timezone

from app.models import MediaTypes, Status
from shelfaware import activity, agenda, states
from shelfaware.home import TIMED_TYPES, minutes_of
from shelfaware.library import LIBRARY_TYPES, enabled_types, title_rows
from shelfaware.models import ItemDuration, ItemInfo

# Wide enough for any record.
FIRST_DAY = date(1900, 1, 1)
BEST = 7
MOST_PER_SCORE = 30
GENRES_OF_ALL = 5
GENRES_OF_ONE = 8
STATUS_ORDER = (
    Status.COMPLETED.value,
    Status.IN_PROGRESS.value,
    Status.PLANNING.value,
    states.OWNED,
    states.WANTED,
    Status.PAUSED.value,
    Status.DROPPED.value,
)
# The name each counted media has among the numbers of the period.
COUNTS = {
    MediaTypes.MANGA.value: "chapters",
    MediaTypes.COMIC.value: "issues",
    MediaTypes.BOOK.value: "pages",
    MediaTypes.BOARDGAME.value: "plays",
}


@dataclass
class Period:
    """What a year, or everything, holds for one user and media choice."""

    year: int | None
    today: date
    types: list
    # (media type, item id) -> the user's row of that title, as Biblioteca has it.
    rows: dict
    # All that has a day, of every year.
    dated: list
    # What the period consumed.
    found: list
    # (media type, item id) -> days on which it was finished.
    finished_on: dict
    # The titles finished in the period.
    finished: set
    # The titles consumed or finished in the period.
    titles: set

    @cached_property
    def latest_days(self):
        """Return, per title, the last day of the period it was touched."""
        if not self.year:
            return {
                key: timezone.localtime(row.finished or row.created_at).date()
                for key, row in self.rows.items()
            }
        latest = {}
        for one in self.found:
            key = _key(one)
            latest[key] = max(one.day, latest.get(key, one.day))
        for key, days in self.finished_on.items():
            for day in days:
                if day.year == self.year:
                    latest[key] = max(day, latest.get(key, day))
        return latest


def _key(one):
    return (one.media_type, one.item_id)


def _period(user, year, media):
    """Read what a period holds; `year` is None for everything."""
    today = timezone.localdate()
    types = [value for value in enabled_types(user) if media in (None, value)]
    rows = {
        (row.media_type, row.item_id): row
        for value in types
        for row in title_rows(user, value)
    }
    dated = activity.done(user, FIRST_DAY, today, types)
    finished_on = _finished_on(user, types, rows, today)

    if year:
        found = [one for one in dated if one.day.year == year]
        finished = {
            key
            for key, days in finished_on.items()
            if any(day.year == year for day in days)
        }
        titles = {_key(one) for one in found} | finished
    else:
        found = activity.everything(user, types)
        finished = _completed(user, types, rows)
        titles = {_key(one) for one in found} | finished
    return Period(year, today, types, rows, dated, found, finished_on, finished, titles)


def _finished_on(user, types, rows, today):
    """Return the days on which each title was finished, up to today.

    A series has no end date: a completed one was finished with its latest
    episode.
    """
    finished = {}

    def add(key, when):
        day = timezone.localtime(when).date()
        if day <= today:
            finished.setdefault(key, set()).add(day)

    for media_type in types:
        if media_type == MediaTypes.TV.value:
            for key, row in rows.items():
                done = row.status == Status.COMPLETED.value
                if key[0] == media_type and done and row.finished:
                    add(key, row.finished)
            continue
        model = apps.get_model("app", media_type)
        ended = model.objects.filter(
            user=user,
            status=Status.COMPLETED.value,
            end_date__isnull=False,
        ).values_list("item_id", "end_date")
        for item_id, when in ended:
            add((media_type, item_id), when)
    return finished


def _completed(user, types, rows):
    """Return the titles finished at any time, dated or not."""
    completed = {
        key for key, row in rows.items() if row.status == Status.COMPLETED.value
    }
    for media_type in types:
        if media_type == MediaTypes.TV.value:
            continue
        # A game replayed is still one finished before.
        model = apps.get_model("app", media_type)
        ids = model.objects.filter(
            user=user,
            status=Status.COMPLETED.value,
        ).values_list("item_id", flat=True)
        completed.update((media_type, item_id) for item_id in ids)
    return completed


def _durations():
    return dict(
        ItemDuration.objects.filter(minutes__isnull=False).values_list(
            "item_id",
            "minutes",
        ),
    )


def dashboard(user, period=None, media=None):
    """Return the numbers of a year (`period`), or of everything when None."""
    held = _period(user, period, media)
    durations = _durations()

    minutes = missing = 0
    amounts = Counter()
    time_of = Counter()
    for one in held.found:
        amounts[one.media_type] += one.amount
        known = minutes_of(one, durations)
        if known is None:
            missing += one.amount
        else:
            minutes += known
            time_of[one.media_type] += known

    chart = _chart(held, durations)
    charted = sum(part["minutes"] for column in chart for part in column["parts"])
    finished = Counter(media_type for media_type, _ in held.finished)
    ratings = _ratings(held)
    genres, without = _genres(held, media)
    years = {one.day.year for one in held.dated}
    years.update(day.year for days in held.finished_on.values() for day in days)
    return {
        "period": str(held.year or "all"),
        "today": held.today,
        "week_start": user.week_start_day,
        "years": sorted(years | {held.today.year}, reverse=True),
        "empty": not held.found and not held.titles,
        "minutes": minutes,
        # With what has no date, which the chart leaves out.
        "media_minutes": [
            {"media_type": media_type, "minutes": time_of[media_type]}
            for media_type in LIBRARY_TYPES
            if time_of[media_type]
        ],
        "previous_minutes": _previous(held, durations),
        # What no column of "everything" holds.
        "undated_minutes": 0 if held.year else max(0, minutes - charted),
        "missing": missing,
        "chart": chart,
        "counts": {
            "movies": amounts[MediaTypes.MOVIE.value],
            "episodes": amounts[MediaTypes.TV.value] + amounts[MediaTypes.ANIME.value],
            "games_finished": finished[MediaTypes.GAME.value],
            "games_played": len(
                {
                    one.item_id
                    for one in held.found
                    if one.media_type == MediaTypes.GAME.value
                },
            ),
            "series_finished": finished[MediaTypes.TV.value],
            "anime_finished": finished[MediaTypes.ANIME.value],
            "days": len(
                {one.day for one in (held.found if held.year else held.dated)},
            ),
        }
        | {name: amounts[media_type] for media_type, name in COUNTS.items()},
        "best": _best(held),
        "habit": _habit(held, durations),
        "genres": genres,
        "genres_missing": without,
        "ratings": ratings,
    }


def _chart(held, durations):
    """Return a column per month of the year, or per year of everything."""
    if held.year:
        columns = {f"{held.year}-{month:02}": Counter() for month in range(1, 13)}
        source = held.found

        def column(day):
            return f"{day.year}-{day.month:02}"

    else:
        first = min((one.day.year for one in held.dated), default=held.today.year)
        columns = {str(year): Counter() for year in range(first, held.today.year + 1)}
        source = held.dated

        def column(day):
            return str(day.year)

    for one in source:
        if one.media_type in TIMED_TYPES:
            columns[column(one.day)][one.media_type] += minutes_of(one, durations) or 0
    return [
        {
            "key": key,
            "parts": [
                {"media_type": media_type, "minutes": parts[media_type]}
                for media_type in LIBRARY_TYPES
                if parts[media_type]
            ],
        }
        for key, parts in columns.items()
    ]


def _previous(held, durations):
    """Return the minutes of the same span of the year before, None if nothing.

    The current year is compared up to today's date; a past one, whole.
    """
    if not held.year:
        return None
    year = held.year - 1
    end = date(year, 12, 31)
    if held.year == held.today.year:
        # 29 February has no twin the year before.
        day = (
            min(held.today.day, 28) if held.today.month == 2 else held.today.day  # noqa: PLR2004
        )
        end = date(year, held.today.month, day)
    before = [one for one in held.dated if date(year, 1, 1) <= one.day <= end]
    if not before:
        return None
    return sum(minutes_of(one, durations) or 0 for one in before)


def _score(held, key):
    row = held.rows.get(key)
    return None if row is None or row.score is None else float(row.score)


def _scored(held):
    """Return the scored titles of the period: of everything, all that have one."""
    keys = held.titles if held.year else held.rows
    return [(key, score) for key in keys if (score := _score(held, key)) is not None]


def _ranked(held, scored):
    """Return the highest first; on a tie the newest, then the name."""
    return sorted(
        scored,
        key=lambda one: (
            -one[1],
            -held.latest_days.get(one[0], FIRST_DAY).toordinal(),
            held.rows[one[0]].title.casefold(),
        ),
    )


def _cards(scored):
    """Return the cards of these (key, score), in the same order."""
    cards = {card["id"]: card for card in agenda.cards([key[1] for key, _ in scored])}
    return [cards[key[1]] | {"score": score} for key, score in scored]


def _best(held):
    return _cards(_ranked(held, _scored(held))[:BEST])


def _ratings(held):
    scores = [score for _, score in _scored(held)]
    counts = Counter(int(score) for score in scores)
    return {
        "average": round(sum(scores) / len(scores), 1) if scores else None,
        "count": len(scores),
        "scores": [
            {"score": score, "count": counts[score]}
            # 0 only when used.
            for score in range(0 if counts[0] else 1, 11)
        ]
        if scores
        else [],
    }


def scores(user, score, period=None, media=None):
    """Return the titles of one score (its whole part) among those of the period."""
    held = _period(user, period, media)
    matching = [one for one in _scored(held) if int(one[1]) == score]
    return {
        "total": len(matching),
        "results": _cards(_ranked(held, matching)[:MOST_PER_SCORE]),
    }


def _genres(held, media):
    """Return the most frequent genres of each media, and who has none stored."""
    stored = dict(
        ItemInfo.objects.filter(
            item_id__in=[item_id for _, item_id in held.titles],
        ).values_list("item_id", "genres"),
    )
    counts = {}
    without = 0
    for media_type, item_id in held.titles:
        genres = stored.get(item_id)
        if not genres:
            without += 1
            continue
        counts.setdefault(media_type, Counter()).update(set(genres))
    most = GENRES_OF_ONE if media else GENRES_OF_ALL
    return [
        {
            "media_type": media_type,
            "genres": [
                {"name": name, "count": count}
                for name, count in sorted(
                    counts[media_type].items(),
                    key=lambda one: (-one[1], one[0]),
                )[:most]
            ],
        }
        for media_type in LIBRARY_TYPES
        if media_type in counts
    ], without


def _habit(held, durations):
    """Return the days with consumption of the year, the runs and the weekdays.

    Everything shows the current year. Runs are counted whole, also when they
    started the year before.
    """
    year = held.year or held.today.year
    first = date(year, 1, 1)
    reference = min(held.today, date(year, 12, 31))

    minutes = {}
    for one in held.dated:
        if one.day <= reference:
            minutes[one.day] = minutes.get(one.day, 0) + (
                minutes_of(one, durations) or 0
            )

    runs = []
    for day in sorted(minutes):
        if runs and runs[-1][1] == day - timedelta(days=1):
            runs[-1][1] = day
        else:
            runs.append([day, day])

    def run(found):
        if not found:
            return {"length": 0, "start": None, "end": None}
        start, end = found
        return {"length": (end - start).days + 1, "start": start, "end": end}

    of_year = [found for found in runs if found[1] >= first]
    # Today may still come: a run that reached yesterday goes on.
    current = (
        of_year[-1]
        if of_year and of_year[-1][1] >= reference - timedelta(days=1)
        else None
    )
    longest = max(
        of_year,
        key=lambda found: (found[1] - found[0], found[1]),
        default=None,
    )

    elapsed = max(0, (reference - first).days + 1)
    totals = [0] * 7
    occurrences = [0] * 7
    for offset in range(elapsed):
        day = first + timedelta(days=offset)
        totals[day.weekday()] += minutes.get(day, 0)
        occurrences[day.weekday()] += 1

    days = [
        {"date": day, "minutes": total}
        for day, total in sorted(minutes.items())
        if day >= first
    ]
    return {
        "year": year,
        "end": reference,
        "days": days,
        "elapsed": elapsed,
        "current": run(current),
        "longest": run(longest),
        "last_length": run(of_year[-1] if of_year else None)["length"],
        # Monday first, as Python counts them.
        "weekdays": [
            round(total / count) if count else 0
            for total, count in zip(totals, occurrences, strict=True)
        ],
    }


def library_status(user, media=None):
    """Return today's titles per status and media, and the time of the planned."""
    types = [value for value in enabled_types(user) if media in (None, value)]
    columns = []
    planned = {}
    for media_type in types:
        rows = title_rows(user, media_type)
        if not rows:
            continue
        counts = Counter(row.status for row in rows)
        columns.append(
            {
                "media_type": media_type,
                "statuses": [
                    {"status": status, "count": counts[status]}
                    for status in STATUS_ORDER
                ],
            },
        )
        if media_type in TIMED_TYPES:
            planned[media_type] = [
                row.item_id for row in rows if row.status == Status.PLANNING.value
            ]
    return {"media": columns, "backlog": _backlog(planned)}


def _backlog(planned):
    """Estimate the time to clear the planned titles of the timed media.

    A film's runtime, a game's normal time to beat, and episodes times runtime
    for series and anime; `known` is over how many of them that can be said.
    """
    ids = [item_id for items in planned.values() for item_id in items]
    durations = dict(
        ItemDuration.objects.filter(item_id__in=ids, minutes__isnull=False).values_list(
            "item_id",
            "minutes",
        ),
    )
    episodes = dict(
        ItemInfo.objects.filter(item_id__in=ids, episodes__isnull=False).values_list(
            "item_id",
            "episodes",
        ),
    )
    known = total = 0
    for media_type, items in planned.items():
        for item_id in items:
            minutes = durations.get(item_id)
            if media_type in (MediaTypes.TV.value, MediaTypes.ANIME.value):
                minutes = minutes and minutes * episodes.get(item_id, 0)
            if minutes:
                known += 1
                total += minutes
    return {"planned": len(ids), "known": known, "minutes": total}
