"""Titles of a user's library, built on Yamtrack's own models.

Every read of Yamtrack's tables lives here, so a new upstream version that
changes them breaks in one place (and in this module's tests).

Yamtrack keeps one table per media type. A list that mixes types is built by
reading a few columns of every entry, filtering and sorting here, and loading
in full only the titles of the page asked for.
"""

from collections import Counter
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

from django.apps import apps
from django.conf import settings
from django.db.models import Count, F, Max, OuterRef, Q, Subquery
from django.http import Http404

from app.models import BasicMedia, Episode, Item, MediaTypes, Sources, Status
from app.templatetags.app_tags import media_url
from lists.models import CustomList, CustomListItem
from shelfaware import anime_cards, anime_marks, averages, states
from shelfaware.companies import ROLES
from shelfaware.models import (
    AnimeEntry,
    Favorite,
    ItemInfo,
    ListDetails,
    PlayedPlatform,
    SteamGame,
    TaggedItem,
    TitleState,
)
from shelfaware.music import shelf
from shelfaware.text import fold

# Not one of Yamtrack's media types: songs have tables of our own (spec 0024).
MUSIC = "music"
# Seasons and episodes are represented by their series.
HIDDEN_TYPES = (MediaTypes.SEASON.value, MediaTypes.EPISODE.value)
LIBRARY_TYPES = [value for value in MediaTypes.values if value not in HIDDEN_TYPES]

# What ItemInfo keeps as lists, each a filter.
LISTS = ("genres", "platforms", *ROLES)

# "listed" is the order of a list: the last added to it first.
SORTS = ("touched", "added", "finished", "score", "title", "listed")


@dataclass(frozen=True)
class Row:
    """What is needed to filter and sort one title."""

    media_type: str
    entry_id: int
    item_id: int
    title: str
    status: str
    score: Decimal | None
    created_at: datetime
    finished: datetime | None
    # When the user last changed it; only read when sorting by that, and of anime.
    touched: datetime | None
    # For a card of several entries of one anime (anime_cards.py): the items
    # and names of all of them, and what the card says beside its own row.
    members: tuple = ()
    names: tuple = ()
    card: dict | None = None
    # The same card standing for each other entry of it that still waits.
    waiting: tuple = ()
    # The user corrected which anime this one goes with.
    moved: bool = False
    # The calculated score that counts where `score`, the user's, is not enough:
    # none was given, or a card mixes seasons with and without one (spec 0030).
    average: Decimal | None = None

    @property
    def shown(self):
        """Return the score that counts: cards, sorting and filters."""
        return self.score if self.average is None else self.average

    @property
    def items(self):
        """Return the items the row stands for."""
        return self.members or (self.item_id,)


def enabled_types(user):
    """Return the library media types the user has enabled, in Yamtrack's order."""
    return [
        value for value in user.get_enabled_media_types() if value not in HIDDEN_TYPES
    ]


def types_with_titles(user):
    """Return the enabled types the user has at least one title of."""
    return [
        value
        for value in enabled_types(user)
        if apps.get_model("app", value).objects.filter(user=user).exists()
    ]


def _latest(queryset, outer, field):
    """Subquery with the newest `field` among the rows that point at the entry."""
    rows = queryset.filter(**{outer: OuterRef("pk")}).order_by().values(outer)
    return Subquery(rows.annotate(latest=Max(field)).values("latest"))


def title_rows(user, media_type, *, with_touched=False):
    """Return one row per title of a type: the user's latest entry of it."""
    model = apps.get_model("app", media_type)
    queryset = model.objects.filter(user=user)
    is_tv = media_type == MediaTypes.TV.value

    # A series has no end date of its own: it comes from its episodes.
    episodes = Episode.objects.filter(related_season__item__season_number__gt=0)
    queryset = queryset.annotate(
        finished=_latest(episodes, "related_season__related_tv", "end_date")
        if is_tv
        else F("end_date"),
    )
    extra = []
    if with_touched:
        # Yamtrack's history records every change of status, score or progress.
        queryset = queryset.annotate(
            changed=_latest(model.history.model.objects.all(), "id", "history_date"),
        )
        extra.append("changed")
        if is_tv:
            queryset = queryset.annotate(
                watched=_latest(
                    Episode.objects.all(),
                    "related_season__related_tv",
                    "created_at",
                ),
            )
            extra.append("watched")

    values = queryset.order_by("created_at", "id").values(
        "id",
        "item_id",
        "item__title",
        "status",
        "score",
        "created_at",
        "finished",
        *extra,
    )
    # Repeats of a title: the newest entry, which comes last, wins. Only the
    # finish date is the latest of all of them: a rewatch can be logged with an
    # old date, or none.
    by_item = {}
    finished = {}
    for value in values:
        item_id = value["item_id"]
        by_item[item_id] = value
        if value["finished"]:
            finished[item_id] = max(
                value["finished"], finished.get(item_id, value["finished"])
            )
    # What is planned may show a status of our own (spec 0014).
    ours = {
        item_id: (state, since)
        for item_id, state, since in TitleState.objects.filter(
            user=user,
            item__media_type=media_type,
        ).values_list("item_id", "state", "since")
        if item_id in by_item and by_item[item_id]["status"] == Status.PLANNING.value
    }
    calculated = averages.under(user, media_type)
    for item_id, (state, since) in ours.items():
        by_item[item_id] |= {"status": state, "changed_state": since}
    return [
        Row(
            media_type=media_type,
            entry_id=value["id"],
            item_id=item_id,
            title=value["item__title"],
            status=value["status"],
            score=value["score"],
            created_at=value["created_at"],
            finished=finished.get(item_id),
            touched=max(
                date
                for date in (
                    value.get("changed"),
                    value.get("watched"),
                    value.get("changed_state"),
                    value["created_at"],
                )
                if date
            )
            if with_touched
            else None,
            average=calculated[item_id].score
            if value["score"] is None and item_id in calculated
            else None,
        )
        for item_id, value in by_item.items()
    ]


def _newest_first(date):
    """Sort key: most recent first, missing dates last."""
    return (date is None, -date.timestamp() if date else 0)


KEYS = {
    "touched": lambda row: (_newest_first(row.touched), -row.entry_id),
    # "Continuar": what is in progress, then what is paused.
    "continue": lambda row: (
        row.status != Status.IN_PROGRESS.value,
        _newest_first(row.touched),
        -row.entry_id,
    ),
    "added": lambda row: (_newest_first(row.created_at), -row.entry_id),
    "finished": lambda row: (
        _newest_first(row.finished),
        _newest_first(row.created_at),
        -row.entry_id,
    ),
    "score": lambda row: (row.shown is None, -(row.shown or 0), fold(row.title)),
    "title": lambda row: (fold(row.title), row.entry_id),
}


def _as_asked(row, statuses):
    """Return the card standing for the entry whose status was asked for.

    A card shows where the anime is now, which hides a season still to come.
    """
    if not statuses or row.status in statuses:
        return row
    return next((one for one in row.waiting if one.status in statuses), row)


def _known(model_field, ids):
    """Return what is stored of these items, by item id (spec 0029).

    Films, series and games keep it in ItemInfo; anime in AnimeEntry.
    """
    found = dict(
        ItemInfo.objects.filter(item_id__in=ids)
        .exclude(**{model_field: ItemInfo._meta.get_field(model_field).get_default()})
        .values_list("item_id", model_field),
    )
    anime = dict(
        Item.objects.filter(
            id__in=ids,
            source=Sources.MAL.value,
            media_type=MediaTypes.ANIME.value,
        ).values_list("media_id", "id"),
    )
    entries = AnimeEntry.objects.filter(media_id__in=anime).exclude(
        **{model_field: AnimeEntry._meta.get_field(model_field).get_default()},
    )
    for media_id, value in entries.values_list("media_id", model_field):
        found[anime[media_id]] = value
    return found


def _card_english(row):
    """Return the English name of a card of seasons; "" of anything else.

    The season that names the card need not be in the library.
    """
    return row.card["english"] if row.card else ""


def _by_name(rows, text):
    """Return how each of these rows is found by its names (spec 0029).

    Every word typed has to be in the same name, in any order. 0 is by the
    stored or the English name, 1 by another one, None not at all.
    """
    words = fold(text).split()
    ids = [item_id for row in rows for item_id in row.items]
    english = _known("english", ids)
    others = _known("names", ids)

    def has(names):
        return any(all(word in name for word in words) for name in map(fold, names))

    def found(row):
        stored = [*(row.names or (row.title,)), *filter(None, [_card_english(row)])]
        if has([*stored, *(english[i] for i in row.items if i in english)]):
            return 0
        more = [name for i in row.items for name in others.get(i, ())]
        return 1 if has(more) else None

    return found


def _matcher(user, filters, by_name=None):
    """Return a test telling whether a row passes every filter."""
    tests = []
    if by_name:
        tests.append(lambda row: by_name(row) is not None)
    if statuses := set(filters.get("status") or ()):
        tests.append(lambda row: row.status in statuses)
    if (minimum := filters.get("min_score")) is not None:
        tests.append(lambda row: row.shown is not None and row.shown >= minimum)
    if filters.get("finished"):
        tests.append(lambda row: row.finished is not None)
    if filters.get("unrated"):
        tests.append(lambda row: row.score is None)
    if filters.get("favorite"):
        favorites = set(
            Favorite.objects.filter(user=user).values_list("item_id", flat=True),
        )
        tests.append(lambda row: not favorites.isdisjoint(row.items))
    if keys := {fold(name) for name in filters.get("tags") or ()}:
        # Every chosen tag, not any of them.
        tagged = set(
            TaggedItem.objects.filter(tag__user=user, tag__key__in=keys)
            .values("item_id")
            .annotate(found=Count("tag_id"))
            .filter(found=len(keys))
            .values_list("item_id", flat=True),
        )
        tests.append(lambda row: not tagged.isdisjoint(row.items))
    # Empty when no title passes, which is not the same as nothing asked.
    if (described := _described(filters)) is not None:
        tests.append(lambda row: not described.isdisjoint(row.items))
    tests.extend(
        lambda row, wanted=wanted: not wanted.isdisjoint(row.items)
        for wanted in _marked(user, filters)
    )
    return lambda row: all(test(row) for test in tests)


def filtered_items(user, media, filters):
    """Return the item ids of the titles that pass, the last added first.

    One per title: the seasons of an anime are not folded into one card.
    """
    types = [value for value in enabled_types(user) if media in (None, value)]
    rows = [row for value in types for row in title_rows(user, value)]
    text = filters.get("q", "").strip()
    by_name = _by_name(rows, text) if text else None
    matched = sorted(filter(_matcher(user, filters, by_name), rows), key=KEYS["added"])
    return [row.item_id for row in matched]


def _marked(user, filters):
    """Yield, for each mark asked for, the titles that have it."""
    if played := set(filters.get("played_on") or ()):
        there = PlayedPlatform.objects.filter(user=user, name__in=played)
        yield set(there.values_list("item_id", flat=True))
    if filters.get("steam"):
        yield set(_on_steam(user).values_list("item_id", flat=True))


def _on_steam(user):
    """Return the item ids of the titles on the user's Steam (spec 0015)."""
    return SteamGame.objects.filter(user=user, owned=True, item__isnull=False)


def _described(filters):
    """Return the titles that pass what is asked of what a title is.

    None when nothing is asked. Any of the genres, any of the platforms, and so on.
    """
    # Each source writes a company its own way: "Wit Studio", "WIT STUDIO".
    asked = {
        name: {fold(one) if name in ROLES else one for one in filters.get(name) or ()}
        for name in LISTS
    }
    asked = {name: wanted for name, wanted in asked.items() if wanted}
    first = filters.get("year_from")
    last = filters.get("year_to")
    if not (asked or first or last):
        return None
    stored = ItemInfo.objects.all()
    if first:
        stored = stored.filter(year__gte=first)
    if last:
        stored = stored.filter(year__lte=last)
    # Lists are matched here: SQLite cannot look inside them.
    return {
        item_id
        for item_id, *known in stored.values_list("item_id", *asked)
        if all(
            not wanted.isdisjoint(map(fold, its) if name in ROLES else its)
            for (name, wanted), its in zip(asked.items(), known, strict=True)
        )
    }


def _one_spelling(names):
    """Return each company once, in the spelling most titles have."""
    spellings = {}
    for name, times in Counter(names).most_common():
        spellings.setdefault(fold(name), (name, times))
    return sorted((name for name, _ in spellings.values()), key=fold)


def facets(user, media=None):
    """Return the genres, companies, platforms and years of the user's titles."""
    mine = Q(pk__in=())
    for media_type in enabled_types(user):
        if media in (None, media_type):
            model = apps.get_model("app", media_type)
            mine |= Q(item_id__in=model.objects.filter(user=user).values("item_id"))
    found = {name: [] for name in LISTS}
    years = set()
    for year, *known in ItemInfo.objects.filter(mine).values_list("year", *LISTS):
        for name, its in zip(LISTS, known, strict=True):
            found[name] += its
        if year:
            years.add(year)
    played = PlayedPlatform.objects.filter(mine, user=user)
    return {
        "genres": sorted(set(found["genres"]), key=fold),
        "platforms": sorted(set(found["platforms"]), key=fold),
        **{role: _one_spelling(found[role]) for role in ROLES},
        "played_on": sorted(set(played.values_list("name", flat=True)), key=fold),
        "steam": SteamGame.objects.filter(mine, user=user, owned=True).exists(),
        "first_year": min(years, default=None),
        "last_year": max(years, default=None),
    }


def _load(user, rows):
    """Return the full entries of these rows, in the same order."""
    ids = {}
    for row in rows:
        ids.setdefault(row.media_type, []).append(row.entry_id)
    entries = {}
    for media_type, wanted in ids.items():
        model = apps.get_model("app", media_type)
        queryset = model.objects.filter(user=user, id__in=wanted).select_related(
            "item__shelfaware_look",
        )
        queryset = BasicMedia.objects._apply_prefetch_related(queryset, media_type)
        entries.update({(media_type, entry.id): entry for entry in queryset})
    return [entries[row.media_type, row.entry_id] for row in rows]


def library(
    user,
    *,
    media=None,
    sort="touched",
    offset=0,
    limit=40,
    keep=None,
    fill=False,
    songs=False,
    **filters,
):
    """Return one page of the library.

    `library_total` counts what the media choice alone would list, so the front
    can say "7 of 19". `keep` returns those titles instead, by item id and in
    that order, whether or not they still pass the filters; with `fill`, others
    that pass them follow while there is room.

    With `songs`, the hearted and scored songs go among the titles of all media
    (spec 0024); they come apart, each with the place it takes in the page.
    """
    types = [value for value in enabled_types(user) if media in (None, value)]
    with_touched = sort in ("touched", "continue")
    rows = [
        row
        for value in types
        # Which entry of an anime is the current one depends on the last touched.
        for row in title_rows(
            user,
            value,
            with_touched=with_touched or value == MediaTypes.ANIME.value,
        )
    ]
    rows = anime_cards.fold(user, rows)
    library_total = len(rows)

    list_id = filters.get("list")
    listed = _list_members(user, list_id) if list_id else {}
    statuses = set(filters.get("status") or ())
    rows = [_as_asked(row, statuses) for row in rows]
    text = filters.get("q", "").strip()
    by_name = _by_name(rows, text) if text else None
    matched = list(filter(_matcher(user, filters, by_name), rows))
    if list_id:
        matched = [row for row in matched if not listed.keys().isdisjoint(row.items)]
    music = {}
    if songs and media is None and not keep and sort != "continue":
        found = shelf.among_titles(user)
        library_total += len(found)
        music = {song.track_id: song for song in shelf.filtered(found, filters)}
        matched += map(_song_row, music.values())
    total = len(matched)
    end = offset + limit
    if sort == "listed":
        matched.sort(
            key=lambda row: (
                _newest_first(
                    max(filter(None, map(listed.get, row.items)), default=None),
                ),
                -row.entry_id,
            ),
        )
    else:
        matched.sort(key=KEYS[sort])
    if by_name:
        # What was found only by a synonym comes after. Songs were already
        # searched, by their artist too.
        matched.sort(key=lambda row: row.media_type != MUSIC and by_name(row) == 1)
    asked = []
    if keep:
        page, asked = _kept(rows, keep)
        if fill:
            others = [row for row in matched if row not in page]
            page += others[: max(0, limit - len(page))]
    else:
        page = matched[offset:end]

    placed = [
        shelf.described(music[row.entry_id]) | {"at": at}
        for at, row in enumerate(page)
        if row.media_type == MUSIC
    ]
    page = [row for row in page if row.media_type != MUSIC]
    results = describe(user, _load(user, page))
    _dress(user, page, results)
    if text:
        _name_in_english(page, results)
    return {
        "results": results,
        "songs": placed,
        # With `keep`: the item id that brought each of the first results.
        "asked": asked,
        "total": total,
        "library_total": library_total,
        "next_offset": end if end < total else None,
        "outside_list": _outside(listed, rows, media) if list_id else None,
    }


def _song_row(song):
    """Return a song as a row, to be sorted with the titles."""
    return Row(
        MUSIC,
        song.track_id,
        0,
        song.title,
        song.status,
        song.score,
        song.added_at,
        song.finished,
        song.changed_at,
    )


def _kept(rows, keep):
    """Return the rows of these items in that order, each once, and by which id."""
    by_item = {item_id: row for row in rows for item_id in row.items}
    page = []
    asked = []
    for item_id in keep:
        row = by_item.get(item_id)
        if row and row not in page:
            page.append(row)
            asked.append(item_id)
    return page, asked


def _name_in_english(rows, titles):
    """Add to each title found its name in English, when it is another."""
    english = _known("english", [row.item_id for row in rows if not row.card])
    for row, title in zip(rows, titles, strict=True):
        shown = row.card["name"] if row.card else title["title"]
        found = _card_english(row) if row.card else english.get(row.item_id, "")
        if found and fold(found) != fold(shown):
            title["english"] = found


def _dress(user, rows, titles):
    """Add to the titles of anime what the grouping says of them."""
    for row, title in zip(rows, titles, strict=True):
        if row.moved:
            title["moved"] = True
    cards = [(row, title) for row, title in zip(rows, titles, strict=True) if row.card]
    if not cards:
        return
    covers = Item.objects.select_related("shelfaware_look").in_bulk(
        [row.card["cover"] for row, _ in cards],
    )
    favorites = set(
        Favorite.objects.filter(
            user=user,
            item_id__in=[item_id for row, _ in cards for item_id in row.members],
        ).values_list("item_id", flat=True),
    )
    for row, title in cards:
        card = dict(row.card)
        cover = covers[card.pop("cover")]
        card["image"] = _image(cover)
        card["colors"] = spine_colors(cover)
        card["score"] = None if card["score"] is None else float(card["score"])
        # Of the others: the title says it of the current entry.
        card["favorite"] = any(
            item_id in favorites for item_id in row.members if item_id != row.item_id
        )
        title["group"] = card


def _list_members(user, list_id):
    """Return when each title of a list of the user's was added to it."""
    mine = CustomList.objects.filter(Q(owner=user) | Q(collaborators=user))
    if not mine.filter(id=list_id).exists():
        msg = "list not found"
        raise Http404(msg)
    rules = (
        ListDetails.objects.filter(custom_list_id=list_id)
        .values_list("rules", flat=True)
        .first()
    )
    if rules:
        # What fills itself has no date of its own: the library's order holds.
        from shelfaware.lists import rule_items  # noqa: PLC0415

        return dict.fromkeys(rule_items(user, rules))
    return dict(
        CustomListItem.objects.filter(custom_list_id=list_id).values_list(
            "item_id",
            "date_added",
        ),
    )


def _outside(listed, rows, media):
    """Count the entries of a list that are not titles of the user's library."""
    missing = set(listed) - {item_id for row in rows for item_id in row.items}
    if media:
        items = Item.objects.filter(id__in=missing, media_type=media)
        return items.count()
    return len(missing)


def _image(item):
    """Return the cover of an item, None when it has none."""
    return item.image if item.image and item.image != settings.IMG_NONE else None


def spine_colors(item):
    """Return the spine colours, if they were read from the current cover."""
    look = getattr(item, "shelfaware_look", None)
    if look is None or not look.background or look.image != item.image:
        return None
    return {"background": look.background, "accent": look.accent, "text": look.text}


def _marks(user, item_ids):
    """Return the user's favourites, tags and platforms among these titles."""
    favorites = set(
        Favorite.objects.filter(user=user, item_id__in=item_ids).values_list(
            "item_id",
            flat=True,
        ),
    )
    tags = {}
    tagged = TaggedItem.objects.filter(tag__user=user, item_id__in=item_ids)
    for item_id, name in tagged.order_by("tag__key").values_list(
        "item_id",
        "tag__name",
    ):
        tags.setdefault(item_id, []).append(name)
    platforms = {}
    played = PlayedPlatform.objects.filter(user=user, item_id__in=item_ids)
    for item_id, name in played.order_by("name").values_list("item_id", "name"):
        platforms.setdefault(item_id, []).append(name)
    # The last day played on Steam of each title on it; two editions, the latest.
    on_steam = {}
    for item_id, played_at in (
        _on_steam(user)
        .filter(item_id__in=item_ids)
        .values_list("item_id", "last_played")
    ):
        dates = [date for date in (on_steam.get(item_id), played_at) if date]
        on_steam[item_id] = max(dates, default=None)
    return favorites, tags, platforms, on_steam


# What one press on a card records, per media type.
QUICK_ACTIONS = {
    "movie": "watch",
    "tv": "episode",
    "anime": "episode",
    "manga": "chapter",
    "comic": "issue",
    "boardgame": "play",
    "game": "hours",
    "book": "pages",
}


def quick_action(media_type, status):
    """Return the quick action a title offers, or None."""
    # Rewatches stay in Yamtrack; a finished game can still be played.
    if status == Status.COMPLETED.value and media_type != "game":
        return None
    return QUICK_ACTIONS.get(media_type)


def _finish_dates(user, entries):
    """Return the latest finish date among all viewings of each title.

    Series are left out: they have one entry, dated by its episodes.
    """
    wanted = {}
    for entry in entries:
        if entry.item.media_type != MediaTypes.TV.value:
            wanted.setdefault(entry.item.media_type, []).append(entry.item_id)
    dates = {}
    for media_type, item_ids in wanted.items():
        model = apps.get_model("app", media_type)
        rows = model.objects.filter(user=user, item_id__in=item_ids).order_by()
        dates.update(
            rows.values("item_id")
            .annotate(latest=Max("end_date"))
            .values_list("item_id", "latest"),
        )
    return dates


def describe(user, entries):
    """Describe media entries the way the front shows them."""
    item_ids = [entry.item_id for entry in entries]
    favorites, tags, platforms, on_steam = _marks(user, item_ids)
    finished = _finish_dates(user, entries)
    ours = states.of(user, [entry.item_id for entry in entries])
    episodes = anime_marks.watched(
        (entry.id, entry.progress)
        for entry in entries
        if entry.item.media_type == MediaTypes.ANIME.value
    )
    calculated = {}
    for media_type in {entry.item.media_type for entry in entries}:
        calculated |= averages.under(user, media_type, item_ids)
    described = []
    for entry in entries:
        title = _title(entry) | {
            "favorite": entry.item_id in favorites,
            "tags": tags.get(entry.item_id, []),
            "played_on": platforms.get(entry.item_id, []),
            "on_steam": entry.item_id in on_steam,
            "steam_last_played": on_steam.get(entry.item_id),
            "status": states.shown(entry.status, ours.get(entry.item_id)),
        }
        if average := calculated.get(entry.item_id):
            title["average"] = average._asdict() | {"score": float(average.score)}
        if entry.item.media_type == MediaTypes.ANIME.value:
            title["next_episode"] = anime_marks.following(episodes[entry.id])
        if entry.item_id in finished:
            title["finished_at"] = finished[entry.item_id]
        described.append(title)
    return described


def _title(media):
    """Describe what Yamtrack knows about one media entry."""
    item = media.item
    return {
        "id": item.id,
        "media_type": item.media_type,
        "source": item.source,
        "media_id": item.media_id,
        "title": item.title,
        "image": _image(item),
        "status": media.status,
        "score": float(media.score) if media.score is not None else None,
        "progress": media.progress,
        "finished_at": media.end_date,
        "added_at": media.created_at,
        "quick_action": quick_action(media.item.media_type, media.status),
        "yamtrack_url": media_url(item),
        "colors": spine_colors(item),
    }
