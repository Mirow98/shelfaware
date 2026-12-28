"""A month of Calendário: what comes out and what was consumed, day by day.

Releases are those of Yamtrack's calendar, by its own rule of which titles are
followed. Nothing here asks a provider or changes anything.
"""

from datetime import timedelta

from django.apps import apps
from django.utils import timezone

from app.models import TV, Anime, Episode, Item, MediaTypes, Status
from app.templatetags.app_tags import media_url
from events.models import Event
from shelfaware import activity, anime_marks, lists, states
from shelfaware.home import current_scores, has_time, release_order
from shelfaware.library import enabled_types, spine_colors
from shelfaware.models import ItemDuration

# Their releases are numbered, and seen when the progress reaches the number.
NUMBERED_TYPES = (
    MediaTypes.ANIME.value,
    MediaTypes.MANGA.value,
    MediaTypes.COMIC.value,
    MediaTypes.BOOK.value,
    MediaTypes.BOARDGAME.value,
)


def month(user, month=None, media=None):
    """Return the days of a month that have something, and the titles named.

    `month` is its first day; the current month when absent.
    """
    today = timezone.localdate()
    first = month or today.replace(day=1)
    last = (first + timedelta(days=31)).replace(day=1) - timedelta(days=1)
    types = [value for value in enabled_types(user) if media in (None, value)]

    days = {}

    def day_of(day):
        return days.setdefault(
            day,
            {"date": day, "done": [], "releases": [], "added": [], "goals": []},
        )

    for day, done in _consumed(user, first, last, types):
        day_of(day)["done"].append(done)
    for day, release in _releases(user, first, last, types):
        day_of(day)["releases"].append(release)
    for day, item_id in _added(user, first, last, types):
        day_of(day)["added"].append(item_id)
    # The day a goal ends; with a media chosen, the goals that have it.
    for day, list_id, name, medias in lists.goals_ending(user, first, last):
        if media is None or media in medias:
            day_of(day)["goals"].append({"id": list_id, "name": name})

    named = {
        item_id
        for content in days.values()
        for item_id in (
            *(one["title"] for one in content["done"]),
            *(one["title"] for one in content["releases"]),
            *content["added"],
        )
    }
    return {
        "month": first,
        "today": today,
        "week_start": user.week_start_day,
        "titles": cards(named),
        "days": [days[day] for day in sorted(days)],
    }


def _model(media_type):
    return apps.get_model("app", media_type)


def _consumed(user, first, last, types):
    """Return (day, what was done with one title that day)."""
    together = {}
    for one in activity.done(user, first, last, types):
        together.setdefault((one.day, one.media_type, one.item_id), []).append(one)
    if not together:
        return []

    parts = {
        one.part_id
        for group in together.values()
        for one in group
        if one.media_type != MediaTypes.GAME.value
    }
    durations = dict(
        ItemDuration.objects.filter(
            item_id__in=parts,
            minutes__isnull=False,
        ).values_list("item_id", "minutes"),
    )
    episode_numbers = {
        item_id: (season, number)
        for item_id, season, number in Item.objects.filter(
            id__in=parts,
            media_type=MediaTypes.EPISODE.value,
        ).values_list("id", "season_number", "episode_number")
    }
    titles = {(media_type, item_id) for _, media_type, item_id in together}
    finished = _finished_on(user, titles)
    scores = current_scores(user, titles)

    found = []
    for (day, media_type, item_id), group in together.items():
        amount = sum(one.amount for one in group)
        minutes = None
        if media_type == MediaTypes.GAME.value:
            minutes = amount
        else:
            known = [
                one.amount * durations[one.part_id]
                for one in group
                if one.part_id in durations
            ]
            minutes = sum(known) if known else None
        reached = [one for one in group if one.upto is not None]
        # A film is whole each time it is watched.
        whole = media_type == MediaTypes.MOVIE.value
        done = whole or day in finished.get((media_type, item_id), ())
        score = scores.get((media_type, item_id))
        found.append(
            (
                day,
                {
                    "title": item_id,
                    "amount": amount,
                    "minutes": minutes,
                    "episodes": [
                        {"season": season, "number": number}
                        for season, number in sorted(
                            episode_numbers[one.part_id]
                            for one in group
                            if one.part_id in episode_numbers
                        )
                    ],
                    "first": min(
                        (one.upto - one.amount + 1 for one in reached),
                        default=None,
                    ),
                    "last": max((one.upto for one in reached), default=None),
                    # Episodes of an anime may not be in a row.
                    "numbers": sorted({one.upto for one in reached})
                    if media_type == MediaTypes.ANIME.value
                    else [],
                    "finished": done,
                    "score": float(score) if done and score is not None else None,
                },
            ),
        )
    return found


def _finished_on(user, titles):
    """Return, per (media type, item id), the days on which it was finished.

    A series has no end date: a completed one was finished with its latest
    episode. Films are not asked about.
    """
    wanted = {}
    for media_type, item_id in titles:
        if media_type != MediaTypes.MOVIE.value:
            wanted.setdefault(media_type, set()).add(item_id)

    finished = {}

    def add(media_type, item_id, when):
        if when:
            day = timezone.localtime(when).date()
            finished.setdefault((media_type, item_id), set()).add(day)

    for media_type, ids in wanted.items():
        if media_type == MediaTypes.TV.value:
            completed = TV.objects.filter(
                user=user,
                item_id__in=ids,
                status=Status.COMPLETED.value,
            ).values_list("id", "item_id")
            for show_id, item_id in completed:
                latest = (
                    Episode.objects.filter(
                        related_season__related_tv_id=show_id,
                        related_season__item__season_number__gt=0,
                        end_date__isnull=False,
                    )
                    .order_by("-end_date")
                    .values_list("end_date", flat=True)
                    .first()
                )
                add(media_type, item_id, latest)
            continue
        ended = _model(media_type).objects.filter(
            user=user,
            item_id__in=ids,
            status=Status.COMPLETED.value,
        )
        for item_id, when in ended.values_list("item_id", "end_date"):
            add(media_type, item_id, when)
    return finished


def _releases(user, first, last, types):
    """Return (day, release) for the titles Yamtrack's calendar follows."""
    events = {}
    for event in Event.objects.get_user_events(user, first, last):
        # Repeated entries of a title repeat its events.
        events[event.id] = event

    wanted = []
    for event in sorted(events.values(), key=release_order):
        item = event.item
        kind = (
            MediaTypes.TV.value
            if item.media_type == MediaTypes.SEASON.value
            else item.media_type
        )
        if kind in types:
            wanted.append((kind, event))

    series = {
        (source, media_id): item_id
        for item_id, source, media_id in Item.objects.filter(
            media_type=MediaTypes.TV.value,
            media_id__in=[
                event.item.media_id
                for kind, event in wanted
                if kind == MediaTypes.TV.value
            ],
        ).values_list("id", "source", "media_id")
    }
    seen = _seen(user, wanted)
    mark = _markable(user, wanted)
    ours = states.of(user, [event.item_id for _, event in wanted])

    found = []
    for kind, event in wanted:
        item = event.item
        item_id = (
            series.get((item.source, item.media_id))
            if kind == MediaTypes.TV.value
            else item.id
        )
        if not item_id:
            continue
        watched = seen(kind, event)
        status = None if watched else mark(kind, event, item_id)
        # What marking it undoes to: our own status comes back with it.
        status = status and states.shown(status, ours.get(item_id))
        found.append(
            (
                timezone.localtime(event.datetime).date(),
                {
                    "title": item_id,
                    "season": item.season_number,
                    "number": event.content_number,
                    "time": event.datetime if has_time(event) else None,
                    "seen": watched,
                    "can_mark": status is not None,
                    "status": status,
                },
            ),
        )
    return found


def _markable(user, releases):
    """Return the status of a title whose release can be marked from here.

    A released episode of a series can; of an anime, only the next one, after
    the highest watched. Anything else answers None.
    """
    shows = dict(
        TV.objects.filter(
            user=user,
            item__media_id__in=[
                event.item.media_id
                for kind, event in releases
                if kind == MediaTypes.TV.value
            ],
        )
        .order_by("created_at", "id")
        .values_list("item_id", "status"),
    )
    followed = [
        event.item_id for kind, event in releases if kind == MediaTypes.ANIME.value
    ]
    numbers = anime_marks.watched_by_item(user, followed)
    anime = {
        item_id: (status, numbers[item_id])
        # The newest entry, which comes last, is the one marked.
        for item_id, status in Anime.objects.filter(user=user, item_id__in=followed)
        .order_by("created_at", "id")
        .values_list("item_id", "status")
    }
    now = timezone.now()

    def mark(kind, event, item_id):
        out = (
            event.datetime <= now
            if has_time(event)
            else (timezone.localtime(event.datetime).date() <= timezone.localdate())
        )
        if not out or event.content_number is None:
            return None
        if kind == MediaTypes.TV.value:
            return shows.get(item_id)
        status, numbers = anime.get(item_id, (None, set()))
        return (
            status if anime_marks.following(numbers) == event.content_number else None
        )

    return mark


def _anime_watched(user, item_ids):
    """Return the episodes watched of each anime, in any of its entries."""
    rows = list(
        Anime.objects.filter(user=user, item_id__in=item_ids or []).values_list(
            "id",
            "item_id",
            "progress",
        ),
    )
    found = anime_marks.watched((pk, progress) for pk, _, progress in rows)
    numbers = {}
    for entry_id, item_id, _ in rows:
        numbers.setdefault(item_id, set()).update(found[entry_id])
    return numbers


def _seen(user, releases):
    """Return a test of whether a release of these has been seen."""
    episodes = set(
        Episode.objects.filter(
            related_season__user=user,
            item__media_id__in=[
                event.item.media_id
                for kind, event in releases
                if kind == MediaTypes.TV.value
            ],
        ).values_list(
            "item__source",
            "item__media_id",
            "item__season_number",
            "item__episode_number",
        ),
    )

    others = {}
    for kind, event in releases:
        if kind != MediaTypes.TV.value:
            others.setdefault(kind, set()).add(event.item_id)
    entries = {}
    for kind, ids in others.items():
        rows = _model(kind).objects.filter(user=user, item_id__in=ids)
        for item_id, status, progress in rows.values_list(
            "item_id",
            "status",
            "progress",
        ):
            entries.setdefault(item_id, []).append((status, progress or 0))

    numbers = _anime_watched(user, others.get(MediaTypes.ANIME.value))

    def seen(kind, event):
        item = event.item
        if kind == MediaTypes.TV.value:
            key = (
                item.source,
                item.media_id,
                item.season_number,
                event.content_number,
            )
            return key in episodes
        mine = entries.get(event.item_id, [])
        if any(status == Status.COMPLETED.value for status, _ in mine):
            return True
        if kind == MediaTypes.MOVIE.value:
            return False
        if kind == MediaTypes.ANIME.value:
            return (event.content_number or 1) in numbers.get(event.item_id, ())
        if kind == MediaTypes.GAME.value:
            return any(
                status == Status.IN_PROGRESS.value or progress
                for status, progress in mine
            )
        return any(progress >= (event.content_number or 1) for _, progress in mine)

    return seen


def _added(user, first, last, types):
    """Return (day, item id) for each title that entered the list to see."""
    start = activity.midnight(first)
    end = activity.midnight(last + timedelta(days=1))
    found = []
    held = set(states.held(user).values_list("item_id", flat=True))
    for media_type in types:
        model = _model(media_type)
        # What was removed since leaves with its entry.
        mine = dict(model.objects.filter(user=user).values_list("id", "item_id"))
        created = model.history.model.objects.filter(
            history_type="+",
            status=Status.PLANNING.value,
            history_date__gte=start,
            history_date__lt=end,
        ).values_list("id", "history_date")
        for entry_id, when in created.order_by("history_date", "history_id"):
            if entry_id in mine and mine[entry_id] not in held:
                found.append((timezone.localtime(when).date(), mine[entry_id]))
    # Once a day, however many entries the title has.
    return list(dict.fromkeys(found))


def cards(item_ids):
    """Return what is needed to draw and open each title."""
    items = Item.objects.filter(id__in=item_ids).select_related("shelfaware_look")
    return [
        {
            "id": item.id,
            "media_type": item.media_type,
            "source": item.source,
            "media_id": item.media_id,
            "title": item.title,
            "image": item.image,
            "colors": spine_colors(item),
            "yamtrack_url": media_url(item),
        }
        for item in items
    ]
