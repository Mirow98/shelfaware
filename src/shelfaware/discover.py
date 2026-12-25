"""The suggestions: what to start, and what is popular.

Everything here is read from what is stored (see discover_fill.py); no provider
is asked while answering. The providers already say what resembles what: this
only chooses the titles to start from, removes what the user has or dismissed,
and names the reason.
"""

import hashlib
import secrets
from collections import Counter
from dataclasses import dataclass
from datetime import timedelta

from django.apps import apps
from django.db.models import Q
from django.utils import timezone

from app.models import Item, MediaTypes, Status
from events.models import Event
from shelfaware import completion, states
from shelfaware.catalogue import default_source, owned
from shelfaware.library import KEYS, enabled_types, title_rows
from shelfaware.models import (
    CatalogList,
    CatalogTitle,
    Dismissed,
    Favorite,
    ItemDuration,
    ItemInfo,
)
from shelfaware.sources import unique

MEDIA = (
    MediaTypes.MOVIE.value,
    MediaTypes.TV.value,
    MediaTypes.ANIME.value,
    MediaTypes.GAME.value,
)
# Those measured by their number of episodes.
EPISODIC = (MediaTypes.TV.value, MediaTypes.ANIME.value)

_SEEN = (Status.COMPLETED.value, Status.IN_PROGRESS.value)
# What says the user knows a title. Most games are left paused, not finished.
SEEN = {
    MediaTypes.MOVIE.value: _SEEN,
    MediaTypes.TV.value: _SEEN,
    MediaTypes.ANIME.value: _SEEN,
    MediaTypes.GAME.value: (*_SEEN, Status.PAUSED.value),
}

# Titles a media starts from: the latest, and the favourites or best scored.
SEEDS = 10
LIKED_SCORE = 8

FEATURED = 20
SHELF_MOST = 20
SHELF_LEAST = 4
SHELVES = 6
VARIETY_PER_MEDIA = 2
# A genre under this share of what was seen is one the user hardly sees.
RARE = 0.05
MIXED = 3
NIGHT_MINUTES = 180
WEEKEND_MINUTES = 720
TIMES = ("any", "night", "weekend", "weeks")
ORIGINS = ("queue", "held", "new")
TASTE = 5
RANKING = 10
# How long "Agora não" keeps a title away.
SKIPPED_FOR = timedelta(days=7)

MODES = ("all", "taste", "genres")
BASES = ("mixed", "recent", "favorite", "variety", "queue")


@dataclass(frozen=True)
class Seed:
    """A title of the user that suggestions start from."""

    media_type: str
    source: str
    media_id: str
    item_id: int
    title: str
    # "seen", "played", "favorite" or "score": why it counts.
    kind: str
    score: float | None = None

    @property
    def key(self):
        """Identify the title at its provider."""
        return (self.source, self.media_type, self.media_id)

    def reason(self):
        """Say why something that resembles this title is suggested."""
        return _reason(self.kind, title=self.title, score=self.score)


def _reason(kind, *, title=None, score=None, genre=None, media_type=None):
    return {
        "kind": kind,
        "title": title,
        "score": score,
        "genre": genre,
        "media_type": media_type,
    }


def types_of(user, media=None):
    """Return the media types suggested: the one asked, or all the user uses."""
    enabled = [value for value in enabled_types(user) if value in MEDIA]
    if media is None:
        return enabled
    return [media] if media in enabled else []


def seeds(user, media_type):
    """Return the latest titles of a media and the ones the user liked most."""
    rows = sorted(title_rows(user, media_type), key=KEYS["finished"])
    source = default_source(media_type)
    ids = dict(
        Item.objects.filter(
            id__in=[row.item_id for row in rows],
            source=source,
        ).values_list("id", "media_id"),
    )
    # Titles typed by hand are left out: there is nobody to ask about them.
    rows = [row for row in rows if row.item_id in ids]
    verb = "played" if media_type == MediaTypes.GAME.value else "seen"

    def seed(row, kind, score=None):
        return Seed(
            media_type=media_type,
            source=source,
            media_id=ids[row.item_id],
            item_id=row.item_id,
            title=row.title,
            kind=kind,
            score=score,
        )

    recent = [seed(row, verb) for row in rows if row.status in SEEN[media_type]]

    marked = set(Favorite.objects.filter(user=user).values_list("item_id", flat=True))
    liked = [seed(row, "favorite") for row in rows if row.item_id in marked]
    scored = [
        row
        for row in rows
        if row.item_id not in marked
        and row.score is not None
        and row.score >= LIKED_SCORE
    ]
    # Stable: among equal scores, the latest stays first.
    scored.sort(key=lambda row: -row.score)
    liked += [seed(row, "score", float(row.score)) for row in scored]
    return recent[:SEEDS], liked[:SEEDS]


def _interleave(groups):
    """Take one of each group in turn, so no media crowds out the others."""
    longest = max((len(group) for group in groups), default=0)
    return [
        group[index]
        for index in range(longest)
        for group in groups
        if index < len(group)
    ]


def _order(*parts):
    """Shuffle the same way all day, and another way tomorrow."""
    text = ":".join(str(part) for part in (timezone.localdate(), *parts))
    return hashlib.sha256(text.encode()).hexdigest()


class Pool:
    """What may be suggested to one user, loaded once per request."""

    def __init__(self, user, types):
        """Read the user's seeds and what is stored about them."""
        self.user = user
        self.types = types
        per_media = [seeds(user, media_type) for media_type in types]
        self.recent = _interleave([recent for recent, _ in per_media])
        self.liked = _interleave([liked for _, liked in per_media])

        self.lists = {}
        self.rankings = {}
        for row in CatalogList.objects.filter(media_type__in=types):
            if row.kind == CatalogList.RANKING:
                self.rankings[row.media_type] = row
            elif row.kind == CatalogList.RECOMMENDATIONS:
                self.lists[(row.source, row.media_type, row.media_id)] = row.entries

        self.titles = {
            (row.source, row.media_type, row.media_id): row
            for row in CatalogTitle.objects.filter(media_type__in=types)
        }
        self.dismissed = set(
            Dismissed.objects.filter(
                Q(until__isnull=True) | Q(until__gt=timezone.now()),
                user=user,
            ).values_list("source", "media_type", "media_id"),
        )
        self.taken = set(self.dismissed)
        for media_type in types:
            mine = apps.get_model("app", media_type).objects.filter(user=user)
            self.taken.update(
                (source, media_type, media_id)
                for source, media_id in mine.values_list(
                    "item__source",
                    "item__media_id",
                )
            )

    def available(self, key):
        """Return the title when it can be suggested: known, new and welcome."""
        if key in self.taken:
            return None
        title = self.titles.get(key)
        return title if title and not title.hidden else None

    def similar(self, seed):
        """Return what resembles a seed, in the provider's order."""
        keys = [
            (seed.source, seed.media_type, str(entry["media_id"]))
            for entry in self.lists.get(seed.key, [])
        ]
        return [title for key in keys if (title := self.available(key))]

    def popular(self, media_type):
        """Return the popular titles of a media that can be suggested."""
        ranking = self.rankings.get(media_type)
        if not ranking:
            return []
        keys = [
            (ranking.source, media_type, str(entry["media_id"]))
            for entry in unique(ranking.entries)
        ]
        return [title for key in keys if (title := self.available(key))]


def card(title, *, item_id=None, added_at=None):
    """Describe a stored title as the front shows it."""
    released = title.release_date
    return {
        "media_type": title.media_type,
        "source": title.source,
        "media_id": title.media_id,
        "title": title.title,
        "image": title.image or None,
        "year": released.year if released else None,
        "released": bool(released and released <= timezone.localdate()),
        "genres": title.genres,
        "minutes": title.minutes,
        "episodes": title.episodes,
        "synopsis": title.synopsis,
        "colors": {
            "background": title.background,
            "accent": title.accent,
            "text": title.text,
        }
        if title.background
        else None,
        "item_id": item_id,
        "added_at": added_at,
    }


def candidates(pool):
    """Return (title, reason) for every title that could be featured.

    Those most of the user's titles lead to come first; then what is popular,
    for who has little history.
    """
    found = {}
    for seed in [*pool.recent, *pool.liked]:
        for title in pool.similar(seed):
            key = (title.source, title.media_type, title.media_id)
            # The first to lead here gives the reason: the latest before liked.
            entry = found.setdefault(key, (title, seed, set()))
            entry[2].add(seed.key)
    ranked = sorted(
        found.items(),
        key=lambda pair: (-len(pair[1][2]), _order(pool.user.id, *pair[0])),
    )
    result = [(title, seed.reason()) for _, (title, seed, _) in ranked]

    popular = _interleave([pool.popular(media_type) for media_type in pool.types])
    result += [
        (title, _reason("popular"))
        for title in popular
        if (title.source, title.media_type, title.media_id) not in found
    ]
    return result


def featured(pool, page=0):
    """Return the titles shown one at a time, and whether there are others.

    Each `page` is the next twenty, going round when they run out.
    """
    found = candidates(pool)
    renewable = len(found) > FEATURED
    if renewable:
        start = page * FEATURED % len(found)
        found = (found + found)[start : start + FEATURED]
    return [card(title) | {"reason": reason} for title, reason in found], renewable


def _shelf(base, reason, titles):
    return {
        "base": base,
        "reason": reason,
        "cards": [card(title) for title in titles[:SHELF_MOST]],
    }


def _seed_shelves(pool, base, seeds_):
    shelves = []
    for seed in seeds_:
        titles = pool.similar(seed)
        if len(titles) >= SHELF_LEAST:
            shelves.append(_shelf(base, seed.reason(), titles))
        if len(shelves) == SHELVES:
            break
    return shelves


def seen_genres(user, media_type):
    """Count the genres of what the user knows of a media."""
    model = apps.get_model("app", media_type)
    seen = model.objects.filter(user=user, status__in=SEEN[media_type])
    listed = [
        genres
        for genres in ItemInfo.objects.filter(
            item_id__in=seen.values("item_id"),
        ).values_list("genres", flat=True)
        if genres
    ]
    return Counter(name for genres in listed for name in genres), len(listed)


def _variety_shelves(pool):
    """Gather, per media, what is of a genre the user hardly ever sees."""
    groups = []
    for media_type in pool.types:
        counts, total = seen_genres(pool.user, media_type)
        if not total:
            continue
        titles = {title.media_id: title for title in pool.popular(media_type)}
        for seed in [*pool.recent, *pool.liked]:
            if seed.media_type == media_type:
                titles |= {title.media_id: title for title in pool.similar(seed)}
        by_genre = {}
        for media_id in sorted(titles, key=lambda one: _order(media_type, one)):
            for name in titles[media_id].genres:
                if counts[name] / total < RARE:
                    by_genre.setdefault(name, []).append(titles[media_id])
        rare = sorted(
            (name for name, found in by_genre.items() if len(found) >= SHELF_LEAST),
            key=lambda name: _order(pool.user.id, media_type, name),
        )
        groups.append(
            [
                _shelf(
                    "variety",
                    _reason("variety", genre=name, media_type=media_type),
                    by_genre[name],
                )
                for name in rare[:VARIETY_PER_MEDIA]
            ],
        )
    return _interleave(groups)[:SHELVES]


@dataclass
class Planned:
    """A title of the queue, with what says how long it takes."""

    media_type: str
    source: str
    media_id: str
    item_id: int
    title: str
    image: str
    added_at: object
    genres: list
    minutes: int | None = None
    episodes: int | None = None

    @property
    def total(self):
        """Return the minutes the whole of it takes, None when unknown."""
        return _whole(self.media_type, self.minutes, self.episodes)

    def card(self):
        """Describe it as the front shows a suggestion."""
        return {
            "media_type": self.media_type,
            "source": self.source,
            "media_id": self.media_id,
            "title": self.title,
            "image": self.image or None,
            "year": None,
            "released": True,
            "genres": self.genres,
            "minutes": self.minutes,
            "episodes": self.episodes,
            "synopsis": "",
            "colors": None,
            "item_id": self.item_id,
            "added_at": self.added_at,
        }


def queue(user, types, dismissed, known=None, *, held=False):
    """Return the planned titles that are out and were not dismissed.

    `known` are stored titles, for what nothing else says of a planned one.
    With `held`, what is owned or wanted comes instead of the queue (spec 0014).
    """
    found = {}
    shelved = states.held(user)
    for media_type in types:
        model = apps.get_model("app", media_type)
        planned = model.objects.filter(user=user, status=Status.PLANNING.value)
        entries = (
            (
                planned.filter(item_id__in=shelved)
                if held
                else planned.exclude(item_id__in=shelved)
            )
            .order_by("created_at", "id")
            .values_list(
                "item_id",
                "item__source",
                "item__media_id",
                "item__title",
                "item__image",
                "created_at",
            )
        )
        for item_id, source, media_id, title, image, added_at in entries:
            if (source, media_type, media_id) in dismissed or item_id in found:
                continue
            found[item_id] = Planned(
                media_type,
                source,
                media_id,
                item_id,
                title,
                image if image.startswith("http") else "",
                added_at,
                genres=[],
            )

    # Out: something of it has a past date, or nothing has a date at all.
    events = Event.objects.filter(item_id__in=found)
    past = set(
        events.filter(datetime__lte=timezone.now()).values_list("item_id", flat=True),
    )
    for item_id in set(events.values_list("item_id", flat=True)) - past:
        found.pop(item_id, None)

    for item_id, minutes in ItemDuration.objects.filter(item_id__in=found).values_list(
        "item_id",
        "minutes",
    ):
        found[item_id].minutes = minutes
    for item_id, genres, episodes in ItemInfo.objects.filter(
        item_id__in=found,
    ).values_list("item_id", "genres", "episodes"):
        found[item_id].genres = genres
        found[item_id].episodes = episodes
    # Yamtrack's fork jobs only ask about what was watched or played: what is
    # planned is asked for the suggestions.
    for one in found.values():
        stored = (known or {}).get((one.source, one.media_type, one.media_id))
        if stored:
            one.genres = one.genres or stored.genres
            one.minutes = one.minutes or stored.minutes
            one.episodes = one.episodes or stored.episodes
    return list(found.values())


def _queue_shelves(pool):
    planned = queue(pool.user, pool.types, pool.dismissed, pool.titles)
    if not planned:
        return []
    watching = Counter(
        name
        for genres in ItemInfo.objects.filter(
            item_id__in=[seed.item_id for seed in pool.recent],
        ).values_list("genres", flat=True)
        for name in genres
    )

    def shuffled(one):
        return _order(pool.user.id, one.item_id)

    def shared(one):
        return sum(watching[name] for name in one.genres)

    kinds = (
        (
            "queue_night",
            sorted(
                (one for one in planned if one.total and one.total <= NIGHT_MINUTES),
                key=shuffled,
            ),
        ),
        (
            "queue_match",
            sorted(
                (one for one in planned if shared(one)),
                key=lambda one: (-shared(one), shuffled(one)),
            ),
        ),
        ("queue_old", sorted(planned, key=lambda one: one.added_at)),
    )
    return [
        {
            "base": "queue",
            "reason": _reason(kind),
            "cards": [one.card() for one in found[:SHELF_MOST]],
        }
        for kind, found in kinds
        if len(found) >= SHELF_LEAST
    ]


def _shelves(pool, base):
    if base == "recent":
        return _seed_shelves(pool, "recent", pool.recent)
    if base == "favorite":
        return _seed_shelves(pool, "favorite", pool.liked)
    if base == "variety":
        return _variety_shelves(pool)
    if base == "queue":
        return _queue_shelves(pool)

    # Mixed: one shelf of each kind, a different one every day.
    day = timezone.localdate().toordinal()
    kinds = [
        found
        for found in (
            _seed_shelves(pool, "recent", pool.recent),
            _seed_shelves(pool, "favorite", pool.liked),
            _variety_shelves(pool),
            _queue_shelves(pool),
        )
        if found
    ]
    one_each = [found[day % len(found)] for found in kinds]
    if len(one_each) > MIXED:
        # The kind left out changes with the day too.
        one_each.pop(day % len(one_each))
    return one_each


def dismissed_of(user):
    """Return what the user asked never to be suggested, the latest first."""
    return list(
        Dismissed.objects.filter(user=user, until__isnull=True)
        .order_by("-created_at", "-id")
        .values("media_type", "source", "media_id", "title"),
    )


def continuations(pool):
    """Return the cards of what continues something of the user."""
    found = completion.picks(
        pool.user,
        [media_type for media_type in pool.types if media_type in completion.MEDIA],
        dismissed=pool.dismissed,
        liked_score=LIKED_SCORE,
        seen_statuses=SEEN,
        seen_status=Status.COMPLETED.value,
    )
    cards = []
    for key, start, _, relation in found:
        # Without what the provider says of it there is no telling if it is out.
        title = pool.titles.get(key)
        if not title or title.hidden:
            continue
        released = title.release_date
        cards.append(
            (
                not (released and released <= timezone.localdate()),
                start.strength,
                card(title)
                | {
                    "release_date": released,
                    "relation": relation,
                    "why": start.why,
                    "score": start.score,
                    "start": {
                        "media_type": start.media_type,
                        "source": start.source,
                        "media_id": start.media_id,
                        "title": start.title,
                        "image": start.image or None,
                    },
                },
            ),
        )
    # What can be watched now comes first. The media take turns: there are far
    # more films finished than anything else.
    cards.sort(key=lambda one: one[:2])
    turns = Counter()
    ordered = []
    for place, (coming, _, data) in enumerate(cards):
        ordered.append((coming, turns[coming, data["media_type"]], place, data))
        turns[coming, data["media_type"]] += 1
    ordered.sort(key=lambda one: one[:3])
    return [one[3] for one in ordered[: completion.MOST]]


def screen(user, media=None, base="mixed", page=0):
    """Return the featured suggestions, the shelves and what to complete."""
    types = types_of(user, media)
    supported = bool(types)
    pool = Pool(user, types)
    cards, renewable = featured(pool, page)
    shelves = _shelves(pool, base)
    return {
        "supported": supported,
        # Nothing fetched yet for what is asked.
        "preparing": supported and not pool.titles,
        "featured": cards,
        "renewable": renewable,
        "shelves": shelves,
        "complete": continuations(pool),
        "dismissed": dismissed_of(user),
    }


def _whole(media_type, minutes, episodes):
    """Return the minutes all of a title takes, None when unknown."""
    if media_type in EPISODIC:
        return minutes * episodes if minutes and episodes else None
    return minutes


def options(user, origin, media=None):
    """Return everything "Decidir por mim" may draw, each with the time it takes.

    `origin` is "queue", what is planned and out, "held", what is owned or
    wanted and out, or "new", what is suggested.
    """
    pool = Pool(user, types_of(user, media))
    if origin in ("queue", "held"):
        found = []
        for one in queue(
            user,
            pool.types,
            pool.dismissed,
            pool.titles,
            held=origin == "held",
        ):
            data = one.card()
            stored = pool.titles.get((one.source, one.media_type, one.media_id))
            if stored:
                said = card(stored)
                data |= {name: said[name] for name in ("year", "synopsis", "colors")}
            data |= {"total": one.total, "reason": None}
            found.append(data)
        ours = states.of(user, [data["item_id"] for data in found])
        for data in found:
            data["status"] = ours.get(data["item_id"], Status.PLANNING.value)
        return found
    return [
        card(title)
        | {
            "total": _whole(title.media_type, title.minutes, title.episodes),
            "reason": reason,
        }
        for title, reason in candidates(pool)
        # What is not out cannot be started.
        if title.release_date and title.release_date <= timezone.localdate()
    ]


def _fits(total, time):
    if time == "any":
        return True
    # Unknown time only when any will do.
    if total is None:
        return False
    if time == "night":
        return total <= NIGHT_MINUTES
    if time == "weekend":
        return NIGHT_MINUTES < total <= WEEKEND_MINUTES
    return total > WEEKEND_MINUTES


def key_of(data):
    """Name a title as the front does."""
    return f"{data['source']}:{data['media_type']}:{data['media_id']}"


def draw(user, *, origin="queue", time="any", media=None, genre="", seen=()):
    """Draw one title for "Decidir por mim".

    `seen` are the titles already drawn with these answers, the latest last: none
    comes back before all were shown.
    """
    found = options(user, origin, media)
    fitting = [
        one
        for one in found
        if _fits(one["total"], time) and (not genre or genre in one["genres"])
    ]
    shown = set(seen)
    left = [one for one in fitting if key_of(one) not in shown]
    restarted = bool(fitting) and not left
    if restarted:
        # Going round again, but not with the one on screen.
        left = [one for one in fitting if key_of(one) != seen[-1]] or fitting
    return {
        "count": len(fitting),
        "genres": sorted({name for one in found for name in one["genres"]}),
        "restarted": restarted,
        "pick": secrets.choice(left) if left else None,
    }


def ranking(user, media_type, mode="all", genres=()):
    """Return the ten most popular of a media, filtered by taste or genres.

    The positions are those of the whole ranking: filtering leaves gaps.
    """
    stored = CatalogList.objects.filter(
        kind=CatalogList.RANKING,
        media_type=media_type,
    ).first()
    entries = unique(stored.entries) if stored else []
    source = default_source(media_type)
    ids = [str(entry["media_id"]) for entry in entries]
    titles = {
        title.media_id: title
        for title in CatalogTitle.objects.filter(
            source=source,
            media_type=media_type,
            media_id__in=ids,
        )
    }
    entries = [
        entry
        for entry in entries
        if not ((found := titles.get(str(entry["media_id"]))) and found.hidden)
    ]

    counts, _ = seen_genres(user, media_type)
    taste = [name for name, _ in counts.most_common(TASTE)]
    wanted = set(taste if mode == "taste" else genres if mode == "genres" else ())
    mine = owned(user, media_type, source, ids)
    ours = states.of(user, [entry.item_id for entry in mine.values()])

    results = []
    for position, entry in enumerate(entries, start=1):
        media_id = str(entry["media_id"])
        title = titles.get(media_id)
        names = title.genres if title else []
        # With no genre chosen, or no taste to go by, nothing is filtered.
        if wanted and not wanted.intersection(names):
            continue
        own = mine.get(media_id)
        results.append(
            {
                "position": position,
                "media_type": media_type,
                "source": source,
                "media_id": media_id,
                "title": title.title if title else entry["title"],
                "image": (title.image if title else entry["image"]) or None,
                "year": title.release_date.year
                if title and title.release_date
                else None,
                "genres": names,
                "item_id": own.item_id if own else None,
                "status": states.shown(own.status, ours.get(own.item_id))
                if own
                else None,
                "score": float(own.score) if own and own.score is not None else None,
            },
        )
        if len(results) == RANKING:
            break

    offered = {
        name
        for entry in entries
        if (title := titles.get(str(entry["media_id"])))
        for name in title.genres
    }
    return {
        "preparing": not stored,
        "genres": sorted(offered),
        "taste": taste,
        "results": results,
    }


def dismiss(user, media_type, source, media_id, title, *, later=False):
    """Stop suggesting this title to the user, ever or for a while."""
    Dismissed.objects.update_or_create(
        user=user,
        media_type=media_type,
        source=source,
        media_id=media_id,
        defaults={
            "title": title,
            "until": timezone.now() + SKIPPED_FOR if later else None,
        },
    )


def undismiss(user, media_type, source, media_id):
    """Let the title be suggested again."""
    Dismissed.objects.filter(
        user=user,
        media_type=media_type,
        source=source,
        media_id=media_id,
    ).delete()
