"""An invented catalogue standing in for TMDB, MAL and the anime mapping."""

from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase

from app.models import Item, MediaTypes, Sources
from app.providers.services import ProviderAPIError
from shelfaware.streaming import names

AIRED = "2001-02-03"


def said(value, language):
    """Return a name in a language; a plain text is the same in every one."""
    if isinstance(value, str):
        return value
    return value.get(language) or value["en-US"]


class Catalogue:
    """Movies, series and anime that answer as the providers would.

    Names are a text, or a dict by language with at least "en-US".
    """

    def __init__(self):
        self.movies = {}
        self.shows = {}
        self.anime = {}
        self.mapping = {}
        self.asked = []
        self.down = False
        # Ids the provider no longer has.
        self.gone = set()

    def movie(
        self,
        media_id,
        title,
        *,
        year=2000,
        original=None,
        runtime=100,
        animated=False,
    ):
        self.movies[str(media_id)] = {
            "title": title,
            "original": original or said(title, "en-US"),
            "year": year,
            "runtime": runtime,
            "genres": [16] if animated else [18],
        }

    def show(
        self,
        media_id,
        title,
        seasons,
        *,
        year=2000,
        original=None,
        tvdb=None,
        animated=False,
    ):
        """Add a series; `seasons` maps a number to its episode names.

        A season may also be {"name": ..., "episodes": [...]}, and an episode
        (name, air date).
        """
        built = {}
        for number, season in seasons.items():
            if not isinstance(season, dict):
                season = {"episodes": season}
            built[number] = {
                "name": season.get("name") or f"Season {number}",
                "episodes": [
                    one if isinstance(one, tuple) else (one, AIRED)
                    for one in season["episodes"]
                ],
            }
        self.shows[str(media_id)] = {
            "title": title,
            "original": original or said(title, "en-US"),
            "year": year,
            "tvdb": tvdb,
            "seasons": built,
            "genres": [16] if animated else [18],
        }

    # --- what Yamtrack's request function would answer --------------------

    def request(self, provider, method, url, *, params=None, **_):
        if self.down:
            raise ProviderAPIError(Sources.TMDB.value, _Unavailable())
        path = url.split("/3/", 1)[1]
        language = params["language"]
        self.asked.append((path, language))
        if path.startswith("search/"):
            return self._search(path.split("/")[1], params["query"], language)
        kind, media_id = path.split("/")
        if media_id in self.gone:
            raise ProviderAPIError(Sources.TMDB.value, _NotFound())
        if kind == "movie":
            one = self.movies[media_id]
            return {
                "title": said(one["title"], language),
                "release_date": f"{one['year']}-05-05",
                "runtime": one["runtime"],
                "genres": [{"id": genre} for genre in one["genres"]],
            }
        return self._show(media_id, language, params["append_to_response"])

    def _search(self, media_type, query, language):
        found = []
        table = self.movies if media_type == "movie" else self.shows
        title, original, date = (
            ("title", "original_title", "release_date")
            if media_type == "movie"
            else ("name", "original_name", "first_air_date")
        )
        for media_id, one in table.items():
            every = [one["original"]]
            every += (
                [one["title"]]
                if isinstance(one["title"], str)
                else list(one["title"].values())
            )
            if any(names.key(query) in names.key(name) for name in every):
                found.append(
                    {
                        "id": int(media_id),
                        title: said(one["title"], language),
                        original: one["original"],
                        date: f"{one['year']}-05-05",
                        "poster_path": None,
                        "genre_ids": one["genres"],
                    },
                )
        return {"results": found, "total_pages": 1}

    def _show(self, media_id, language, append):
        one = self.shows[media_id]
        answer = {
            "name": said(one["title"], language),
            "first_air_date": f"{one['year']}-05-05",
            "seasons": [{"season_number": number} for number in one["seasons"]],
            "external_ids": {"tvdb_id": one["tvdb"]},
            "genres": [{"id": genre} for genre in one["genres"]],
        }
        for wanted in append.split(","):
            if not wanted.startswith("season/"):
                continue
            number = int(wanted.split("/")[1])
            season = one["seasons"][number]
            answer[wanted] = {
                "season_number": number,
                "name": said(season["name"], language),
                "episodes": [
                    {
                        "episode_number": index,
                        "name": said(name, language),
                        "air_date": air_date,
                        "runtime": 50,
                    }
                    for index, (name, air_date) in enumerate(season["episodes"], 1)
                ],
            }
        return answer

    # --- what Yamtrack's metadata function would answer -------------------

    def metadata(self, media_type, media_id, source, season_numbers=None, *_):
        if self.down:
            raise ProviderAPIError(Sources.TMDB.value, _Unavailable())
        media_id = str(media_id)
        if media_type == MediaTypes.MOVIE.value:
            one = self.movies[media_id]
            return {
                "title": said(one["title"], "en-US"),
                "image": "none",
                "max_progress": 1,
                "details": {"release_date": f"{one['year']}-05-05"},
            }
        if media_type == MediaTypes.ANIME.value:
            return {
                "title": f"Anime {media_id}",
                "image": "none",
                "max_progress": self.anime.get(media_id, 12),
                "details": {},
            }
        one = self.shows[media_id]

        def season(number):
            episodes = one["seasons"][number]["episodes"]
            return {
                "image": "none",
                "details": {},
                "max_progress": len(episodes),
                "episodes": [
                    {
                        "episode_number": index,
                        "air_date": air_date,
                        "name": said(name, "en-US"),
                        "still_path": None,
                    }
                    for index, (name, air_date) in enumerate(episodes, 1)
                ],
            }

        if media_type == MediaTypes.SEASON.value:
            return season(season_numbers[0])
        show = {
            "title": said(one["title"], "en-US"),
            "image": "none",
            "max_progress": sum(len(s["episodes"]) for s in one["seasons"].values()),
            "details": {"seasons": len(one["seasons"])},
            "related": {
                "seasons": [
                    {
                        "season_number": number,
                        "max_progress": len(value["episodes"]),
                        "image": "none",
                        "first_air_date": value["episodes"][0][1],
                    }
                    for number, value in sorted(one["seasons"].items())
                ],
            },
        }
        if media_type == "tv_with_seasons":
            return show | {f"season/{n}": season(n) for n in season_numbers}
        return show


class _Unavailable:
    """What a ProviderAPIError reads from the failed request."""

    class response:  # noqa: N801
        status_code = 503
        text = ""


class _NotFound(_Unavailable):
    class response:  # noqa: N801
        status_code = 404
        text = ""


class StreamingTestCase(TestCase):
    """Two users and the invented catalogue in the place of the providers."""

    def setUp(self):
        cache.clear()
        users = get_user_model().objects
        self.user = users.create_user(username="ana", password="x-1234567")
        self.other = users.create_user(username="bia", password="x-1234567")
        self.catalogue = Catalogue()
        for target, fake in (
            ("app.providers.services.api_request", self.catalogue.request),
            ("app.providers.services.get_media_metadata", self.catalogue.metadata),
            (
                "integrations.webhooks.anime_mappings.fetch_mapping_data",
                lambda: self.catalogue.mapping,
            ),
        ):
            patcher = patch(target, side_effect=fake)
            patcher.start()
            self.addCleanup(patcher.stop)
        # Saving a title would ask the calendar for releases.
        patcher = patch.object(Item, "fetch_releases")
        patcher.start()
        self.addCleanup(patcher.stop)
