"""What continues something the user finished or liked.

Films follow their collection, anime their sequel, games the next part of the
series and the expansions. Series have nothing here: a new season shows up on
Início and in the calendar. As the rest of the suggestions, what each title is
followed by is fetched ahead (see discover_fill.py).
"""

from dataclasses import dataclass

from django.apps import apps

from app.models import Item, MediaTypes
from shelfaware.catalogue import default_source
from shelfaware.library import KEYS, title_rows
from shelfaware.models import CatalogList, Favorite

# Series are left out on purpose.
MEDIA = (MediaTypes.MOVIE.value, MediaTypes.ANIME.value, MediaTypes.GAME.value)
MOST = 12

# How an entry continues the title it starts from.
COLLECTION = "collection"
SEQUEL = "sequel"
NEXT = "next"
EXPANSION = "expansion"
# Every game of a series; the one after the starting game is its NEXT.
PART = "part"


@dataclass(frozen=True)
class Start:
    """A title of the user that may have something after it."""

    media_type: str
    source: str
    media_id: str
    title: str
    image: str
    # "favorite", "score" or "finished": why it counts.
    why: str
    score: float | None
    # Favourites first, then high scores, then the latest finished.
    strength: tuple

    @property
    def key(self):
        """Identify the title at its provider."""
        return (self.source, self.media_type, self.media_id)


def starts(user, media_type, liked_score, seen):
    """Return the titles of a media that were finished or liked."""
    if media_type not in MEDIA:
        return []
    rows = sorted(title_rows(user, media_type), key=KEYS["finished"])
    source = default_source(media_type)
    found = {
        item_id: (media_id, image)
        for item_id, media_id, image in Item.objects.filter(
            id__in=[row.item_id for row in rows],
            source=source,
        ).values_list("id", "media_id", "image")
    }
    marked = set(Favorite.objects.filter(user=user).values_list("item_id", flat=True))

    result = []
    for place, row in enumerate(rows):
        if row.item_id not in found:
            continue
        score = None if row.score is None else float(row.score)
        if row.item_id in marked:
            why, rank = "favorite", (0, place)
        elif score is not None and score >= liked_score:
            why, rank = "score", (1, -score, place)
        elif row.status == seen:
            why, rank = "finished", (2, place)
        else:
            continue
        media_id, image = found[row.item_id]
        result.append(
            Start(
                media_type,
                source,
                media_id,
                row.title,
                image if image.startswith("http") else "",
                why,
                score if why == "score" else None,
                rank,
            ),
        )
    return result


def _library(user, media_type, seen_statuses):
    """Return the ids the user has of a media, and those already watched."""
    entries = list(
        apps.get_model("app", media_type)
        .objects.filter(user=user)
        .values_list("item__source", "item__media_id", "status"),
    )
    source = default_source(media_type)
    owned = {media_id for one, media_id, _ in entries if one == source}
    seen = {
        media_id
        for one, media_id, status in entries
        if one == source and status in seen_statuses
    }
    return owned, seen


def _following(start, entries, free, seen):
    """Return (entry, relation) of what comes after one starting title."""
    ids = [str(entry["media_id"]) for entry in entries]
    if start.media_type == MediaTypes.MOVIE.value:
        watched = [index for index, one in enumerate(ids) if one in seen]
        # The one after the last seen, else the earliest missing.
        after = entries[max(watched) + 1 :] if watched else []
        for entry in [*after, *entries]:
            if free(entry):
                return [(entry, COLLECTION)]
        return []
    if start.media_type == MediaTypes.ANIME.value:
        return [(entry, SEQUEL) for entry in entries if free(entry)][:1]

    parts = [entry for entry in entries if entry.get("relation") == PART]
    order = [str(entry["media_id"]) for entry in parts]
    found = []
    if start.media_id in order:
        later = parts[order.index(start.media_id) + 1 :]
        found += [(entry, NEXT) for entry in later if free(entry)][:1]
    found += [
        (entry, EXPANSION)
        for entry in entries
        if entry.get("relation") == EXPANSION and free(entry)
    ]
    return found


def picks(user, types, *, dismissed, liked_score, seen_statuses, seen_status):
    """Return (start, entry, relation) for every continuation the user lacks.

    A title reached from several of theirs is told once, by the strongest.
    """
    lists = {
        (row.source, row.media_type, row.media_id): row.entries
        for row in CatalogList.objects.filter(
            kind=CatalogList.CONTINUATION,
            media_type__in=types,
        )
    }
    found = {}
    for media_type in types:
        mine = starts(user, media_type, liked_score, seen_status)
        if not mine:
            continue
        owned, seen = _library(user, media_type, seen_statuses[media_type])
        source = default_source(media_type)

        def free(entry, media_type=media_type, source=source, owned=owned):
            media_id = str(entry["media_id"])
            return media_id not in owned and (
                (source, media_type, media_id) not in dismissed
            )

        for start in sorted(mine, key=lambda one: one.strength):
            entries = lists.get(start.key)
            if not entries:
                continue
            for entry, relation in _following(start, entries, free, seen):
                key = (source, media_type, str(entry["media_id"]))
                if key not in found:
                    found[key] = (start, entry, relation)
    return [(key, *value) for key, value in found.items()]
