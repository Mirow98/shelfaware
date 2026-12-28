from datetime import timedelta
from io import StringIO
from unittest.mock import Mock, patch

import requests
from django.core.management import call_command
from django.utils import timezone

from app.models import Anime, Game, Item, MediaTypes, Movie, Sources, Status
from shelfaware import companies, info, tasks
from shelfaware.models import ItemInfo
from shelfaware.tests.base import LibraryTestCase
from shelfaware.tests.test_durations import failure

PROVIDER = "shelfaware.info.services.get_media_metadata"

INVOLVED = [
    {"company": {"name": "Both"}, "developer": True, "publisher": True},
    {"company": {"name": "Maker"}, "developer": True, "publisher": False},
    {"company": {"name": "Port"}, "developer": False, "publisher": False},
    # A row with no company is an answer cut short.
    {"developer": True},
]


def answer(media_type, media_id, source):  # noqa: ARG001
    """Answer as the providers do."""
    if media_type == MediaTypes.ANIME.value:
        return {"genres": ["Action"], "max_progress": 24}
    if media_type == MediaTypes.GAME.value:
        return {"genres": None, "max_progress": None}
    return {"genres": ["Drama", "Crime"], "max_progress": 1}


@patch(
    "app.models.providers.services.get_media_metadata",
    return_value={"max_progress": None},
)
class InfoTests(LibraryTestCase):
    """What a title is, fetched in the background."""

    def setUp(self):
        """No test asks who made a title unless it says what comes back."""
        super().setUp()
        patcher = patch("shelfaware.companies.services.api_request", return_value={})
        self.request = patcher.start()
        self.addCleanup(patcher.stop)
        patcher = patch("shelfaware.companies.igdb.get_access_token", return_value="t")
        patcher.start()
        self.addCleanup(patcher.stop)

    def title(self, model, media_type, source, **fields):
        entry = self.add(model, media_type, f"Título {self.count}", **fields)
        Item.objects.filter(pk=entry.item_id).update(source=source)
        return Item.objects.get(pk=entry.item_id)

    def pending(self):
        return set(info.pending_items().values_list("id", flat=True))

    def library(self):
        return (
            self.title(Movie, "movie", Sources.TMDB.value),
            self.title(
                Anime,
                "anime",
                Sources.MAL.value,
                status=Status.PLANNING,
            ),
            self.title(Game, "game", Sources.IGDB.value),
        )

    def test_asks_about_every_title_of_a_library(self, _):
        movie, anime, game = self.library()
        # Typed by hand, and left by nobody's library.
        self.title(Movie, "movie", Sources.MANUAL.value)
        Item.objects.create(
            media_id="77",
            source=Sources.TMDB.value,
            media_type="movie",
            title="Solto",
        )

        self.assertEqual(self.pending(), {movie.id, anime.id, game.id})

    def test_stores_what_each_provider_says(self, _):
        movie, anime, game = self.library()

        with patch(PROVIDER, side_effect=answer):
            result = info.fetch_pending()

        self.assertEqual(result, (2, 1, set()))
        self.assertEqual(
            {row.item_id: (row.genres, row.episodes) for row in ItemInfo.objects.all()},
            {
                movie.id: (["Drama", "Crime"], None),
                anime.id: (["Action"], 24),
                game.id: ([], None),
            },
        )
        self.assertEqual(self.pending(), set())

    def test_a_blank_is_asked_again_after_a_month(self, _):
        movie, anime, game = self.library()
        ItemInfo.objects.create(item=movie, genres=["Drama"], detailed=True)
        # An anime still airing has no number of episodes yet.
        ItemInfo.objects.create(item=anime, genres=["Action"], detailed=True)
        ItemInfo.objects.create(item=game, detailed=True)
        self.assertEqual(self.pending(), set())

        month_ago = timezone.now() - timedelta(days=31)
        ItemInfo.objects.update(checked_at=month_ago)

        self.assertEqual(self.pending(), {anime.id, game.id})

    def test_keeps_the_year_and_the_platforms_of_games(self, _):
        movie, anime, game = self.library()

        def dated(media_type, *args):
            details = {
                MediaTypes.MOVIE.value: {"release_date": "1999-03-31"},
                MediaTypes.ANIME.value: {"start_date": "2023-09"},
                MediaTypes.GAME.value: {
                    "release_date": "2017-03-03",
                    "platforms": ["Switch", "Wii U"],
                },
            }[media_type]
            return answer(media_type, *args) | {"details": details}

        with patch(PROVIDER, side_effect=dated):
            info.fetch_pending()

        self.assertEqual(
            {row.item_id: (row.year, row.platforms) for row in ItemInfo.objects.all()},
            {
                movie.id: (1999, []),
                anime.id: (2023, []),
                game.id: (2017, ["Switch", "Wii U"]),
            },
        )

    def test_keeps_who_made_it(self, _):
        movie, anime, game = self.library()

        def request(source, *_, **__):
            if source == Sources.TMDB.value:
                names = ("A", "B", "C", "D", "A")
                return {"production_companies": [{"name": name} for name in names]}
            return [{"involved_companies": INVOLVED}]

        def made(media_type, *args):
            # Yamtrack's own lists of a film and of a game say too little.
            details = {"studios": ["Bones"], "companies": ["Port"]}
            return answer(media_type, *args) | {"details": details}

        self.request.side_effect = request
        with patch(PROVIDER, side_effect=made):
            info.fetch_pending()

        self.assertEqual(
            {
                row.item_id: (row.studios, row.developers, row.publishers)
                for row in ItemInfo.objects.all()
            },
            {
                movie.id: (["A", "B", "C", "D"], [], []),
                anime.id: (["Bones"], [], []),
                game.id: ([], ["Both", "Maker"], ["Both"]),
            },
        )

    def test_without_who_made_it_the_title_is_left_for_the_next_run(self, _):
        movie, _, _ = self.library()
        ItemInfo.objects.create(item=movie, genres=["Old"], studios=["Kept"])
        for error, waits in (
            (requests.ConnectionError(), True),
            (requests.HTTPError(response=Mock(status_code=500)), True),
            (requests.HTTPError(response=Mock(status_code=404)), False),
        ):
            with self.subTest(error=error):
                self.request.side_effect = error
                with patch(PROVIDER, side_effect=answer):
                    info.fetch_pending()

                self.assertEqual(movie.id in self.pending(), waits)
                if waits:
                    stored = ItemInfo.objects.get(item=movie)
                    self.assertEqual(stored.studios, ["Kept"])

    def test_an_expired_token_of_igdb_is_renewed(self, _):
        _, _, game = self.library()
        expired = requests.HTTPError(response=Mock(status_code=401))
        self.request.side_effect = [expired, [{"involved_companies": INVOLVED}]]

        found = companies.ask("game", "igdb", game.media_id, {})

        self.assertEqual(found["developers"], ["Both", "Maker"])

    def test_what_was_stored_before_is_asked_again_and_not_lost(self, _):
        movie, anime, game = self.library()
        for item in (movie, anime, game):
            ItemInfo.objects.create(item=item, genres=["Drama"], episodes=3)
        self.assertEqual(self.pending(), {movie.id, anime.id, game.id})

        with patch(PROVIDER, side_effect=failure(404)):
            info.fetch_pending()

        self.assertEqual(
            {(tuple(row.genres), row.episodes) for row in ItemInfo.objects.all()},
            {(("Drama",), 3)},
        )
        self.assertEqual(self.pending(), set())

    def test_reads_the_year_however_a_source_writes_it(self, _):
        for details, year in (
            ({"first_air_date": "2011-04-17"}, 2011),
            ({"publish_date": "March 2005"}, 2005),
            ({"publish_date": "cop. 1987"}, 1987),
            ({"year": "1995"}, 1995),
            ({"release_date": None, "year": 1979}, 1979),
            ({"release_date": "unknown"}, None),
            ({"year": "0"}, None),
            ({}, None),
        ):
            with self.subTest(details):
                self.assertEqual(info.release_year(details), year)

    def test_a_provider_down_is_left_for_the_next_run(self, _):
        movie, anime, game = self.library()

        def down(media_type, *args):
            if media_type == MediaTypes.MOVIE.value:
                raise failure(500)
            return answer(media_type, *args)

        with patch(PROVIDER, side_effect=down):
            result = info.fetch_pending()

        self.assertEqual(result, (1, 1, {Sources.TMDB.value}))
        self.assertEqual(self.pending(), {movie.id})

    def test_the_command_fills_at_once(self, _):
        self.library()
        out = StringIO()

        with patch(PROVIDER, side_effect=answer):
            call_command("fetch_info", stdout=out)

        self.assertIn("2 found, 1 without genre", out.getvalue())

    def test_the_schedule_fills_it_after_the_durations(self, _):
        self.library()

        with (
            patch(PROVIDER, side_effect=answer),
            patch("shelfaware.durations.fetch_pending", return_value=(0, 0, set())),
            patch("shelfaware.anime_groups.fetch_pending") as relations,
        ):
            tasks.fetch_durations()

        self.assertEqual(ItemInfo.objects.count(), 3)
        relations.assert_called_once()


class OtherNamesTests(LibraryTestCase):
    """The names a title is searched by (spec 0029)."""

    def test_a_film_in_english_and_portuguese(self):
        answer = {
            "original_title": "千と千尋の神隠し",
            "original_language": "ja",
            "translations": {
                "translations": [
                    {
                        "iso_639_1": "en",
                        "iso_3166_1": "US",
                        "data": {"title": "Spirited Away"},
                    },
                    {
                        "iso_639_1": "pt",
                        "iso_3166_1": "BR",
                        "data": {"title": "A Viagem de Chihiro"},
                    },
                ],
            },
        }

        with patch("shelfaware.companies.services.api_request", return_value=answer):
            found = companies.ask("movie", "tmdb", "129", {})

        self.assertEqual(found["english"], "Spirited Away")
        self.assertEqual(
            found["names"],
            ["Spirited Away", "千と千尋の神隠し", "A Viagem de Chihiro"],
        )

    def test_an_english_original_has_no_english_translation(self):
        answer = {"original_name": "Dark", "original_language": "en"}

        with patch("shelfaware.companies.services.api_request", return_value=answer):
            found = companies.ask("tv", "tmdb", "1", {})

        self.assertEqual((found["english"], found["names"]), ("Dark", ["Dark"]))
