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
        ItemInfo.objects.create(item=movie, genres=["Drama"])
        # An anime still airing has no number of episodes yet.
        ItemInfo.objects.create(item=anime, genres=["Action"])
        ItemInfo.objects.create(item=game)
        self.assertEqual(self.pending(), set())

        month_ago = timezone.now() - timedelta(days=31)
        ItemInfo.objects.update(checked_at=month_ago)

        self.assertEqual(self.pending(), {anime.id, game.id})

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
