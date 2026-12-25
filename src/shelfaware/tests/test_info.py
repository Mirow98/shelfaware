from datetime import timedelta
from io import StringIO
from unittest.mock import patch

from django.core.management import call_command
from django.utils import timezone

from app.models import Anime, Game, Item, MediaTypes, Movie, Sources, Status
from shelfaware import info, tasks
from shelfaware.models import ItemInfo
from shelfaware.tests.base import LibraryTestCase
from shelfaware.tests.test_durations import failure

PROVIDER = "shelfaware.info.services.get_media_metadata"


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
    """Genres and episode counts, fetched in the background."""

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
        ):
            tasks.fetch_durations()

        self.assertEqual(ItemInfo.objects.count(), 3)
