from unittest.mock import patch

from django.conf import settings
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext

from app.models import Anime, Game, MediaTypes, Movie, Status
from shelfaware.models import ItemLook
from shelfaware.tests.base import IMAGE, LIBRARY_URL, LibraryTestCase

URL = LIBRARY_URL


@patch(
    "app.models.providers.services.get_media_metadata", return_value={"max_progress": 0}
)
class LibraryApiTests(LibraryTestCase):
    """GET /api/shelfaware/v1/library/."""

    def titles(self, query=""):
        response = self.client.get(URL + query)
        self.assertEqual(response.status_code, 200, response.content)
        return [entry["title"] for entry in response.json()["results"]]

    def test_requires_login(self, _):
        self.assertIn(Client().get(URL).status_code, (401, 403))

    def test_each_user_sees_only_their_titles(self, _):
        self.add(Movie, "movie", "Mine")
        self.add(Movie, "movie", "Theirs", user=self.other)
        self.assertEqual(self.titles(), ["Mine"])

    def test_order_in_progress_then_finished_then_added(self, _):
        self.add(Movie, "movie", "Old finish", days=30)
        self.add(Movie, "movie", "No date first", status=Status.PLANNING)
        self.add(Movie, "movie", "New finish", days=1)
        self.add(Movie, "movie", "No date last", status=Status.PLANNING)
        self.add(Movie, "movie", "Watching", status=Status.IN_PROGRESS)
        self.assertEqual(
            self.titles("?media=movie"),
            ["Watching", "New finish", "Old finish", "No date last", "No date first"],
        )

    def test_media_types_take_turns(self, _):
        for n in range(4):
            self.add(Game, "game", f"Game {n}")
        self.add(Movie, "movie", "Film")
        self.add(Anime, "anime", "Show")
        types = [title.split()[0] for title in self.titles("?limit=4")]
        self.assertEqual(sorted(types[:3]), ["Film", "Game", "Show"])
        self.assertEqual(types[3], "Game")

    def test_repeated_entries_appear_once(self, _):
        first = self.add(Movie, "movie", "Rewatched", days=10)
        Movie.objects.create(
            item=first.item, user=self.user, status=Status.COMPLETED.value
        )
        self.assertEqual(self.titles(), ["Rewatched"])

    def test_disabled_media_is_left_out(self, _):
        self.add(Game, "game", "Hidden")
        self.user.game_enabled = False
        self.user.save()
        self.assertEqual(self.titles(), [])
        self.assertEqual(self.titles("?media=game"), [])

    def test_fields_and_missing_image(self, _):
        movie = self.add(Movie, "movie", "The Matrix", image=settings.IMG_NONE)
        movie.score = 8.5
        movie.save()
        entry = self.client.get(URL).json()["results"][0]
        self.assertIsNone(entry["image"])
        self.assertIsNone(entry["colors"])
        self.assertEqual(entry["score"], 8.5)
        self.assertEqual(
            entry["yamtrack_url"],
            f"/details/tmdb/movie/{movie.item.media_id}/the-matrix",
        )

    def test_colors_come_from_the_current_cover_only(self, _):
        movie = self.add(Movie, MediaTypes.MOVIE, "Filme")
        look = ItemLook.objects.create(
            item=movie.item,
            image=IMAGE,
            background="#101020",
            accent="#ffcc00",
            text="#eeeff1",
        )

        entry = self.client.get(URL).json()["results"][0]
        self.assertEqual(
            entry["colors"],
            {"background": "#101020", "accent": "#ffcc00", "text": "#eeeff1"},
        )

        look.image = "https://image.tmdb.org/t/p/w500/old.jpg"
        look.save()
        self.assertIsNone(self.client.get(URL).json()["results"][0]["colors"])

    def test_lists_only_media_types_with_titles(self, _):
        self.add(Movie, MediaTypes.MOVIE, "Filme")
        self.add(Game, MediaTypes.GAME, "Jogo")

        response = self.client.get(URL + "?media=game")

        self.assertEqual(response.json()["media_types"], ["movie", "game"])

    def test_invalid_query_is_rejected(self, _):
        for query in (
            "?media=season",
            "?media=nope",
            "?limit=0",
            "?limit=61",
            "?limit=x",
        ):
            self.assertEqual(self.client.get(URL + query).status_code, 400, query)

    def test_number_of_queries_does_not_grow_with_titles(self, _):
        def queries():
            with CaptureQueriesContext(connection) as context:
                self.client.get(URL)
            return len(context)

        self.add(Movie, "movie", "One", days=1)
        self.add(Game, "game", "One game")
        few = queries()
        for n in range(8):
            self.add(Movie, "movie", f"Film {n}", days=n)
            self.add(Game, "game", f"Game {n}")
        self.assertEqual(queries(), few)
