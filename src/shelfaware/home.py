"""The sections of Início and what each one holds.

Nothing here asks a provider: what was released comes from Yamtrack's calendar,
kept up to date by Yamtrack's own job.
"""

from datetime import UTC, time, timedelta

from django.apps import apps
from django.db.models import Max, Q
from django.utils import timezone

from app.models import Episode, Item, MediaTypes, Season, Status
from events.models import Event, SentinelDatetime
from lists.models import CustomList
from shelfaware import anime_marks, averages
from shelfaware.activity import done
from shelfaware.library import (
    LIBRARY_TYPES,
    enabled_types,
    library,
    types_with_titles,
)
from shelfaware.models import HomeLayout, ItemDuration
from shelfaware.music import shelf

# The sections that always exist; the user's lists add one each, "list:<id>".
SECTIONS = (
    "month",
    "continue",
    "releases",
    "discover",
    "goals",
    "planned",
    "owned",
    "recent",
    "favorites",
)
# Also what a user who never changed anything sees.
DEFAULT_SECTIONS = ("month", "continue", "releases", "discover")

# Those whose time can be added up; the rest only counts.
TIMED_TYPES = (
    MediaTypes.MOVIE.value,
    MediaTypes.TV.value,
    MediaTypes.ANIME.value,
    MediaTypes.GAME.value,
)

SHELF_LIMIT = 40

RELEASE_LIMIT = 12
RELEASE_DAYS = 365
# The calendar's way of saying "this day, at no known time".
NO_TIME = time(
    SentinelDatetime.HOUR,
    SentinelDatetime.MINUTE,
    SentinelDatetime.SECOND,
    SentinelDatetime.MICROSECOND,
)

CONTINUE_STATUSES = (Status.IN_PROGRESS.value, Status.PAUSED.value)

# Their calendar events number what comes out: episodes, chapters, issues, pages.
COUNTED_TYPES = (
    MediaTypes.ANIME.value,
    MediaTypes.MANGA.value,
    MediaTypes.COMIC.value,
    MediaTypes.BOOK.value,
)


def _list_names(user):
    """Return the lists the user owns or collaborates on, as section ids."""
    lists = CustomList.objects.filter(Q(owner=user) | Q(collaborators=user))
    return {
        f"list:{list_id}": name
        for list_id, name in lists.order_by("name", "id")
        .values_list("id", "name")
        .distinct()
    }


def layout(user):
    """Return the sections in use, those that can be added and the media types.

    A saved section that no longer exists (a deleted list, say) is left out.
    """
    lists = _list_names(user)
    known = [*SECTIONS, *lists]
    saved = HomeLayout.objects.filter(user=user).first()
    chosen = [
        section
        for section in (saved.sections if saved else DEFAULT_SECTIONS)
        if section in known
    ]

    def described(ids):
        return [{"id": section, "name": lists.get(section)} for section in ids]

    return {
        "sections": described(chosen),
        "available": described(section for section in known if section not in chosen),
        "media_types": types_with_titles(user),
        "songs": shelf.shown(user) and shelf.anything(user),
    }


def unknown_sections(user, sections):
    """Return those the user cannot put on Início."""
    known = {*SECTIONS, *_list_names(user)}
    return [section for section in sections if section not in known]


def save_layout(user, sections):
    """Keep the sections and their order; the last save wins."""
    HomeLayout.objects.update_or_create(user=user, defaults={"sections": sections})


def restore_layout(user):
    """Go back to the default sections."""
    HomeLayout.objects.filter(user=user).delete()


def continuing(user, media=None, keep=None):
    """Return what to continue, each title with what comes next.

    What is in progress and then what is paused, last touched first; for films,
    the queue, last added first. `keep` asks for the titles already on screen
    in the same order, so a card stays put after being recorded; one that has
    just come to belong here follows them.
    """
    queue = media == MediaTypes.MOVIE.value
    page = library(
        user,
        media=media,
        sort="added" if queue else "continue",
        status=(Status.PLANNING.value,) if queue else CONTINUE_STATUSES,
        limit=SHELF_LIMIT,
        keep=keep,
        fill=True,
    )
    titles = page["results"]
    steps = _next_steps(user, titles)
    return {
        "results": [title | {"next": steps[title["id"]]} for title in titles],
        "total": page["total"],
    }


def has_time(event):
    """Tell whether a release has a time of day, not only a date."""
    return event.datetime.astimezone(UTC).time() != NO_TIME


def release_order(event):
    """Sort by day; within one, what has a time first, then the lower episode."""
    return (
        timezone.localtime(event.datetime).date(),
        not has_time(event),
        event.datetime,
        event.item.season_number or 0,
        event.content_number or 0,
    )


def releases(user, media=None):
    """Return the next release of each title the user follows, soonest first.

    Which titles and seasons count is Yamtrack's calendar's own rule. A season
    stands for its series.
    """
    today = timezone.localdate()
    events = Event.objects.get_user_events(
        user,
        today,
        today + timedelta(days=RELEASE_DAYS),
    )
    wanted = {value for value in enabled_types(user) if media in (None, value)}

    upcoming = {}
    for event in sorted(events, key=release_order):
        item = event.item
        season = item.media_type == MediaTypes.SEASON.value
        kind = MediaTypes.TV.value if season else item.media_type
        if kind in wanted:
            upcoming.setdefault((kind, item.source, item.media_id), event)

    series = {
        (source, media_id): item_id
        for item_id, source, media_id in Item.objects.filter(
            media_type=MediaTypes.TV.value,
            media_id__in=[key[2] for key in upcoming if key[0] == MediaTypes.TV.value],
        ).values_list("id", "source", "media_id")
    }
    by_item = {}
    for (kind, source, media_id), event in upcoming.items():
        item_id = (
            series.get((source, media_id))
            if kind == MediaTypes.TV.value
            else event.item_id
        )
        if item_id:
            by_item[item_id] = event

    page = {"results": [], "asked": []}
    if by_item:
        page = library(user, media=media, keep=list(by_item))
    results = []
    # An anime comes once, with the soonest release of its entries.
    for title, item_id in zip(page["results"], page["asked"], strict=True):
        if len(results) == RELEASE_LIMIT:
            break
        event = by_item[item_id]
        results.append(
            {
                "title": title,
                "date": timezone.localtime(event.datetime).date(),
                "time": event.datetime if has_time(event) else None,
                "season": event.item.season_number,
                "number": event.content_number,
                "part": event.item.title if "group" in title else None,
            },
        )
    return {
        "results": results,
        "today": today,
        "week_start": user.week_start_day,
    }


def _step(state, *, season=None, number=None, ratio=None):
    return {"state": state, "season": season, "number": number, "ratio": ratio}


def _next_steps(user, titles):
    """Return, per title, what comes next and how far the user is.

    `state` is "next" (`number` is the one to watch or read), "time_left"
    (`number` is the minutes of a game still to go), "up_to_date", "done" or
    "unknown" (`number` is the last one done, when there is one).
    """
    steps = {
        title["id"]: _step("unknown", number=title["progress"] or None)
        for title in titles
    }
    open_titles = []
    for title in titles:
        if title["status"] == Status.COMPLETED.value:
            steps[title["id"]] = _step("done", ratio=1)
        else:
            open_titles.append(title)

    series = [t for t in open_titles if t["media_type"] == MediaTypes.TV.value]
    steps.update(_series_steps(user, series))
    counted = [t for t in open_titles if t["media_type"] in COUNTED_TYPES]
    steps.update(_counted_steps(user, counted))
    games = [t for t in open_titles if t["media_type"] == MediaTypes.GAME.value]
    steps.update(_game_steps(games))
    return steps


def _game_steps(titles):
    """Games: the minutes played against the normal time to beat them."""
    if not titles:
        return {}
    to_beat = dict(
        ItemDuration.objects.filter(
            item_id__in=[title["id"] for title in titles],
            minutes__isnull=False,
        ).values_list("item_id", "minutes"),
    )
    steps = {}
    for title in titles:
        total = to_beat.get(title["id"])
        if not total:
            continue
        played = title["progress"]
        steps[title["id"]] = (
            _step("time_left", number=total - played, ratio=played / total)
            if played < total
            # Past the normal time: all there is to say is how long it has been.
            else _step("unknown", number=played, ratio=1)
        )
    return steps


def _released():
    return Event.objects.filter(
        datetime__lte=timezone.now(),
        content_number__isnull=False,
    )


def _counted_steps(user, titles):
    """Titles followed by one number: the last released against the last done.

    An anime goes on after the highest episode watched, holes left behind.
    """
    if not titles:
        return {}
    released = dict(
        _released()
        .filter(item_id__in=[title["id"] for title in titles])
        .order_by()
        .values("item_id")
        .annotate(last=Max("content_number"))
        .values_list("item_id", "last"),
    )
    anime = anime_marks.watched_by_item(
        user,
        [
            title["id"]
            for title in titles
            if title["media_type"] == MediaTypes.ANIME.value
        ],
    )
    steps = {}
    for title in titles:
        last = released.get(title["id"])
        if not last:
            continue
        done = title["progress"]
        # The highest one watched, which for the others is the count.
        top = max(anime.get(title["id"], ()), default=done)
        steps[title["id"]] = (
            _step("next", number=top + 1, ratio=done / last)
            if top < last
            else _step("up_to_date", ratio=1)
        )
    return steps


def _series_steps(user, titles):
    """Read seasons, episodes and calendar of these series, three queries in all."""
    if not titles:
        return {}
    ids = [title["id"] for title in titles]

    statuses = {}
    for show, number, status in Season.objects.filter(
        user=user,
        related_tv__item_id__in=ids,
    ).values_list("related_tv__item_id", "item__season_number", "status"):
        statuses.setdefault(show, {})[number] = status

    # Per show and season, each episode seen and the latest date it was seen on.
    seen = {}
    for show, season, number, date in Episode.objects.filter(
        related_season__user=user,
        related_season__related_tv__item_id__in=ids,
        related_season__item__season_number__gt=0,
    ).values_list(
        "related_season__related_tv__item_id",
        "related_season__item__season_number",
        "item__episode_number",
        "end_date",
    ):
        episodes = seen.setdefault(show, {}).setdefault(season, {})
        episodes[number] = max(episodes.get(number, 0), date.timestamp() if date else 0)

    released = {}
    for source, media_id, season, number in (
        _released()
        .filter(
            item__media_type=MediaTypes.SEASON.value,
            item__media_id__in=[title["media_id"] for title in titles],
            item__season_number__gt=0,
        )
        .values_list(
            "item__source",
            "item__media_id",
            "item__season_number",
            "content_number",
        )
    ):
        seasons = released.setdefault((source, media_id), {})
        seasons.setdefault(season, set()).add(number)

    return {
        title["id"]: _series_step(
            statuses.get(title["id"], {}),
            seen.get(title["id"], {}),
            released.get((title["source"], title["media_id"])),
        )
        for title in titles
    }


def _last_seen(seen):
    """Return (season, episode) watched last, or (None, None)."""
    watched = [
        (date, season, number)
        for season, episodes in seen.items()
        for number, date in episodes.items()
    ]
    return max(watched)[1:] if watched else (None, None)


def _series_step(statuses, seen, released):
    """Say which episode comes next, as the quick action would choose it."""
    season, number = _last_seen(seen)
    if not released:
        return _step("unknown", season=season, number=number)

    pending = {
        season: sorted(numbers - seen.get(season, {}).keys())
        for season, numbers in released.items()
    }
    total = sum(map(len, released.values()))
    left = sum(map(len, pending.values()))
    if not left:
        return _step("up_to_date", ratio=1)
    ratio = (total - left) / total

    watching = [
        (max(seen.get(number, {}).values(), default=0), -number)
        for number, status in statuses.items()
        if status in CONTINUE_STATUSES and number
    ]
    current = -max(watching)[1] if watching else 0
    if current:
        last = max(
            ((date, number) for number, date in seen.get(current, {}).items()),
            default=(0, 0),
        )[1]
        after = [number for number in pending.get(current, []) if number > last]
        if after:
            return _step("next", season=current, number=after[0], ratio=ratio)

    for candidate in sorted(pending):
        if (
            candidate > current
            and pending[candidate]
            and statuses.get(candidate) != Status.COMPLETED.value
        ):
            return _step(
                "next",
                season=candidate,
                number=pending[candidate][0],
                ratio=ratio,
            )

    # Only episodes skipped long ago are missing.
    season, number = _last_seen(seen)
    return _step("unknown", season=season, number=number, ratio=ratio)


def month(user, month=None, media=None):
    """Return what was consumed in a month and in the one before, day by day.

    `month` is its first day; the current month when absent.
    """
    today = timezone.localdate()
    first = month or today.replace(day=1)
    before = (first - timedelta(days=1)).replace(day=1)
    last = (first + timedelta(days=31)).replace(day=1) - timedelta(days=1)
    types = [value for value in enabled_types(user) if media in (None, value)]

    found = done(user, before, last, types)
    durations = dict(
        ItemDuration.objects.filter(
            item_id__in={
                one.part_id for one in found if one.media_type != MediaTypes.GAME.value
            },
            minutes__isnull=False,
        ).values_list("item_id", "minutes"),
    )
    scores = current_scores(user, {(one.media_type, one.item_id) for one in found})
    return {
        "month": first,
        "today": today,
        "current": _month_numbers(
            [one for one in found if one.day >= first],
            durations,
            scores,
        ),
        "previous": _month_numbers(
            [one for one in found if one.day < first],
            durations,
            scores,
        ),
    }


def current_scores(user, titles):
    """Return the score of each (media type, item id), as the library shows it."""
    wanted = {}
    for media_type, item_id in titles:
        wanted.setdefault(media_type, set()).add(item_id)
    scores = {}
    for media_type, ids in wanted.items():
        model = apps.get_model("app", media_type)
        # Of repeated entries, the newest one, which comes last, wins.
        rows = model.objects.filter(user=user, item_id__in=ids).order_by(
            "created_at",
            "id",
        )
        for item_id, score in rows.values_list("item_id", "score"):
            scores[media_type, item_id] = score
        # Without a score of the user's, what its episodes say (spec 0030).
        for item_id, average in averages.under(user, media_type, ids).items():
            if scores.get((media_type, item_id)) is None:
                scores[media_type, item_id] = average.score
    return scores


def minutes_of(one, durations):
    """Return the time of something consumed.

    None when it has a duration nobody knows; 0 for what is only counted. The
    month of Início and the Dashboard share it, so their numbers agree.
    """
    if one.media_type == MediaTypes.GAME.value:
        # A game's progress already is time.
        return one.amount
    if one.media_type not in TIMED_TYPES:
        return 0
    minutes = durations.get(one.part_id)
    return one.amount * minutes if minutes else None


def _month_numbers(found, durations, scores):
    days = {}
    missing = 0
    titles = set()
    for one in found:
        titles.add((one.media_type, one.item_id))
        part = days.setdefault(one.day.day, {}).setdefault(one.media_type, [0, 0])
        part[0] += one.amount
        minutes = minutes_of(one, durations)
        if minutes is None:
            missing += one.amount
        else:
            part[1] += minutes

    rated = [scores[title] for title in titles if scores.get(title) is not None]
    return {
        "score": round(float(sum(rated) / len(rated)), 1) if rated else None,
        "missing": missing,
        "days": [
            {
                "day": day,
                "parts": [
                    {"media_type": media_type, "amount": amount, "minutes": minutes}
                    # Always in the same order, so the bars stack alike.
                    for media_type in LIBRARY_TYPES
                    if media_type in parts
                    for amount, minutes in [parts[media_type]]
                ],
            }
            for day, parts in sorted(days.items())
        ],
    }
