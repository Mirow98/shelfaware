"""One card for an anime of several entries of the library (spec 0020).

The card is the row of the entry that matters now, with the name, the cover and
the score of the anime on top: what a card records, it records on that entry.
Only the library and what is built on it fold; the Dashboard, Descobrir and the
calendar stay per entry. Which entries go together is in anime_groups.py.
"""

from dataclasses import replace
from decimal import ROUND_HALF_UP, Decimal

from django.utils import timezone

from app.models import Item, MediaTypes, Sources, Status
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


def _out(entry, row, today):
    """Tell whether an entry is out."""
    if entry.airing_status != NOT_OUT or row.status in FOLLOWED:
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


def _score(members):
    """Return the average of the seasons, or of all when there is no season."""
    counted = [one for one in members if _season(one[0])] or members
    scores = [row.score for _, row in counted if row.score is not None]
    if not scores:
        return None
    return (sum(scores) / len(scores)).quantize(Decimal("0.1"), ROUND_HALF_UP)


def _card(group, members, known, today):
    """Return the row of one card, of two or more (entry, row)."""
    members = sorted(members, key=lambda one: _order(one[0]))
    out = [one for one in members if _out(*one, today)]
    current = _current(out or members)
    seasons = sorted(filter(_season, known), key=_release)
    name = (seasons or sorted(known, key=_release))[0].title
    # The latest season out; without one, the latest of anything out.
    covers = [one for one in out if _season(one[0])] or out
    cover = max(covers, key=lambda one: _release(one[0])) if covers else members[0]
    position = next(
        (
            number
            for number, entry in enumerate(seasons, 1)
            for entry_of, row in members
            if row is current and entry_of.media_id == entry.media_id
        ),
        None,
    )
    rows = [row for _, row in members]
    score = _score(members)
    return replace(
        current,
        title=name,
        score=score,
        created_at=max(row.created_at for row in rows),
        finished=max((row.finished for row in rows if row.finished), default=None),
        touched=max((row.touched for row in rows if row.touched), default=None),
        members=tuple(row.item_id for row in rows),
        names=(name, *(row.title for row in rows)),
        card={
            "key": group,
            "name": name,
            "cover": cover[1].item_id,
            "score": score,
            "position": position,
            "seasons": len(seasons),
            "entries": len(rows),
        },
    )


def fold(rows):
    """Return the rows with those of one anime folded into one.

    An anime with a single entry in the library keeps its own row.
    """
    anime = {
        row.item_id: row for row in rows if row.media_type == MediaTypes.ANIME.value
    }
    if len(anime) <= 1:
        return rows
    mine = dict(
        Item.objects.filter(id__in=anime, source=Sources.MAL.value).values_list(
            "media_id",
            "id",
        ),
    )
    members = {}
    for entry in AnimeEntry.objects.filter(media_id__in=mine).exclude(group=""):
        row = anime[mine[entry.media_id]]
        members.setdefault(entry.group, []).append((entry, row))
    members = {group: found for group, found in members.items() if len(found) > 1}
    if not members:
        return rows

    known = {}
    for entry in AnimeEntry.objects.filter(group__in=members):
        known.setdefault(entry.group, []).append(entry)
    today = timezone.localdate().isoformat()
    cards = {}
    for group, found in members.items():
        card = _card(group, found, known[group], today)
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
