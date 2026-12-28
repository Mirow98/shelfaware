"""The lists, and those of them with a deadline: goals (spec 0026).

A list is Yamtrack's: name, description, owner, collaborators and titles stay
in its tables, so its screens show the same ones. What it has here beside that
is in tables of our own. Progress is always of the person asking.
"""

from dataclasses import dataclass, field

from django.apps import apps
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, Max, Q
from django.http import Http404
from django.utils import timezone

from app.models import TV, Episode, Item, MediaTypes, Season, Status
from app.providers import services
from app.templatetags.app_tags import media_url
from lists.models import CustomList, CustomListItem
from shelfaware import release, states
from shelfaware.anime_cards import FOLLOWED
from shelfaware.library import enabled_types, filtered_items, spine_colors
from shelfaware.models import (
    ItemDuration,
    ItemInfo,
    ListCounted,
    ListDetails,
    ListFavorite,
    ListPlace,
    ListSection,
)

# How many covers the card of a list may show.
FRONT = 6

TV_TYPE = MediaTypes.TV.value
ANIME = MediaTypes.ANIME.value
GAME = MediaTypes.GAME.value
SEASON = MediaTypes.SEASON.value
EPISODE = MediaTypes.EPISODE.value
COMPLETED = Status.COMPLETED.value


class ListError(Exception):
    """A change that cannot be made; nothing changed."""

    def __init__(self, reason):
        """Keep the reason, a short code the front translates."""
        super().__init__(reason)
        self.reason = reason


# --- Who sees and changes what -----------------------------------------------


def _mine(user):
    lists = CustomList.objects.filter(Q(owner=user) | Q(collaborators=user))
    return (
        CustomList.objects.filter(id__in=lists.values("id"))
        .select_related("owner", "shelfaware")
        .prefetch_related("collaborators")
    )


def get(user, list_id):
    """Return a list the user owns or collaborates on, or raise Http404."""
    found = _mine(user).filter(id=list_id).first()
    if not found:
        msg = "list not found"
        raise Http404(msg)
    return found


def details_of(custom_list):
    """Return what the list has here, saved or not."""
    try:
        return custom_list.shelfaware
    except ListDetails.DoesNotExist:
        return ListDetails(custom_list=custom_list)


# --- What the person did with each title -------------------------------------


@dataclass
class Mine:
    """What one person has of one title."""

    status: str | None = None
    # Every day it was completed; None for a completion with no date.
    completed: list = field(default_factory=list)
    # Episodes watched of a series or anime; minutes played of a game.
    progress: int = 0


def _day(moment):
    return timezone.localtime(moment).date() if moment else None


def records(user, items):
    """Return what the user has of each of these items, by item id."""
    by_type = {}
    for item in items:
        by_type.setdefault(item.media_type, []).append(item.id)

    found = {}
    for media_type, item_ids in by_type.items():
        if media_type == EPISODE:
            _episodes(user, item_ids, found)
        elif media_type == TV_TYPE:
            _series(user, item_ids, found)
        elif media_type == SEASON:
            _seasons(user, item_ids, found)
        else:
            _entries(user, media_type, item_ids, found)

    for item_id, state in states.of(user, [item.id for item in items]).items():
        if mine := found.get(item_id):
            mine.status = states.shown(mine.status, state)
    return found


def _entries(user, media_type, item_ids, found):
    model = apps.get_model("app", media_type)
    entries = model.objects.filter(user=user, item_id__in=item_ids)
    for item_id, status, progress, end in entries.order_by(
        "created_at",
        "id",
    ).values_list("item_id", "status", "progress", "end_date"):
        mine = found.setdefault(item_id, Mine())
        # The latest entry says where the person is now.
        mine.status = status
        mine.progress = progress
        if status == COMPLETED:
            mine.completed.append(_day(end))


def _series(user, item_ids, found):
    """Count a series as done when completed, on the day of its last episode."""
    shows = TV.objects.filter(user=user, item_id__in=item_ids)
    watched = dict(
        Episode.objects.filter(
            related_season__related_tv__in=shows,
            item__season_number__gt=0,
        )
        .values_list("related_season__related_tv__item_id")
        .annotate(count=Count("item_id", distinct=True)),
    )
    last = dict(
        Episode.objects.filter(
            related_season__related_tv__in=shows,
            item__season_number__gt=0,
        )
        .values_list("related_season__related_tv__item_id")
        .annotate(last=Max("end_date")),
    )
    for item_id, status in shows.values_list("item_id", "status"):
        mine = found.setdefault(item_id, Mine())
        mine.status = status
        mine.progress = watched.get(item_id, 0)
        if status == COMPLETED:
            mine.completed.append(_day(last.get(item_id)))


def _seasons(user, item_ids, found):
    seasons = Season.objects.filter(user=user, item_id__in=item_ids)
    for item_id, status, watched, last in seasons.annotate(
        watched=Count("episodes__item_id", distinct=True),
        last=Max("episodes__end_date"),
    ).values_list("item_id", "status", "watched", "last"):
        mine = found.setdefault(item_id, Mine())
        mine.status = status
        mine.progress = watched
        if status == COMPLETED:
            mine.completed.append(_day(last))


def _episodes(user, item_ids, found):
    viewings = Episode.objects.filter(
        related_season__user=user,
        item_id__in=item_ids,
    )
    for item_id, end in viewings.values_list("item_id", "end_date"):
        mine = found.setdefault(item_id, Mine())
        mine.status = COMPLETED
        mine.completed.append(_day(end))


# --- Progress -----------------------------------------------------------------


@dataclass(frozen=True)
class Standing:
    """Where one title of a list stands for one person."""

    done: bool
    # The day that makes it done, when there is one.
    done_on: object = None
    # Finished between the start and the end of the goal, or counted by hand.
    in_period: bool = False
    counted: bool = False
    # Completed at a time that does not count, which can be counted by hand.
    before: bool = False
    before_on: object = None


def standing(mine, details, counted):
    """Say whether a title is done, by the rule of the list.

    `counted` is the day the person counted it by hand, or None.
    """
    days = mine.completed if mine else []
    dated = sorted(day for day in days if day)
    if not details.goal_start:
        return Standing(done=bool(days), done_on=dated[-1] if dated else None)

    start, end = details.goal_start, details.goal_end
    inside = [day for day in dated if start <= day <= end]
    by_hand = counted is not None and counted <= end
    if inside:
        return Standing(done=True, done_on=inside[-1], in_period=True)
    if by_hand:
        return Standing(done=True, done_on=counted, in_period=True, counted=True)
    had = [day for day in dated if day <= end]
    undated = None in days
    if details.count_before and (had or undated):
        return Standing(done=True, done_on=had[-1] if had else None)
    past = [day for day in dated if day < start]
    return Standing(
        done=False,
        before=bool(past) or undated,
        before_on=past[-1] if past else None,
    )


def _durations(items):
    """Return the minutes and the episodes stored of these items."""
    ids = [item.id for item in items]
    minutes = dict(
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
    return minutes, episodes


def time_of(item, mine, minutes, episodes):
    """Return the minutes of the whole title and of what is left, None if unknown."""
    each = minutes.get(item.id)
    if each is None:
        return None, None
    seen = mine.progress if mine else 0
    if item.media_type in (TV_TYPE, ANIME):
        total = episodes.get(item.id)
        if not total:
            return None, None
        return each * total, each * max(total - seen, 0)
    if item.media_type == GAME:
        return each, max(each - seen, 0)
    return each, each


# --- The titles of each list --------------------------------------------------


def rule_items(user, rules):
    """Return the item ids an automatic list holds now, the last added first."""
    media = rules.get("media")
    filters = {
        "status": [rules["status"]] if rules.get("status") else None,
        "min_score": rules.get("min_score"),
        "genres": rules.get("genres"),
        "year_from": rules.get("year_from"),
        "year_to": rules.get("year_to"),
        "tags": rules.get("tags"),
        "platforms": rules.get("platforms"),
    }
    item_ids = filtered_items(user, media or None, filters)
    if not (longest := rules.get("max_minutes")):
        return item_ids
    items = list(Item.objects.filter(id__in=item_ids))
    minutes, episodes = _durations(items)
    fits = set()
    for item in items:
        total, _ = time_of(item, None, minutes, episodes)
        if total is not None and total <= longest:
            fits.add(item.id)
    return [item_id for item_id in item_ids if item_id in fits]


def _members(user, lists):
    """Return the item ids of each list, in order, and when the last one came in."""
    by_hand = [one for one in lists if not details_of(one).rules]
    rows = CustomListItem.objects.filter(custom_list__in=by_hand).values_list(
        "custom_list_id",
        "item_id",
        "date_added",
        "shelfaware_place__section__position",
        "shelfaware_place__position",
    )
    kept = {}
    latest = {}
    for list_id, item_id, added, section, position in rows:
        # What was added elsewhere has no place yet: it goes to the end.
        key = (position is None, section or 0, position or 0, added, item_id)
        kept.setdefault(list_id, []).append((key, item_id))
        latest[list_id] = max(added, latest.get(list_id, added))

    members = {
        one.id: [item_id for _, item_id in sorted(kept.get(one.id, []))]
        for one in by_hand
    }
    for one in lists:
        if rules := details_of(one).rules:
            members[one.id] = rule_items(user, rules)
    return members, latest


def item_ids_of(user, custom_list):
    """Return the item ids of one list, in order."""
    return _members(user, [custom_list])[0][custom_list.id]


# --- What the front shows -----------------------------------------------------


def _image(item):
    return item.image if item.image and item.image != settings.IMG_NONE else None


def _cover(item):
    return {
        "id": item.id,
        "media_type": item.media_type,
        "source": item.source,
        "media_id": item.media_id,
        "title": item.title,
        "image": _image(item),
        "colors": spine_colors(item),
        "yamtrack_url": media_url(item),
        "season_number": item.season_number,
        "episode_number": item.episode_number,
    }


class Reading:
    """Everything needed to describe some lists of one person, read once."""

    def __init__(self, user, lists):
        """Read the titles of the lists and what the person has of them."""
        self.user = user
        self.members, self.latest = _members(user, lists)
        ids = {item_id for members in self.members.values() for item_id in members}
        self.items = Item.objects.select_related("shelfaware_look").in_bulk(ids)
        everything = list(self.items.values())
        self.mine = records(user, everything)
        self.minutes, self.episodes = _durations(everything)
        self.releases = release.dates(everything)
        self.today = timezone.localdate()
        self.counted = {
            (list_id, item_id): day
            for list_id, item_id, day in ListCounted.objects.filter(
                user=user,
                custom_list__in=lists,
            ).values_list("custom_list_id", "item_id", "day")
        }
        self.favorites = set(
            ListFavorite.objects.filter(user=user, custom_list__in=lists).values_list(
                "custom_list_id",
                flat=True,
            ),
        )

    def title(self, custom_list, item_id):
        """Return one title of a list with where it stands."""
        item = self.items[item_id]
        mine = self.mine.get(item_id)
        said = standing(
            mine,
            details_of(custom_list),
            self.counted.get((custom_list.id, item_id)),
        )
        total, left = time_of(item, mine, self.minutes, self.episodes)
        details = details_of(custom_list)
        end = details.goal_end if details.goal_start else None
        over = end is not None and end < self.today
        when = self.releases.get(item_id, release.When())
        # A goal that is over goes by what was out when it ended. Otherwise what
        # the person follows is out, whatever the source says.
        followed = mine is not None and mine.status in FOLLOWED and not over
        unreleased = (
            not said.done
            and not followed
            and release.is_to_come(when, (end if over else self.today).isoformat())
        )
        ends_late = (
            end is not None
            and not over
            and not said.done
            and release.ends_after(when, end)
        )
        return _cover(item) | {
            "unreleased": unreleased,
            "release_date": when.date,
            "ends_late": ends_late,
            "in_library": mine is not None,
            "status": mine.status if mine else None,
            "done": said.done,
            "done_on": said.done_on,
            "in_period": said.in_period,
            "counted": said.counted,
            "finished_before": said.before,
            "finished_before_on": said.before_on,
            "minutes": total,
            "minutes_left": 0 if said.done else left,
        }

    def card(self, custom_list):
        """Return a list as the screen of all of them shows it."""
        details = details_of(custom_list)
        titles = [
            self.title(custom_list, item_id) for item_id in self.members[custom_list.id]
        ]
        goal = None
        closed = False
        # A goal leaves out what is not out yet; other lists count it (spec 0029).
        waiting = [one for one in titles if details.goal_start and one["unreleased"]]
        counted = len(titles) - len(waiting)
        left = [
            one
            for one in titles
            if not one["done"] and not (details.goal_start and one["unreleased"])
        ]
        within = []
        if details.goal_start:
            goal = {
                "start": details.goal_start,
                "end": details.goal_end,
                "count_before": details.count_before,
            }
            over = details.goal_end < self.today
            end = details.goal_end.isoformat()
            # What still comes out within the goal keeps it open.
            within = [
                one
                for one in waiting
                if not over
                and one["release_date"]
                and one["release_date"] <= end[: len(one["release_date"])]
            ]
            closed = over or bool(counted and not left and not within)
        front = titles
        if details.front == ListDetails.Front.NEXT or (goal and not closed):
            front = left or titles
        others = [one.username for one in custom_list.collaborators.all()]
        return {
            "id": custom_list.id,
            "name": custom_list.name,
            "description": custom_list.description,
            "owner": custom_list.owner.username,
            "is_owner": custom_list.owner_id == self.user.id,
            "collaborators": others,
            "favorite": custom_list.id in self.favorites,
            "automatic": bool(details.rules),
            "rules": details.rules,
            "front_mode": details.front,
            "goal": goal,
            "closed": closed,
            "total": len(titles),
            "waiting": len(waiting),
            "waiting_within": len(within),
            "done": counted - len(left),
            "done_in_period": sum(one["in_period"] for one in titles),
            "minutes_left": sum(one["minutes_left"] or 0 for one in left),
            "without_time": sum(one["minutes_left"] is None for one in left),
            "media_types": sorted({one["media_type"] for one in titles}),
            "front": front[:FRONT],
            "front_total": len(front),
            "last_added": self.latest.get(custom_list.id),
        }


def index(user):
    """Return every list of the user's."""
    lists = list(_mine(user).order_by("name", "id"))
    reading = Reading(user, lists)
    return {
        "today": timezone.localdate(),
        "results": [reading.card(one) for one in lists],
    }


def detail(user, list_id):
    """Return one list with its sections and titles."""
    custom_list = get(user, list_id)
    reading = Reading(user, [custom_list])
    members = reading.members[custom_list.id]
    sections = list(ListSection.objects.filter(custom_list=custom_list))
    placed = dict(
        ListPlace.objects.filter(list_item__custom_list=custom_list).values_list(
            "list_item__item_id",
            "section_id",
        ),
    )
    groups = [{"id": one.id, "name": one.name, "items": []} for one in sections]
    by_id = {group["id"]: group for group in groups}
    for item_id in members:
        if not groups:
            groups = [{"id": None, "name": "", "items": []}]
        group = by_id.get(placed.get(item_id)) or groups[-1]
        group["items"].append(reading.title(custom_list, item_id))
    return reading.card(custom_list) | {
        "today": timezone.localdate(),
        "sections": groups or [{"id": None, "name": "", "items": []}],
    }


def memberships(user, item):
    """Return the lists a title can be put in, each saying whether it has it."""
    lists = _mine(user).order_by("name", "id")
    has = set(
        CustomListItem.objects.filter(item=item).values_list(
            "custom_list_id",
            flat=True,
        ),
    )
    return [
        {"id": one.id, "name": one.name, "has_item": one.id in has}
        for one in lists
        if not details_of(one).rules
    ]


def goals_ending(user, first, last):
    """Return (day, list id, name, media types) of each goal ending in the range."""
    ending = _mine(user).filter(
        shelfaware__goal_end__gte=first,
        shelfaware__goal_end__lte=last,
    )
    media = {}
    for list_id, media_type in CustomListItem.objects.filter(
        custom_list__in=ending,
    ).values_list("custom_list_id", "item__media_type"):
        media.setdefault(list_id, set()).add(media_type)
    return [
        (one.shelfaware.goal_end, one.id, one.name, media.get(one.id, set()))
        for one in ending
    ]


def preview(user, rules):
    """Return how many titles the filters hold today, and a few of them."""
    item_ids = rule_items(user, rules)
    items = Item.objects.select_related("shelfaware_look").in_bulk(item_ids[:FRONT])
    return {
        "count": len(item_ids),
        "sample": [_cover(items[item_id]) for item_id in item_ids[:FRONT]],
    }


# --- Changes ------------------------------------------------------------------


def _users(owner, names):
    """Return the people named, or refuse a name that nobody has."""
    wanted = {name.strip() for name in names if name.strip()} - {owner.username}
    found = list(get_user_model().objects.filter(username__in=wanted))
    if len(found) != len(wanted):
        reason = "unknown_user"
        raise ListError(reason)
    return found


def _save_details(custom_list, data):
    details = details_of(custom_list)
    if "rules" in data:
        details.rules = data["rules"] or None
    if "goal" in data:
        goal = data["goal"] or {}
        if goal and goal["end"] < goal["start"]:
            reason = "bad_dates"
            raise ListError(reason)
        details.goal_start = goal.get("start")
        details.goal_end = goal.get("end")
        details.count_before = goal.get("count_before", False)
    if "front" in data:
        details.front = data["front"]
    if details.rules and details.goal_start:
        # The total would change by itself.
        reason = "automatic_goal"
        raise ListError(reason)
    details.save()
    custom_list.shelfaware = details


@transaction.atomic
def create(user, data):
    """Make a list, empty or with the titles of another."""
    custom_list = CustomList.objects.create(
        name=data["name"],
        description=data.get("description", ""),
        owner=user,
    )
    custom_list.collaborators.set(_users(user, data.get("collaborators", [])))
    _save_details(custom_list, data)
    if not details_of(custom_list).rules:
        _fill(user, custom_list, data)
    return custom_list


def _fill(user, custom_list, data):
    """Put the first titles in a new list: given, or copied from another."""
    groups = []
    if source_id := data.get("copy_from"):
        source = detail(user, source_id)
        left_only = data.get("copy_left")
        groups = [
            (
                group["name"],
                [
                    one["id"]
                    for one in group["items"]
                    if not (left_only and one["done"])
                ],
            )
            for group in source["sections"]
        ]
        groups = [group for group in groups if group[1]]
    elif item_ids := data.get("items"):
        found = Item.objects.in_bulk(item_ids)
        groups = [("", [item_id for item_id in item_ids if item_id in found])]
    if not groups:
        return
    for _, item_ids in groups:
        for item_id in item_ids:
            CustomListItem.objects.get_or_create(
                custom_list=custom_list,
                item_id=item_id,
            )
    _arrange(custom_list, [{"name": name, "items": ids} for name, ids in groups])


@transaction.atomic
def change(user, list_id, data):
    """Change what came in the request."""
    custom_list = get(user, list_id)
    for name in ("name", "description"):
        if name in data:
            setattr(custom_list, name, data[name])
    custom_list.save()
    if "collaborators" in data:
        wanted = _users(custom_list.owner, data["collaborators"])
        current = set(custom_list.collaborators.all())
        if set(wanted) != current:
            if custom_list.owner_id != user.id:
                reason = "owner_only"
                raise ListError(reason)
            custom_list.collaborators.set(wanted)
    _save_details(custom_list, data)


def delete(user, list_id):
    """Delete a list of the user's own."""
    custom_list = get(user, list_id)
    if custom_list.owner_id != user.id:
        reason = "owner_only"
        raise ListError(reason)
    custom_list.delete()


def set_favorite(user, list_id, *, favorite):
    """Mark or unmark a list."""
    custom_list = get(user, list_id)
    if favorite:
        ListFavorite.objects.get_or_create(user=user, custom_list=custom_list)
    else:
        ListFavorite.objects.filter(user=user, custom_list=custom_list).delete()


def _by_hand(user, list_id):
    """Return a list whose titles are chosen, or refuse."""
    custom_list = get(user, list_id)
    if details_of(custom_list).rules:
        reason = "automatic"
        raise ListError(reason)
    return custom_list


def _catalogue_item(media_type, source, media_id):
    """Return the item of a title of the catalogue, without adding it anywhere."""
    known = Item.objects.filter(
        media_type=media_type,
        source=source,
        media_id=media_id,
        season_number=None,
    ).first()
    if known:
        return known
    metadata = services.get_media_metadata(media_type, media_id, source, [None])
    item, _ = Item.objects.get_or_create(
        media_id=media_id,
        source=source,
        media_type=media_type,
        season_number=None,
        defaults={"title": metadata["title"], "image": metadata["image"]},
    )
    return item


def add(user, list_id, *, item_id=None, title=None, section=None):
    """Put a title in a list: one already known, or one of the catalogue."""
    custom_list = _by_hand(user, list_id)
    if title:
        item = _catalogue_item(**title)
    else:
        item = Item.objects.filter(id=item_id).first()
    if not item or item.media_type not in [*enabled_types(user), SEASON, EPISODE]:
        msg = "title not found"
        raise Http404(msg)

    with transaction.atomic():
        entry, created = CustomListItem.objects.get_or_create(
            custom_list=custom_list,
            item=item,
        )
        sections = list(ListSection.objects.filter(custom_list=custom_list))
        chosen = next((one for one in sections if one.id == section), None)
        if created and (chosen or sections):
            _to_the_end(custom_list, entry, chosen or sections[-1])
    return item.id


def _to_the_end(custom_list, entry, section):
    places = ListPlace.objects.filter(list_item__custom_list=custom_list)
    last = places.aggregate(last=Max("position"))["last"]
    ListPlace.objects.update_or_create(
        list_item=entry,
        defaults={"section": section, "position": 0 if last is None else last + 1},
    )


def remove(user, list_id, item_id):
    """Take a title out of a list."""
    custom_list = _by_hand(user, list_id)
    CustomListItem.objects.filter(custom_list=custom_list, item_id=item_id).delete()


@transaction.atomic
def arrange(user, list_id, sections):
    """Keep the sections and the order given; the last save wins."""
    _arrange(_by_hand(user, list_id), sections)


def _arrange(custom_list, sections):
    entries = {
        entry.item_id: entry
        for entry in CustomListItem.objects.filter(custom_list=custom_list)
    }
    mine = {one.id: one for one in ListSection.objects.filter(custom_list=custom_list)}
    # One part with no name is a list without sections.
    plain = len(sections) == 1 and not sections[0].get("name")
    kept = []
    position = 0
    ListPlace.objects.filter(list_item__custom_list=custom_list).delete()
    for index_, data in enumerate(sections):
        section = None
        if not plain:
            section = mine.get(data.get("id")) or ListSection(custom_list=custom_list)
            section.name = data.get("name", "")
            section.position = index_
            section.save()
            kept.append(section.id)
        for item_id in data.get("items", []):
            if entry := entries.pop(item_id, None):
                ListPlace.objects.create(
                    list_item=entry,
                    section=section,
                    position=position,
                )
                position += 1
    ListSection.objects.filter(custom_list=custom_list).exclude(id__in=kept).delete()


def count(user, list_id, item_id, *, counted):
    """Count a title for a goal by hand, or take that back."""
    custom_list = get(user, list_id)
    details = details_of(custom_list)
    mine = ListCounted.objects.filter(
        user=user,
        custom_list=custom_list,
        item_id=item_id,
    )
    if not counted:
        mine.delete()
        return
    today = timezone.localdate()
    if not details.goal_start or not details.goal_start <= today <= details.goal_end:
        reason = "goal_not_running"
        raise ListError(reason)
    if item_id not in item_ids_of(user, custom_list):
        msg = "title not found"
        raise Http404(msg)
    ListCounted.objects.get_or_create(
        user=user,
        custom_list=custom_list,
        item_id=item_id,
        defaults={"day": today},
    )
