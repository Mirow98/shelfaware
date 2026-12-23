"""Ask the providers what the suggestions need, ahead of time.

Run in the background (see tasks.py) or by a command, never while answering a
request. In order: the rankings, what resembles each user's starting titles,
and then what the titles of those lists are.
"""

import time
from collections import Counter
from dataclasses import dataclass
from datetime import date, timedelta
from types import SimpleNamespace

from django.conf import settings
from django.contrib.auth import get_user_model
from django.utils import timezone

from app.models import MediaTypes, Status
from app.providers import services
from shelfaware import completion, covers, discover, igdb_series, sources
from shelfaware.catalogue import default_source
from shelfaware.durations import (
    _usual_episode,
    ask_providers,
    read_minutes,
    time_to_beat,
)
from shelfaware.models import CatalogList, CatalogTitle

RANKING_AGE = timedelta(days=1)
LIST_AGE = timedelta(days=7)
TITLE_AGE = timedelta(days=30)
# What follows a title changes rarely, and there is one list per finished film.
CONTINUATION_AGE = timedelta(days=30)
# What is not out yet changes sooner.
COMING_AGE = timedelta(days=7)
MOST_GENRES = 12
NO_SYNOPSIS = "No synopsis available."
EROTIC_THEME = "Erotic"


@dataclass(frozen=True)
class Wanted:
    """Something to ask a provider about."""

    source: str
    media_type: str
    media_id: str = ""
    title: str = ""
    image: str = ""


def _left(end):
    return None if end is None else max(0, end - time.monotonic())


def _ask_all(wanted, ask, down, end):
    """Yield (one, answer) for each answered; who fails is added to `down`."""
    groups = [[one] for one in wanted]
    for (one,), answer in ask_providers(
        groups, lambda found: ask(found[0]), down, _left(end)
    ):
        yield one, answer


def _store_list(one, kind, entries):
    CatalogList.objects.update_or_create(
        kind=kind,
        source=one.source,
        media_type=one.media_type,
        media_id=one.media_id,
        defaults={"entries": entries, "fetched_at": timezone.now()},
    )


def pending_rankings():
    """Return the media whose ranking is missing or a day old."""
    fresh = set(
        CatalogList.objects.filter(
            kind=CatalogList.RANKING,
            fetched_at__gt=timezone.now() - RANKING_AGE,
        ).values_list("media_type", flat=True),
    )
    return [
        Wanted(default_source(media_type), media_type)
        for media_type in discover.MEDIA
        if media_type not in fresh
    ]


def pending_lists():
    """Return the starting titles whose recommendations are missing or old."""
    starts = {}
    for user in get_user_model().objects.filter(is_active=True):
        for media_type in discover.types_of(user):
            recent, liked = discover.seeds(user, media_type)
            for seed in (*recent, *liked):
                starts[seed.key] = Wanted(seed.source, seed.media_type, seed.media_id)
    fetched = {
        (row["source"], row["media_type"], row["media_id"]): row["fetched_at"]
        for row in CatalogList.objects.filter(
            kind=CatalogList.RECOMMENDATIONS,
        ).values("source", "media_type", "media_id", "fetched_at")
    }
    old = timezone.now() - LIST_AGE
    missing = [one for key, one in starts.items() if key not in fetched]
    due = sorted(
        (key for key in starts if key in fetched and fetched[key] < old),
        key=fetched.get,
    )
    return missing + [starts[key] for key in due]


def _recommendations(one):
    data = services.get_media_metadata(one.media_type, one.media_id, one.source)
    return [
        {
            "media_id": str(entry["media_id"]),
            "title": entry["title"],
            "image": sources.clean_image(entry.get("image")),
        }
        for entry in (data.get("related") or {}).get("recommendations") or []
    ]


def pending_continuations():
    """Return the finished or liked titles whose continuation is missing or old."""
    wanted = {}
    for user in get_user_model().objects.filter(is_active=True):
        for media_type in discover.types_of(user):
            for start in completion.starts(
                user,
                media_type,
                discover.LIKED_SCORE,
                Status.COMPLETED.value,
            ):
                wanted[start.key] = Wanted(*start.key)
    fetched = {
        (row["source"], row["media_type"], row["media_id"]): row["fetched_at"]
        for row in CatalogList.objects.filter(
            kind=CatalogList.CONTINUATION,
        ).values("source", "media_type", "media_id", "fetched_at")
    }
    old = timezone.now() - CONTINUATION_AGE
    missing = [one for key, one in wanted.items() if key not in fetched]
    due = sorted(
        (key for key in wanted if key in fetched and fetched[key] < old),
        key=fetched.get,
    )
    return missing + [wanted[key] for key in due]


def _listed(entry, relation):
    return {
        "media_id": str(entry["media_id"]),
        "title": entry["title"],
        "image": sources.clean_image(entry.get("image")),
        "relation": relation,
    }


def _continuation(one):
    """Return what the provider puts after a title."""
    if one.media_type == MediaTypes.ANIME.value:
        return [
            _listed(entry, completion.SEQUEL) for entry in sources.sequels(one.media_id)
        ]
    data = services.get_media_metadata(one.media_type, one.media_id, one.source)
    related = data.get("related") or {}
    if one.media_type == MediaTypes.MOVIE.value:
        # Besides the recommendations, the only list is the collection, under
        # the collection's own name.
        parts = next(
            (found for name, found in related.items() if name != "recommendations"),
            [],
        )
        # A collection of one has nothing to follow.
        if len(parts) < 2:  # noqa: PLR2004
            return []
        return [_listed(entry, completion.COLLECTION) for entry in parts]

    series = igdb_series.series_of(one.media_id) or {"items": []}
    return [
        *(_listed(entry, completion.PART) for entry in series["items"]),
        *(
            _listed(entry, completion.EXPANSION)
            for name in ("standalone_expansions", "expansions")
            for entry in related.get(name) or []
        ),
    ]


def _on_screen():
    """Return the titles a user's screen needs that are in no list to fetch.

    What continues something of theirs, and what waits in their queue.
    """
    continuing, planned = {}, {}
    for user in get_user_model().objects.filter(is_active=True):
        types = discover.types_of(user)
        for key, _, entry, _ in completion.picks(
            user,
            [media_type for media_type in types if media_type in completion.MEDIA],
            dismissed=set(),
            liked_score=discover.LIKED_SCORE,
            seen_statuses=discover.SEEN,
            seen_status=Status.COMPLETED.value,
        ):
            continuing[key] = Wanted(*key, title=entry["title"], image=entry["image"])
        for one in discover.queue(user, types, set()):
            # Titles typed by hand have nobody to ask about.
            if one.source == default_source(one.media_type):
                key = (one.source, one.media_type, one.media_id)
                planned[key] = Wanted(*key, title=one.title, image=one.image)
    return continuing, planned


def pending_titles():
    """Return the titles to be asked about, the most seen first."""
    listed = {}
    weight = Counter()
    continuing, planned = _on_screen()
    for found, worth in ((continuing, 500), (planned, 2)):
        for key, wanted in found.items():
            listed[key] = wanted
            weight[key] += worth
    for row in CatalogList.objects.exclude(kind=CatalogList.CONTINUATION):
        # What is popular is on screen for everyone: it comes first.
        worth = 1000 if row.kind == CatalogList.RANKING else 1
        for entry in row.entries:
            key = (row.source, row.media_type, str(entry["media_id"]))
            weight[key] += worth
            listed[key] = Wanted(*key, title=entry["title"], image=entry["image"])

    now = timezone.now()
    today = timezone.localdate()
    known = {
        (source, media_type, media_id): (checked_at, released)
        for source, media_type, media_id, checked_at, released in (
            CatalogTitle.objects.values_list(
                "source",
                "media_type",
                "media_id",
                "checked_at",
                "release_date",
            )
        )
    }

    def due(key):
        checked_at, released = known[key]
        coming = released is not None and released > today
        return checked_at < now - (COMING_AGE if coming else TITLE_AGE)

    missing = sorted(
        (key for key in listed if key not in known),
        key=lambda key: -weight[key],
    )
    old = sorted(
        (key for key in listed if key in known and due(key)),
        key=lambda key: known[key][0],
    )
    return [listed[key] for key in (*missing, *old)]


def _day(text):
    """Read a provider's date; MyAnimeList may tell only the month or the year."""
    if not text:
        return None
    try:
        parts = [int(part) for part in str(text)[:10].split("-")]
        return date(*[*parts, 1, 1][:3])
    except (TypeError, ValueError):
        return None


def _hidden(one, data, genres):
    info = data.get("details") or {}
    if one.media_type == MediaTypes.GAME.value:
        return EROTIC_THEME in (info.get("themes") or []) and not settings.IGDB_NSFW
    if one.media_type != MediaTypes.TV.value:
        return False
    japanese = (
        "Japanese" in (info.get("languages") or []) or info.get("country") == "Japan"
    )
    return japanese and sources.animation_name() in genres


def _details(one):
    """Return what is stored of one title."""
    data = services.get_media_metadata(one.media_type, one.media_id, one.source)
    info = data.get("details") or {}
    genres = [str(name) for name in data.get("genres") or [] if name]
    if one.media_type == MediaTypes.GAME.value:
        times = time_to_beat(data.get("time_to_beat") or {})
        minutes = times and times["normal"]
    else:
        minutes = read_minutes(info.get("runtime"))
        if minutes is None and one.media_type == MediaTypes.TV.value:
            minutes = _usual_episode(
                SimpleNamespace(media_id=one.media_id, source=one.source),
            )
    synopsis = data.get("synopsis") or ""
    image = sources.clean_image(data.get("image")) or one.image
    return {
        "title": data.get("title") or one.title,
        "image": image,
        "release_date": _day(
            info.get("release_date")
            or info.get("first_air_date")
            or info.get("start_date"),
        ),
        "genres": genres[:MOST_GENRES],
        "minutes": minutes,
        "episodes": data.get("max_progress")
        if one.media_type in discover.EPISODIC
        else None,
        "synopsis": "" if synopsis == NO_SYNOPSIS else synopsis,
        "hidden": _hidden(one, data, genres),
    }


def _store_title(one, known):
    if known is None:
        # The provider knows nothing of it: kept, so it is not asked again soon.
        known = {"title": one.title, "image": one.image, "hidden": True}
    image = known["image"]
    old = CatalogTitle.objects.filter(
        source=one.source,
        media_type=one.media_type,
        media_id=one.media_id,
    ).first()
    if old and old.image == image and old.background:
        colors = old.background, old.accent, old.text
    elif image and not known.get("hidden"):
        colors = covers.colors_of(image)
    else:
        colors = "", "", ""
    CatalogTitle.objects.update_or_create(
        source=one.source,
        media_type=one.media_type,
        media_id=one.media_id,
        defaults={
            **known,
            "background": colors[0],
            "accent": colors[1],
            "text": colors[2],
            "checked_at": timezone.now(),
        },
    )


def fill(seconds=None):
    """Fetch what is missing or old; return how much, and who did not answer."""
    end = None if seconds is None else time.monotonic() + seconds
    down = set()
    done = Counter()

    for one, entries in _ask_all(
        pending_rankings(),
        lambda wanted: sources.popular(wanted.media_type),
        down,
        end,
    ):
        if entries:
            _store_list(one, CatalogList.RANKING, entries)
            done["rankings"] += 1

    for one, entries in _ask_all(pending_lists(), _recommendations, down, end):
        _store_list(one, CatalogList.RECOMMENDATIONS, entries or [])
        done["lists"] += 1

    def titles():
        for one, known in _ask_all(pending_titles(), _details, down, end):
            _store_title(one, known)
            done["titles"] += 1

    titles()
    # After the suggestions, which everyone sees: there is one of these per
    # finished film. Then the titles they brought.
    for one, entries in _ask_all(pending_continuations(), _continuation, down, end):
        _store_list(one, CatalogList.CONTINUATION, entries or [])
        done["continuations"] += 1
    if done["continuations"]:
        titles()

    return done, down
