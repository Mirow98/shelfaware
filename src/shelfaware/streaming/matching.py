"""Which title and which episode of the catalogue a service is naming.

Precision comes before reach: when in doubt, the answer is to ask. Nothing
here writes anything.
"""

import re
from datetime import date

from django.apps import apps
from django.utils import timezone

from app.models import TV, Anime, Episode, MediaTypes, Sources, Status
from app.providers import services
from integrations.webhooks import anime_mappings
from shelfaware.models import StreamingTitle
from shelfaware.streaming import names, tmdb_data

MAX_CANDIDATES = 5
# Services of anime: of two titles with one name, the animation is meant.
ANIMATION_SERVICES = frozenset({"crunchyroll"})
# How many names under a series are tried, and how many of them must be episodes
# of it, to take one that is not as an episode too.
SIBLINGS_TRIED = 20
SIBLINGS_NEEDED = 2
# What each kind of title of a service may be here.
TYPES = {
    StreamingTitle.Kind.MOVIE: (MediaTypes.MOVIE.value,),
    StreamingTitle.Kind.SERIES: (MediaTypes.TV.value,),
    StreamingTitle.Kind.UNKNOWN: (MediaTypes.MOVIE.value, MediaTypes.TV.value),
}
# "Temporada 2", "Part 2": compared after names.key().
SEASON_LABEL = re.compile(
    r"\b(?:temporada|season|parte|part|volume|livro|book|capitulo|chapter) (\d+)\b",
)
LIMITED = ("minisserie", "miniserie", "limited series")
# A name that is only a number: "Episódio 5".
NUMBERED = re.compile(r"(?:episodio|episode|capitulo|chapter) (\d+)")


# What a title keeps of the one it was recognised as.
MATCH_FIELDS = (
    "media_type",
    "source",
    "media_id",
    "matched_title",
    "matched_year",
    "image",
)


def matched_as(row, found):
    """Set on a title the one of the catalogue it is, without saving."""
    row.state = StreamingTitle.State.MATCHED
    row.media_type = found["media_type"]
    row.source = found["source"]
    row.media_id = found["media_id"]
    row.matched_title = found["title"][:500]
    row.matched_year = found["year"]
    row.image = found["image"] or ""
    row.candidates = []


class Library:
    """The titles a user already has, to be found by name."""

    def __init__(self, user):
        """Read the movies and series of the library once."""
        self.by_name = {}
        for media_type in (MediaTypes.MOVIE.value, MediaTypes.TV.value):
            model = apps.get_model("app", media_type)
            rows = model.objects.filter(
                user=user,
                item__source=Sources.TMDB.value,
            ).values_list("item__media_id", "item__title", "item__image")
            for media_id, title, image in rows:
                same = self.by_name.setdefault((media_type, names.key(title)), {})
                same[media_id] = {
                    "media_type": media_type,
                    "source": Sources.TMDB.value,
                    "media_id": media_id,
                    "title": title,
                    "year": None,
                    "image": image,
                }

    def find(self, types, key):
        """Return the titles of these types with this name."""
        return [
            title
            for media_type in types
            for title in self.by_name.get((media_type, key), {}).values()
        ]


def _release_year(media_type, media_id):
    details = (
        services.get_media_metadata(
            media_type,
            media_id,
            Sources.TMDB.value,
        ).get("details")
        or {}
    )
    date = str(details.get("release_date") or details.get("first_air_date") or "")
    return int(date[:4]) if date[:4].isdigit() else None


def _remembered(row):
    """Return the answer given before to the same name of the same service."""
    others = StreamingTitle.objects.filter(
        user=row.user,
        service=row.service,
        key=row.key,
        state__in=(StreamingTitle.State.MATCHED, StreamingTitle.State.IGNORED),
    ).exclude(pk=row.pk)
    for other in others.order_by("-updated_at"):
        if row.external_id and other.external_id:
            continue
        unknown = StreamingTitle.Kind.UNKNOWN
        if other.kind == row.kind or unknown in (other.kind, row.kind):
            return other
    return None


def _same(result, key, year):
    """Tell whether a result has the name, and the year when both are known."""
    if key not in (names.key(result["title"]), names.key(result["original_title"])):
        return False
    return not (year and result["year"]) or abs(result["year"] - year) <= 1


def _identity(result):
    return result["media_type"], result["media_id"]


def _search(types, name, year, language, *, animation=False):
    """Return the one sure result, or None and the candidates to choose from."""
    key = names.key(name)
    exact, others = {}, {}
    for one_language in tmdb_data.languages(language):
        for media_type in types:
            for result in tmdb_data.search(media_type, name, one_language):
                bucket = exact if _same(result, key, year) else others
                bucket.setdefault(_identity(result), result)
        if exact:
            break
    if animation:
        drawn = {where: one for where, one in exact.items() if one.get("animated")}
        exact = drawn or exact
    if len(exact) == 1:
        return next(iter(exact.values())), []
    others = [one for where, one in others.items() if where not in exact]
    return None, [*exact.values(), *others][:MAX_CANDIDATES]


def suffixes(name):
    """Split "A: B: C" into ("A", "B: C") and ("A: B", "C")."""
    parts = name.split(": ")
    return [
        (": ".join(parts[:index]), ": ".join(parts[index:]))
        for index in range(1, len(parts))
    ]


def _lists_episodes(row, series, media_id, language):
    """Tell whether other names under this series are episodes of it."""
    prefix = f"{series}: "
    others = (
        StreamingTitle.objects.filter(
            user=row.user,
            service=row.service,
            name__startswith=prefix,
        )
        .exclude(pk=row.pk)
        .values_list("name", flat=True)[:SIBLINGS_TRIED]
    )
    found = 0
    for name in others:
        episode_names = [name.removeprefix(prefix)]
        found += bool(find_episode(media_id, language, episode_names=episode_names))
        if found == SIBLINGS_NEEDED:
            return True
    return False


def _is_animation(found, language):
    """Tell whether a title of the library is an animation."""
    ask = tmdb_data.languages(language)[0]
    if found["media_type"] == MediaTypes.MOVIE.value:
        return tmdb_data.movie(found["media_id"], ask).get("animated")
    return tmdb_data.show(found["media_id"], ask).get("animated")


def _as_an_episode(row, language):
    """Read a name of unknown kind as "series: episode".

    Accepted when the series is sure and has an episode of that name. Without
    one, only for a series all completed as anime whose other names are episodes:
    a movie of the same franchise must not pass for one.
    """
    for series, episode_name in suffixes(row.name):
        found, _ = _search(
            (MediaTypes.TV.value,),
            series,
            row.year,
            language,
            animation=row.service in ANIMATION_SERVICES,
        )
        if not found:
            continue
        media_id = found["media_id"]
        if find_episode(media_id, language, episode_names=[episode_name]) or (
            _lists_episodes(row, series, media_id, language)
            and completed_as_anime(row.user, media_id, "", language)
        ):
            return found
    return None


def recognise(row, library, language):
    """Set on a title which one of the catalogue it is, or put it in review."""
    before = _remembered(row)
    if before:
        row.state = before.state
        for name in MATCH_FIELDS:
            setattr(row, name, getattr(before, name))
        row.save()
        return

    types = TYPES[row.kind]
    animation = row.service in ANIMATION_SERVICES
    found = None
    mine = library.find(types, row.key)
    # A live-action in the library does not stand for the anime of its name.
    if len(mine) == 1 and (not animation or _is_animation(mine[0], language)):
        year = None
        if row.year:
            year = _release_year(mine[0]["media_type"], mine[0]["media_id"])
        if not year or abs(year - row.year) <= 1:
            found = mine[0] | {"year": year}

    candidates = []
    if not found:
        found, candidates = _search(
            types,
            row.name,
            row.year,
            language,
            animation=animation,
        )
    if not found and row.kind == StreamingTitle.Kind.UNKNOWN:
        found = _as_an_episode(row, language)

    if found:
        matched_as(row, found)
    else:
        row.state = StreamingTitle.State.REVIEW
        row.candidates = candidates
    row.save()


def _season_hint(season_name):
    key = names.key(season_name)
    if key in LIMITED:
        return 1
    found = SEASON_LABEL.search(key)
    return int(found.group(1)) if found else None


def _by_number(data, season, episode):
    for one in data["seasons"]:
        if one["number"] != season:
            continue
        for each in one["episodes"]:
            if each["number"] == episode:
                return {"season": season, **each}
    return None


def _sized_number(data, season, episode, season_size, named):
    """Return the episode of a service's numbers, if they can be trusted.

    The season has to be of the size the service says, and when the name found
    several, the number has to be one of them.
    """
    size = next(
        (len(one["episodes"]) for one in data["seasons"] if one["number"] == season),
        None,
    )
    found = _by_number(data, season, episode)
    if not found or size != season_size:
        return None
    if named and (season, episode) not in {(o["season"], o["number"]) for o in named}:
        return None
    return found


def episode_at(media_id, language, season, episode):
    """Return the episode of a number the user gave, or None."""
    data = tmdb_data.show(media_id, tmdb_data.languages(language)[0])
    return _by_number(data, season, episode)


def _labelled(data, season_name):
    """Return the season a label points to, by its name or its number."""
    if not season_name:
        return []
    key = names.key(season_name)
    named = [one for one in data["seasons"] if names.key(one["name"]) == key]
    if named:
        return named
    number = _season_hint(season_name)
    return [one for one in data["seasons"] if one["number"] == number]


def _by_name(data, season_name, wanted):
    """Return the episodes of these names, from the likeliest seasons that have any."""
    scopes = (
        _labelled(data, season_name),
        [one for one in data["seasons"] if one["number"]],
        [one for one in data["seasons"] if not one["number"]],
    )
    for scope in scopes:
        found = [
            {"season": season["number"], **episode}
            for season in scope
            for episode in season["episodes"]
            if names.key(episode["name"]) in wanted
        ]
        if found:
            return found
    return []


def _numbered(data, season_name, episode_name):
    """Read "Episódio 5" as number 5 of the season the label points to."""
    found = NUMBERED.fullmatch(names.key(episode_name))
    if not found:
        return None
    seasons = _labelled(data, season_name)
    if not season_name:
        regular = [one for one in data["seasons"] if one["number"]]
        seasons = regular if len(regular) == 1 else []
    if len(seasons) != 1:
        return None
    return _by_number(data, seasons[0]["number"], int(found.group(1)))


def _by_date(data, air_date, number, named):
    """Return the episode that aired then and has this number, when only one does.

    Within a day, as the service and the catalogue may count from different
    places. The number may be the one in its season or counted from the start of
    the series; a regular episode comes before a special.
    """
    wanted = {(one["season"], one["number"]) for one in named}
    regular, special = [], []
    position = 0
    for season in sorted(data["seasons"], key=lambda one: one["number"]):
        for episode in season["episodes"]:
            if season["number"]:
                position += 1
            where = (season["number"], episode["number"])
            if not episode["air_date"] or (wanted and where not in wanted):
                continue
            if abs((date.fromisoformat(episode["air_date"]) - air_date).days) > 1:
                continue
            counted = position if season["number"] else None
            if number in (episode["number"], counted):
                found = {"season": season["number"], **episode}
                (regular if season["number"] else special).append(found)
    found = regular or special
    return found[0] if len(found) == 1 else None


def find_episode(  # noqa: PLR0913
    media_id,
    language,
    *,
    season=None,
    episode=None,
    season_size=None,
    season_name="",
    episode_names=(),
    air_date=None,
):
    """Return the season, number and runtime of an episode, or None when unsure.

    By name first. Then by the day it aired together with its number. A service
    may split or join seasons its own way, so its numbers alone only settle what
    the name does not, and only when the season has as many episodes in the
    catalogue as the service says.
    """
    spoken = tmdb_data.languages(language)
    numbered = season is not None and episode is not None
    wanted = {names.key(name) for name in episode_names if name}
    named = []
    # "Episódio 12" is no name: a special may be called that, and it would win
    # over the number in the season.
    searched = {one for one in wanted if not NUMBERED.fullmatch(one)}
    for one_language in spoken if searched else ():
        named = _by_name(tmdb_data.show(media_id, one_language), season_name, searched)
        if named:
            break
    if len(named) == 1:
        return named[0]
    if air_date and episode is not None:
        data = tmdb_data.show(media_id, spoken[0])
        dated = _by_date(data, air_date, episode, named)
        if dated:
            return dated
    if numbered:
        data = tmdb_data.show(media_id, spoken[0])
        return _sized_number(data, season, episode, season_size, named)
    # Two episodes of one name: asking is better than guessing.
    if named or not wanted:
        return None
    data = tmdb_data.show(media_id, spoken[0])
    for name in episode_names:
        found = name and _numbered(data, season_name, name)
        if found:
            return found
    return None


def completed_as_anime(user, media_id, season_name, language):
    """Tell whether the season a viewing is of is all completed as anime.

    Then which episode it was makes no difference: the library has it. With no
    label, or one that points to no season of the catalogue, every season counts.
    """
    if not user.anime_enabled:
        return False
    show = tmdb_data.show(media_id, tmdb_data.languages(language)[0])
    regular = [one for one in show["seasons"] if one["number"]]
    labelled = [one for one in _labelled(show, season_name) if one["number"]]
    # Read once: it is large.
    mapping = anime_mappings.fetch_mapping_data()
    today = timezone.localdate().isoformat()
    wanted = set()
    for season in labelled or regular:
        for episode in season["episodes"]:
            if not episode["air_date"] or episode["air_date"] > today:
                continue
            target = anime_episode(
                media_id,
                show["tvdb_id"],
                season["number"],
                episode["number"],
                mapping,
            )
            if not target:
                return False
            wanted.add(target[0])
    done = Anime.objects.filter(
        user=user,
        item__source=Sources.MAL.value,
        item__media_id__in=wanted,
        status=Status.COMPLETED.value,
    ).values_list("item__media_id", flat=True)
    return bool(wanted) and set(done) == wanted


def _through_anilist(mapping, descriptor, episode):
    """Find the MyAnimeList episode by way of AniList.

    TMDB's numbering may lead only to AniList for some episodes, and that leads
    to MyAnimeList. AniDB is not asked: it counts some seasons one apart.
    """
    for other, ranges in mapping.get(descriptor, {}).items():
        if not other.startswith("anilist:"):
            continue
        # Yamtrack has no public function for this either.
        number = anime_mappings._map_episode_number(ranges, episode)
        if number is None:
            continue
        mal_id, found = anime_mappings._get_mal_mapping(mapping, other, number)
        if mal_id and found:
            return str(mal_id), found
    return None


def anime_episode(media_id, tvdb_id, season, episode, mapping=None):
    """Return (MAL id, number) of a series episode that is an anime, or None."""
    if mapping is None:
        mapping = anime_mappings.fetch_mapping_data()
    own = f"tmdb_show:{media_id}:s{season}"
    # Yamtrack has no public function for TMDB's numbering.
    mal_id, number = anime_mappings._get_mal_mapping(mapping, own, episode)
    if mal_id and number:
        return str(mal_id), number
    found = _through_anilist(mapping, own, episode)
    if found or not tvdb_id:
        return found
    mal_id, number = anime_mappings._get_mal_mapping(
        mapping,
        f"tvdb_show:{tvdb_id}:s{season}",
        episode,
    )
    return (str(mal_id), number) if mal_id and number else None


def anime_of_series(user, media_id, show, mapping=None):
    """Return the MAL ids of a series that the library has as anime."""
    if mapping is None:
        mapping = anime_mappings.fetch_mapping_data()
    mapped = set()
    for season in show["seasons"]:
        for episode in season["episodes"]:
            target = anime_episode(
                media_id,
                show["tvdb_id"],
                season["number"],
                episode["number"],
                mapping,
            )
            if target:
                mapped.add(target[0])
    return set(
        Anime.objects.filter(
            user=user,
            item__source=Sources.MAL.value,
            item__media_id__in=mapped,
        ).values_list("item__media_id", flat=True),
    )


def followed_as_series(user, media_id):
    """Tell whether the library has episodes of a series, specials aside."""
    return Episode.objects.filter(
        related_season__user=user,
        item__source=Sources.TMDB.value,
        item__media_id=media_id,
        item__season_number__gt=0,
    ).exists()


def kept_as_series(user, media_id, show, mapping=None):
    """Tell whether an anime the library has as a series stays one.

    Unless it only holds specials or nothing, and the anime is there too.
    """
    in_library = TV.objects.filter(
        user=user,
        item__source=Sources.TMDB.value,
        item__media_id=media_id,
    ).exists()
    if not in_library:
        return False
    return followed_as_series(user, media_id) or not anime_of_series(
        user,
        media_id,
        show,
        mapping,
    )


def anime_movie(media_id):
    """Return the MAL id of a movie that is an anime, or None."""
    mapping = anime_mappings.fetch_mapping_data()
    mal_id = anime_mappings.get_mal_id_from_tmdb_movie(mapping, media_id)
    return str(mal_id) if mal_id else None
