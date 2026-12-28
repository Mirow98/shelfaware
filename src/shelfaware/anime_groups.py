"""Which anime of MyAnimeList go together as one (spec 0020).

MyAnimeList has one entry per season, and says how each relates to the others.
The relations are fetched in the background (see tasks.py) or by a command,
never while answering a request, and the groups are worked out from what is
stored. Nothing here changes the library.
"""

import time
from collections import deque
from dataclasses import dataclass
from datetime import timedelta

from django.utils import timezone

from app.models import Anime, MediaTypes, Sources
from lists.models import CustomListItem
from shelfaware import sources
from shelfaware.durations import ask_providers
from shelfaware.models import AnimeEntry, AnimePlace

# Entries of one story, one after the other: the main line.
LINE = {"sequel", "prequel"}
# The related entry hangs from this one, or this one hangs from it.
BELOW = {"side_story", "summary"}
ABOVE = {"parent_story", "full_story"}
# Another story. Either side saying so is enough.
APART = {
    "spin_off",
    "alternative_version",
    "alternative_setting",
    "character",
    "other",
}
# A franchise can be endless; what is beyond this is left out.
MOST_ENTRIES = 100
# How old what is stored may get: new entries appear around what is airing.
AIRING_AGE = timedelta(days=7)
AGE = timedelta(days=30)
NOT_OVER = ("currently_airing", "not_yet_aired")


@dataclass(frozen=True)
class Wanted:
    """An entry to ask about, the way ask_providers takes it."""

    media_id: str
    source: str = Sources.MAL.value


def _refused(entries):
    """Return the pairs that either side calls another story."""
    return {
        frozenset((media_id, other))
        for media_id, entry in entries.items()
        for other, relation in entry.relations
        if relation in APART
    }


def _links(media_id, entry, refused):
    """Yield the (id, relation) of an entry that keep them together."""
    for other, relation in entry.relations:
        if (
            relation in LINE | BELOW | ABOVE
            and frozenset((media_id, other)) not in refused
        ):
            yield other, relation


def _seeds():
    """Return the ids of the anime somebody has in the library or on a list.

    A list needs to know when each of its titles comes out (spec 0029).
    """
    mine = Anime.objects.filter(item__source=Sources.MAL.value)
    listed = CustomListItem.objects.filter(
        item__source=Sources.MAL.value,
        item__media_type=MediaTypes.ANIME.value,
    )
    return sorted(
        {
            *mine.values_list("item__media_id", flat=True),
            *listed.values_list("item__media_id", flat=True),
        },
        key=int,
    )


def _reachable(seeds, stored):
    """Return the ids the library leads to, the library's own first."""
    refused = _refused(stored)
    seen = dict.fromkeys(seeds)
    walked = set()
    for seed in seeds:
        if seed in walked:
            continue
        queue = deque([seed])
        walked.add(seed)
        size = 1
        while queue:
            media_id = queue.popleft()
            if not (entry := stored.get(media_id)):
                continue
            for other, _ in _links(media_id, entry, refused):
                if other not in walked and size < MOST_ENTRIES:
                    walked.add(other)
                    seen[other] = None
                    queue.append(other)
                    size += 1
    return list(seen)


def pending():
    """Return the ids never asked, then those asked too long ago."""
    stored = {one.media_id: one for one in AnimeEntry.objects.all()}
    reachable = _reachable(_seeds(), stored)
    airing = {one.group for one in stored.values() if one.airing_status in NOT_OVER}
    now = timezone.now()
    old = [
        one
        for one in (stored.get(media_id) for media_id in reachable)
        if one and now - one.checked_at > (AIRING_AGE if one.group in airing else AGE)
    ]
    new = [media_id for media_id in reachable if media_id not in stored]
    return new + [one.media_id for one in sorted(old, key=lambda one: one.checked_at)]


def _order(media_id, entry):
    """Sort key: by release, what has no date last."""
    return (entry.start_date or "~", int(media_id))


def _lines(entries, links):
    """Return the line of each entry: those joined by sequels and prequels."""
    joined = {media_id: media_id for media_id in entries}

    def line_of(media_id):
        while joined[media_id] != media_id:
            joined[media_id] = joined[joined[media_id]]
            media_id = joined[media_id]
        return media_id

    for one, other, relation in links:
        if relation in LINE:
            joined[line_of(one)] = line_of(other)
    return {media_id: line_of(media_id) for media_id in entries}


def _parents(line_of, links, first):
    """Return the line each line hangs from, of those that hang."""
    parents = {}
    for one, other, relation in links:
        if relation in LINE:
            continue
        below, above = (other, one) if relation in BELOW else (one, other)
        if line_of[below] != line_of[above]:
            parents.setdefault(line_of[below], set()).add(line_of[above])
    return {line: min(found, key=first.get) for line, found in parents.items()}


def _top(line, parent, first):
    """Follow a line up to the one that hangs from none."""
    path = []
    while line in parent and line not in path:
        path.append(line)
        line = parent[line]
    # Each side calls the other its parent: the older one stands.
    if line in path:
        return min(path[path.index(line) :], key=first.get)
    return line


def groups(entries):
    """Return the (group, is of the main line) of each entry, by id.

    `entries` maps ids to what has `relations` and `start_date`. Sequels and
    prequels form a line. A line that is a side story or a summary of another
    hangs from it whole; from two, from the one that came out first.
    """
    refused = _refused(entries)
    links = [
        (media_id, other, relation)
        for media_id, entry in entries.items()
        for other, relation in _links(media_id, entry, refused)
        if other in entries
    ]
    line_of = _lines(entries, links)

    first = {}
    for media_id, entry in entries.items():
        line = line_of[media_id]
        key = _order(media_id, entry)
        first[line] = min(key, first.get(line, key))

    parent = _parents(line_of, links, first)
    found = {}
    for media_id in entries:
        line = line_of[media_id]
        top = _top(line, parent, first)
        found[media_id] = (str(first[top][1]), line == top)
    return found


def regroup():
    """Work out the groups again from everything stored."""
    stored = {one.media_id: one for one in AnimeEntry.objects.exclude(title="")}
    changed = []
    for media_id, (group, trunk) in groups(stored).items():
        entry = stored[media_id]
        if (entry.group, entry.trunk) != (group, trunk):
            entry.group, entry.trunk = group, trunk
            changed.append(entry)
    AnimeEntry.objects.bulk_update(changed, ["group", "trunk"])


def _ask(wanted):
    return sources.anime_relations(wanted[0].media_id)


def fetch_pending(limit=None, seconds=None, skip=()):
    """Ask about what is due and group again; return how many answered.

    One answer leads to further entries, so this goes on until nothing is left,
    or `limit` entries or `seconds` are spent.
    """
    deadline = None if seconds is None else time.monotonic() + seconds
    down = set(skip)
    done = set()
    while Sources.MAL.value not in down:
        wanted = [media_id for media_id in pending() if media_id not in done]
        if limit is not None:
            wanted = wanted[: limit - len(done)]
        left = None if deadline is None else deadline - time.monotonic()
        if not wanted or (left is not None and left <= 0):
            break
        batch = [[Wanted(media_id)] for media_id in wanted]
        for (one,), answer in ask_providers(batch, _ask, down, left):
            # MyAnimeList knowing nothing does not erase what was stored before.
            AnimeEntry.objects.update_or_create(
                media_id=one.media_id,
                defaults=answer or {},
            )
            done.add(one.media_id)
    regroup()
    return len(done)


class Placing:
    """Which anime each one goes with, for one user.

    MyAnimeList's groups, then the corrections of the user, which win. A group
    is known by a key: MyAnimeList's, or "@" and an id for one that hand or lack
    of information left to itself.
    """

    def __init__(self, user, media_ids=()):
        """Read the user's corrections and what is known of these anime."""
        self.anchors = dict(
            AnimePlace.objects.filter(user=user).values_list("media_id", "anchor"),
        )
        self.entries = {}
        self._add(media_id__in=[*media_ids, *self.anchors, *self.anchors.values()])

    def _add(self, **which):
        for entry in AnimeEntry.objects.filter(**which).exclude(group=""):
            self.entries[entry.media_id] = entry

    def chain(self, media_id):
        """Return the anime gone through to where this one goes, itself first."""
        chain = [media_id]
        while (anchor := self.anchors.get(chain[-1])) and anchor not in chain:
            chain.append(anchor)
        return chain

    def key(self, media_id):
        """Return the key of the group this anime is in."""
        chain = self.chain(media_id)
        end = chain[-1]
        if anchor := self.anchors.get(end):
            # Itself, or a circle, which has to give the same answer from all.
            return f"@{min(chain[chain.index(anchor) :], key=int)}"
        entry = self.entries.get(end)
        return entry.group if entry else f"@{end}"

    def known(self, keys):
        """Return the entries of each of these groups, by key."""
        self._add(group__in=keys)
        found = {}
        for media_id, entry in self.entries.items():
            if (key := self.key(media_id)) in keys:
                found.setdefault(key, []).append(entry)
        return found

    def members(self, key):
        """Return the ids of a group, also of those nothing is known about."""
        known = self.known([key]).get(key, [])
        moved = [media_id for media_id in self.anchors if self.key(media_id) == key]
        return list(dict.fromkeys([entry.media_id for entry in known] + moved))
