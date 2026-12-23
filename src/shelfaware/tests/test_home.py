from unittest.mock import patch

from django.test import Client

from app.models import Game, MediaTypes, Movie, Status
from shelfaware.tests.base import LibraryTestCase

LAYOUT_URL = "/api/shelfaware/v1/home/layout/"
CONTINUE_URL = "/api/shelfaware/v1/home/continue/"


@patch(
    "app.models.providers.services.get_media_metadata", return_value={"max_progress": 0}
)
class HomeApiTests(LibraryTestCase):
    """GET /api/shelfaware/v1/home/..."""

    def shelf(self, query=""):
        response = self.client.get(CONTINUE_URL + query)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def titles(self, query=""):
        return [title["title"] for title in self.shelf(query)["results"]]

    def test_requires_login(self, _):
        for url in (LAYOUT_URL, CONTINUE_URL):
            self.assertIn(Client().get(url).status_code, (401, 403), url)

    def test_layout_lists_the_sections_and_the_media_with_titles(self, _):
        self.add(Game, MediaTypes.GAME, "Jogo")
        self.add(Movie, MediaTypes.MOVIE, "Filme", user=self.other)

        layout = self.client.get(LAYOUT_URL).json()

        self.assertEqual(layout, {"sections": ["continue"], "media_types": ["game"]})

    def test_in_progress_then_paused_each_by_last_touched(self, _):
        older = self.add(Game, "game", "Older", status=Status.IN_PROGRESS)
        self.add(Game, "game", "Paused", status=Status.PAUSED)
        self.add(Game, "game", "Newer", status=Status.IN_PROGRESS)
        self.add(Game, "game", "Done")
        self.add(Game, "game", "Planned", status=Status.PLANNING)
        self.add(Game, "game", "Theirs", user=self.other, status=Status.IN_PROGRESS)

        self.assertEqual(self.titles(), ["Newer", "Older", "Paused"])

        older.score = 7
        older.save()
        self.assertEqual(self.titles(), ["Older", "Newer", "Paused"])

    def test_one_media_at_a_time(self, _):
        self.add(Game, "game", "Jogo", status=Status.IN_PROGRESS)
        self.add(Movie, "movie", "Filme", status=Status.PAUSED)

        self.assertEqual(self.titles("?media=game"), ["Jogo"])
        response = self.client.get(CONTINUE_URL + "?media=nope")
        self.assertEqual(response.status_code, 400)

    def test_holds_the_first_forty_and_says_how_many(self, _):
        for n in range(42):
            self.add(Game, "game", f"Jogo {n}", status=Status.PAUSED)

        shelf = self.shelf()

        self.assertEqual((len(shelf["results"]), shelf["total"]), (40, 42))
