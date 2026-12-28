"""The episode the user chose for one viewing, and what is offered (spec 0025).

A pick is where that viewing goes, whatever its title was recognised as: an
episode of a series of TMDB or of an anime of MyAnimeList. Nothing here touches
the library: suggestions are only shown.
"""

from datetime import date

from app.models import TV, MediaTypes, Sources
from app.providers import mal, services
from integrations.webhooks import anime_mappings
from shelfaware import anime_groups, anime_info
from shelfaware.models import AnimeEntry, EpisodeChoice, StreamingViewing
from shelfaware.streaming import matching, names, tmdb_data

TMDB = Sources.TMDB.value
MAL = Sources.MAL.value
STATE = StreamingViewing.State
ANIME = MediaTypes.ANIME.value
# In a preview, what was recognised can be swapped too: nothing is written yet.
SWAPPABLE = (STATE.READY, STATE.AGAIN, STATE.DATING, STATE.PRESENT, STATE.LEFT)
# A long franchise is not all offered at once.
MOST_RELATED = 30
# Why an episode is suggested, the surest first.
CHOSEN, NAME, DATE, NUMBER = "chosen", "name", "date", "number"


def clear():
    """Return the fields of a viewing with no pick."""
    return {
        "picked_source": "",
        "picked_media_id": "",
        "picked_season": None,
        "picked_episode": None,
    }


# --- Where a pick goes ------------------------------------------------------


def _anime_metadata(media_id):
    return services.get_media_metadata(ANIME, media_id, MAL)


def episode_of(source, media_id, season, number, language):
    """Say how an episode is recorded, or None when the provider has no such one.

    Returns (media type, season, number, runtime).
    """
    if source == MAL:
        total = _anime_metadata(media_id).get("max_progress")
        if total and number > total:
            return None
        return ANIME, None, number, None
    found = season is not None and matching.episode_at(
        media_id,
        language,
        season,
        number,
    )
    if not found:
        return None
    return MediaTypes.TV.value, season, number, found["runtime"]


# --- The choice remembered --------------------------------------------------


def season_key(viewing):
    """Return the season as the service says it: its name, or else its number."""
    named = names.key(viewing.season_name)[:200]
    if named:
        return named
    return "" if viewing.season is None else str(viewing.season)


def remember(viewing):
    """Keep where a season goes, or forget it when it is back in its series."""
    title = viewing.title
    mine = {"title": title, "season_key": season_key(viewing)}
    if viewing.picked_source == TMDB and viewing.picked_media_id == title.media_id:
        EpisodeChoice.objects.filter(**mine).delete()
        return
    offset = None
    if viewing.episode is not None:
        offset = viewing.picked_episode - viewing.episode
    EpisodeChoice.objects.update_or_create(
        **mine,
        defaults={
            "source": viewing.picked_source,
            "media_id": viewing.picked_media_id,
            "season": viewing.picked_season,
            "offset": offset,
        },
    )


def held(viewing):
    """Tell whether the season of a viewing waits for the user to confirm it."""
    return EpisodeChoice.objects.filter(
        title_id=viewing.title_id,
        season_key=season_key(viewing),
    ).exists()


# --- What is offered --------------------------------------------------------


def related_anime(user, media_id, show):
    """Return the MyAnimeList ids of the anime that go with a series."""
    if not user.anime_enabled:
        return []
    mapping = anime_mappings.fetch_mapping_data()
    mapped = {}
    for season in show["seasons"]:
        for episode in season["episodes"]:
            target = matching.anime_episode(
                media_id,
                show["tvdb_id"],
                season["number"],
                episode["number"],
                mapping,
            )
            if target:
                mapped[target[0]] = True
    return _with_group(user, list(mapped))


def _with_group(user, media_ids):
    """Return these anime and the others of their groups."""
    placing = anime_groups.Placing(user, media_ids)
    found = dict.fromkeys(media_ids)
    for media_id in media_ids:
        found.update(dict.fromkeys(placing.members(placing.key(media_id))))
    return list(found)[:MOST_RELATED]


class Shelf:
    """The episodes of series and anime, as the screen shows them.

    Read once for one request. `language` is the one of the screen.
    """

    def __init__(self, user, language):
        """Prepare to read for a user."""
        self.user = user
        self.language = tmdb_data.languages(language)[0]
        self._anime = {}
        self._titles = {}

    def show(self, media_id):
        """Return a series with its seasons and episodes."""
        return tmdb_data.show(media_id, self.language)

    def anime(self, media_id, language=None):
        """Return what is known of the episodes of an anime, by number.

        Empty without TheTVDB: the numbers are then all there is.
        """
        where = (media_id, language or self.language)
        if where not in self._anime:
            try:
                found = anime_info.fetch(media_id, where[1])
            except anime_info.FAILURES:
                anime_info.logger.warning(
                    "Episodes of anime %s not available",
                    media_id,
                    exc_info=True,
                )
                found = None
            self._anime[where] = found["episodes"] if found else {}
        return self._anime[where]

    def anime_title(self, media_id):
        """Return the name of an anime."""
        if media_id not in self._titles:
            known = AnimeEntry.objects.filter(media_id=media_id).exclude(title="")
            entry = known.first()
            self._titles[media_id] = (
                entry.title if entry else _anime_metadata(media_id)["title"]
            )
        return self._titles[media_id]

    def anime_numbers(self, media_id):
        """Return the numbers an anime has."""
        total = _anime_metadata(media_id).get("max_progress")
        known = self.anime(media_id)
        return range(1, (total or max(known, default=0)) + 1)

    def reference(self, source, media_id, season, number):
        """Return one episode as the screen shows it; None when there is none."""
        if number is None:
            return None
        found = {
            "source": source,
            "media_id": media_id,
            "season": season,
            "number": number,
            "name": "",
            "image": None,
            "air_date": None,
        }
        if source == MAL:
            info = self.anime(media_id).get(number) or {}
            return found | {
                "season": None,
                "show": self.anime_title(media_id),
                "name": info.get("title") or "",
                "image": info.get("image"),
                "air_date": info.get("aired"),
            }
        show = self.show(media_id)
        for one in show["seasons"]:
            if one["number"] != season:
                continue
            for episode in one["episodes"]:
                if episode["number"] == number:
                    still = episode.get("still")
                    return found | {
                        "show": show["title"],
                        "name": episode["name"],
                        "image": tmdb_data.image_url(still),
                        "air_date": episode["air_date"],
                    }
        return None


class Offers:
    """What can be suggested for the viewings of one series."""

    def __init__(self, shelf, title, language):
        """Gather every episode the series and its anime have.

        `language` is the one the service names things in.
        """
        self.shelf = shelf
        self.media_id = title.media_id
        # Each episode once, by where it would be recorded.
        self.rows = {}
        # The episode of TMDB that leads to each place, for the season labels.
        self.seasons = []
        spoken = tmdb_data.languages(language)
        show = tmdb_data.show(self.media_id, spoken[0])
        self.seasons = show["seasons"]
        # The names of the screen's language too: a file may only say "pt",
        # which TMDB answers in European Portuguese.
        others = [shelf.language] if shelf.language not in spoken else []
        self._add_series(spoken + others, show)
        for media_id in related_anime(shelf.user, self.media_id, show):
            self._add_anime(media_id, language)

    def _row(self, target):
        return self.rows.setdefault(
            target,
            {
                "target": target,
                "season": None,
                "number": None,
                "position": None,
                "anime_number": None,
                "names": set(),
                "dates": set(),
            },
        )

    def _add_series(self, spoken, show):
        user = self.shelf.user
        # What the library already has as a series stays a series.
        mapping = None
        if (
            user.anime_enabled
            and not TV.objects.filter(
                user=user,
                item__media_id=self.media_id,
                item__source=TMDB,
            ).exists()
        ):
            mapping = anime_mappings.fetch_mapping_data()
        shows = [show] + [tmdb_data.show(self.media_id, one) for one in spoken[1:]]
        position = 0
        places = {}
        for season in sorted(show["seasons"], key=lambda one: one["number"]):
            for episode in season["episodes"]:
                position += bool(season["number"])
                number = episode["number"]
                anime = mapping and matching.anime_episode(
                    self.media_id,
                    show["tvdb_id"],
                    season["number"],
                    number,
                    mapping,
                )
                target = (
                    (MAL, anime[0], None, anime[1])
                    if anime
                    else (TMDB, self.media_id, season["number"], number)
                )
                row = self._row(target)
                row["season"], row["number"] = season["number"], number
                row["position"] = position if season["number"] else None
                if anime:
                    row["anime_number"] = anime[1]
                places[season["number"], number] = row
        for one in shows:
            for season in one["seasons"]:
                for episode in season["episodes"]:
                    row = places.get((season["number"], episode["number"]))
                    if not row:
                        continue
                    row["names"].add(names.key(episode["name"]))
                    if episode["air_date"]:
                        row["dates"].add(date.fromisoformat(episode["air_date"]))

    def _add_anime(self, media_id, language):
        for spoken in dict.fromkeys((language or "en", self.shelf.language, "en")):
            for number, info in self.shelf.anime(media_id, spoken).items():
                row = self._row((MAL, media_id, None, number))
                row["anime_number"] = number
                row["names"].add(names.key(info.get("title") or ""))
                if info.get("aired"):
                    row["dates"].add(date.fromisoformat(info["aired"]))

    def _labelled(self, season_name):
        """Return the numbers of the seasons a label points to."""
        return {
            one["number"]
            for one in matching._labelled(
                {"seasons": self.seasons},
                season_name,
            )
        }

    def _chosen(self, viewing):
        choice = EpisodeChoice.objects.filter(
            title_id=viewing.title_id,
            season_key=season_key(viewing),
        ).first()
        if not choice or choice.offset is None or viewing.episode is None:
            return None
        number = viewing.episode + choice.offset
        if number < 1 or not self.shelf.reference(
            choice.source,
            choice.media_id,
            choice.season,
            number,
        ):
            return None
        if choice.source == MAL and number not in self.shelf.anime_numbers(
            choice.media_id,
        ):
            return None
        return choice.source, choice.media_id, choice.season, number

    def _by_name(self, viewing):
        wanted = names.key(viewing.episode_name)
        # "Episode 2" is no name: every season has one.
        if not wanted or matching.NUMBERED.fullmatch(wanted):
            return []
        found = [row for row in self.rows.values() if wanted in row["names"]]
        if len(found) > 1:
            labelled = self._labelled(viewing.season_name)
            found = [row for row in found if row["season"] in labelled] or found
        return found

    def _by_date(self, viewing):
        if not viewing.air_date or viewing.episode is None:
            return []
        found = [
            row
            for row in self.rows.values()
            if viewing.episode
            in (row["number"], row["position"], row["anime_number"])
            and any(abs((one - viewing.air_date).days) <= 1 for one in row["dates"])
        ]
        # A regular episode comes before a special.
        return [row for row in found if row["season"] != 0] or found

    def _by_number(self, viewing):
        if viewing.episode is None:
            return []
        seasons = self._labelled(viewing.season_name)
        if viewing.season is not None:
            seasons = {viewing.season}
        elif not viewing.season_name:
            seasons = {one["number"] for one in self.seasons if one["number"]}
        return [
            row
            for row in self.rows.values()
            if row["season"] in seasons and row["number"] == viewing.episode
        ]

    def season_of(self, viewing):
        """Return the season of the series a viewing speaks of, or None."""
        labelled = self._labelled(viewing.season_name)
        if len(labelled) == 1:
            return labelled.pop()
        known = {one["number"] for one in self.seasons}
        return viewing.season if viewing.season in known else None

    def suggest(self, viewing):
        """Return (target, reason) for a viewing; (None, "") when unsure."""
        chosen = self._chosen(viewing)
        if chosen:
            return chosen, CHOSEN
        for reason, find in (
            (NAME, self._by_name),
            (DATE, self._by_date),
            (NUMBER, self._by_number),
        ):
            found = find(viewing)
            if len(found) == 1:
                return found[0]["target"], reason
        return None, ""


def _current(shelf, viewing):
    """Return the episode a recognised viewing goes to."""
    if viewing.state == STATE.REVIEW:
        return None
    if viewing.picked_source:
        return shelf.reference(
            viewing.picked_source,
            viewing.picked_media_id,
            viewing.picked_season,
            viewing.picked_episode,
        )
    if viewing.media_type == ANIME:
        return shelf.reference(MAL, viewing.media_id, None, viewing.episode_number)
    if viewing.media_type == MediaTypes.TV.value:
        return shelf.reference(
            TMDB,
            viewing.media_id,
            viewing.season_number,
            viewing.episode_number,
        )
    return None


def pickable(title):
    """Tell whether the viewings of a title have episodes to choose from."""
    return title.media_type == MediaTypes.TV.value and bool(title.media_id)


def title_viewings(batch, title, language):
    """Return the viewings of a title that can be answered, with what is offered."""
    states = [STATE.REVIEW]
    if batch.state == batch.State.PREVIEW:
        states += SWAPPABLE
    viewings = list(
        batch.viewings.filter(title=title, state__in=states).order_by(
            "watched_at",
            "season",
            "episode",
            "id",
        ),
    )
    offers = shelf = None
    if pickable(title):
        shelf = Shelf(batch.user, language)
        offers = Offers(shelf, title, batch.language)
    found = []
    for viewing in viewings:
        current = shelf and _current(shelf, viewing)
        target, reason = None, ""
        # A finished anime is there with no episode: nothing is missing.
        if offers and not current and viewing.state != STATE.PRESENT:
            target, reason = offers.suggest(viewing)
        found.append(
            {
                "id": viewing.pk,
                "day": viewing.day,
                "season_name": viewing.season_name,
                "episode_name": viewing.episode_name,
                "season": viewing.season,
                "episode": viewing.episode,
                "state": viewing.state,
                "opens_season": offers and offers.season_of(viewing),
                "current": current,
                "suggestion": target and shelf.reference(*target),
                "reason": reason,
            },
        )
    return found


def episode_list(user, source, media_id, season, language):
    """Return what the picker shows of one series or anime."""
    shelf = Shelf(user, language)
    if source == MAL:
        numbers = shelf.anime_numbers(media_id)
        related = [one for one in _with_group(user, [media_id]) if one != media_id]
        return {
            "source": MAL,
            "media_id": media_id,
            "title": shelf.anime_title(media_id),
            "seasons": [],
            "season": None,
            "episodes": [shelf.reference(MAL, media_id, None, one) for one in numbers],
            "related": _named(shelf, related),
        }
    show = shelf.show(media_id)
    seasons = sorted(
        show["seasons"],
        # The specials last.
        key=lambda one: (not one["number"], one["number"]),
    )
    chosen = next(
        (one for one in seasons if one["number"] == season),
        seasons[0] if seasons else None,
    )
    episodes = chosen["episodes"] if chosen else []
    return {
        "source": TMDB,
        "media_id": media_id,
        "title": show["title"],
        "seasons": [{"number": one["number"], "name": one["name"]} for one in seasons],
        "season": chosen["number"] if chosen else None,
        "episodes": [
            shelf.reference(TMDB, media_id, chosen["number"], one["number"])
            for one in episodes
        ],
        "related": _named(shelf, related_anime(user, media_id, show)),
    }


def _named(shelf, media_ids):
    return [
        {"source": MAL, "media_id": one, "title": shelf.anime_title(one)}
        for one in media_ids
    ]


def search_anime(query):
    """Return the anime a name finds, as the candidates of a title are shown."""
    results = mal.search(ANIME, query, 1).get("results") or []
    return [
        {
            "media_type": ANIME,
            "media_id": str(one["media_id"]),
            "title": one["title"],
            "original_title": "",
            "year": None,
            "image": one.get("image"),
        }
        for one in results
    ]

