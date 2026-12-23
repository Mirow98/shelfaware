"""The sections of Início and what each one holds.

Nothing here asks a provider: what was released comes from Yamtrack's calendar,
kept up to date by Yamtrack's own job.
"""

from django.db.models import Max
from django.utils import timezone

from app.models import Episode, MediaTypes, Season, Status
from events.models import Event
from shelfaware.library import library, types_with_titles

# Also what a user who never changed anything sees.
DEFAULT_SECTIONS = ("continue",)

SHELF_LIMIT = 40

CONTINUE_STATUSES = (Status.IN_PROGRESS.value, Status.PAUSED.value)

# Their calendar events number what comes out: episodes, chapters, issues, pages.
COUNTED_TYPES = (
    MediaTypes.ANIME.value,
    MediaTypes.MANGA.value,
    MediaTypes.COMIC.value,
    MediaTypes.BOOK.value,
)


def layout(user):
    """Return the sections in their order, and the types their menus offer."""
    return {
        "sections": list(DEFAULT_SECTIONS),
        "media_types": types_with_titles(user),
    }


def continuing(user, media=None, keep=None):
    """Return what to continue, each title with what comes next.

    What is in progress and then what is paused, last touched first; for films,
    the queue, last added first. `keep` asks for the titles already on screen
    instead, in the same order, so a card stays put after being recorded.
    """
    queue = media == MediaTypes.MOVIE.value
    page = library(
        user,
        media=media,
        sort="added" if queue else "continue",
        status=(Status.PLANNING.value,) if queue else CONTINUE_STATUSES,
        limit=SHELF_LIMIT,
        keep=keep,
    )
    titles = page["results"]
    steps = _next_steps(user, titles)
    return {
        "results": [title | {"next": steps[title["id"]]} for title in titles],
        "total": page["total"],
    }


def _step(state, *, season=None, number=None, ratio=None):
    return {"state": state, "season": season, "number": number, "ratio": ratio}


def _next_steps(user, titles):
    """Return, per title, what comes next and how far the user is.

    `state` is "next" (`number` is the one to watch or read), "up_to_date",
    "done" or "unknown" (`number` is the last one done, when there is one).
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
    steps.update(_counted_steps(counted))
    return steps


def _released():
    return Event.objects.filter(
        datetime__lte=timezone.now(),
        content_number__isnull=False,
    )


def _counted_steps(titles):
    """Titles followed by one number: the last released against the last done."""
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
    steps = {}
    for title in titles:
        last = released.get(title["id"])
        if not last:
            continue
        done = title["progress"]
        steps[title["id"]] = (
            _step("next", number=done + 1, ratio=done / last)
            if done < last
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
