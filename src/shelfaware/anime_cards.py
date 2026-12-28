"""One card for an anime of several entries of the library (spec 0020).

The card is the row of the entry that matters now, with the name, the cover and
the score of the anime on top: what a card records, it records on that entry.
Only the library and what is built on it fold; the Dashboard, Descobrir and the
calendar stay per entry. Which entries go together is in anime_groups.py, for
the cards here and for the selector of the title page.
"""

from dataclasses import replace

from django.utils import timezone

from app.models import Item, MediaTypes, Sources, Status
from shelfaware import averages
from shelfaware.anime_groups import Placing
from shelfaware.models import AnimeEntry
from shelfaware.states import OWNED

# The formats of the main line that are seasons; the rest are films and extras.
SEASONS = ("tv", "ona")
NOT_OUT = "not_yet_aired"
TOUCHED_ORDER = (Status.IN_PROGRESS.value, Status.PAUSED.value)
NOT_SEEN = (Status.PLANNING.value, OWNED)
# What says an entry is out, whatever was stored about it.
FOLLOWED = (*TOUCHED_ORDER, Status.COMPLETED.value, Status.DROPPED.value)


def _season(entry):
    return entry.trunk and entry.kind in SEASONS


def _release(entry):
    """Sort key: by release, what has no date last."""
    return (entry.start_date or "~", int(entry.media_id))


def _order(entry):
    """Sort key: seasons, then films and extras, each by release."""
    return (not _season(entry), *_release(entry))


def is_out(entry, status, today):
    """Tell whether an entry is out, given what the user says of it."""
    if entry.airing_status != NOT_OUT or status in FOLLOWED:
        return True
    # What is stored may be days old.
    return len(entry.start_date) == len(today) and entry.start_date <= today


def _current(members):
    """Choose the row a card stands for, among (entry, row) in order."""
    for status in TOUCHED_ORDER:
        if found := [row for _, row in members if row.status == status]:
            return max(found, key=lambda row: row.touched)
    if waiting := [row for _, row in members if row.status in NOT_SEEN]:
        return waiting[0]
    seasons = [row for entry, row in members if _season(entry)]
    last = (seasons or [row for _, row in members])[-1]
    if last.status == Status.DROPPED.value:
        return last
    done = [row for row in seasons if row.status == Status.COMPLETED.value] or [
        row for _, row in members if row.status == Status.COMPLETED.value
    ]
    return done[-1] if done else last


def part_of(entry):
    """Return the part of the title page an entry goes in."""
    if _season(entry):
        return "seasons"
    return "films" if entry.kind == "movie" else "extras"


def name_of(known):
    """Return the name of an anime: its first season's, or else its first entry's."""
    return min(known, key=_order).title


def _counted(members):
    """Return the entries whose scores make the anime's: the seasons, or all."""
    return [one for one in members if _season(one[0])] or members


def score_of(members):
    """Return the average of the scores the user gave the seasons, or None.

    Of all entries when there is no season.
    """
    # Also none at all: an anime seen on its page with nothing in the library.
    return averages.mean(
        [row.score for _, row in _counted(members) if row.score is not None],
    )


def shown_score_of(members):
    """Return the score the anime counts with, None without any.

    A season without a score of the user's counts with its episodes' (spec 0030).
    """
    return averages.mean(
        [row.shown for _, row in _counted(members) if row.shown is not None],
    )


def _card(key, members, known, today):
    """Return the row of one card, of two or more (entry, row)."""
    members = sorted(members, key=lambda one: _order(one[0]))
    out = [(entry, row) for entry, row in members if is_out(entry, row.status, today)]
    current = _current(out or members)
    seasons = sorted(filter(_season, known), key=_release)
    naming = min(known, key=_order)
    name = naming.title
    # The latest season out; without one, the latest of anything out.
    covers = [one for one in out if _season(one[0])] or out
    cover = max(covers, key=lambda one: _release(one[0])) if covers else members[0]
    rows = [row for _, row in members]
    score = score_of(members)
    shown = shown_score_of(members)

    def shown_as(chosen):
        """Return the card standing for one of its entries."""
        position = next(
            (
                number
                for number, entry in enumerate(seasons, 1)
                for entry_of, row in members
                if row is chosen and entry_of.media_id == entry.media_id
            ),
            None,
        )
        return replace(
            chosen,
            title=name,
            score=score,
            average=None if shown == score else shown,
            created_at=max(row.created_at for row in rows),
            finished=max((row.finished for row in rows if row.finished), default=None),
            touched=max((row.touched for row in rows if row.touched), default=None),
            members=tuple(row.item_id for row in rows),
            names=(name, *(row.title for row in rows)),
            card={
                "key": key,
                "name": name,
                # Of the same entry as the name; the search reads it.
                "english": naming.english,
                "cover": cover[1].item_id,
                "score": shown,
                # Only episodes say it: it does not look like a score given.
                "averaged": score is None and shown is not None,
                "position": position,
                "seasons": len(seasons),
                "entries": len(rows),
            },
        )

    # What still waits stays findable by its status, out or not (spec 0029).
    waiting = tuple(
        shown_as(row) for row in rows if row.status in NOT_SEEN and row is not current
    )
    return replace(shown_as(current), waiting=waiting)


def _unnamed(media_id, title):
    """Stand for an entry put in a group before anything was asked about it."""
    return AnimeEntry(media_id=media_id, title=title)


def fold(user, rows):
    """Return the rows with those of one anime folded into one.

    An anime with a single entry in the library keeps its own row.
    """
    anime = {
        row.item_id: row for row in rows if row.media_type == MediaTypes.ANIME.value
    }
    if not anime:
        return rows
    mine = dict(
        Item.objects.filter(id__in=anime, source=Sources.MAL.value).values_list(
            "media_id",
            "id",
        ),
    )
    placing = Placing(user, mine)
    # A card offers to take back a correction.
    for media_id in mine.keys() & placing.anchors.keys():
        item_id = mine[media_id]
        anime[item_id] = replace(anime[item_id], moved=True)
    rows = [anime.get(row.item_id, row) for row in rows]

    members = {}
    for media_id, item_id in mine.items():
        row = anime[item_id]
        entry = placing.entries.get(media_id) or _unnamed(media_id, row.title)
        members.setdefault(placing.key(media_id), []).append((entry, row))
    members = {key: found for key, found in members.items() if len(found) > 1}
    if not members:
        return rows

    known = placing.known(members.keys())
    today = timezone.localdate().isoformat()
    cards = {}
    for key, found in members.items():
        entries = {entry.media_id: entry for entry, _ in found}
        entries |= {entry.media_id: entry for entry in known.get(key, [])}
        card = _card(key, found, list(entries.values()), today)
        cards.update(dict.fromkeys(card.members, card))

    folded = []
    added = set()
    for row in rows:
        if not (card := cards.get(row.item_id)):
            folded.append(row)
        elif card.card["key"] not in added:
            added.add(card.card["key"])
            folded.append(card)
    return folded


def group_of(user, media_id):
    """Return (moved, key, entries) of the group of one anime of MyAnimeList.

    `moved` says the user corrected where it goes. The entries are in the order
    of their release, also the ones the library does not have.
    """
    placing = Placing(user, [media_id])
    key = placing.key(media_id)
    entries = {entry.media_id: entry for entry in placing.known([key]).get(key, [])}
    unknown = [one for one in [media_id, *placing.members(key)] if one not in entries]
    for one, title in Item.objects.filter(
        media_id__in=unknown,
        media_type=MediaTypes.ANIME.value,
        source=Sources.MAL.value,
    ).values_list("media_id", "title"):
        entries[one] = _unnamed(one, title)
    return media_id in placing.anchors, key, sorted(entries.values(), key=_release)
