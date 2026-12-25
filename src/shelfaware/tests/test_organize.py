from unittest.mock import patch

from django.test import Client

from app.models import Game, Movie
from shelfaware.models import Favorite, PlayedPlatform, Tag
from shelfaware.tests.base import LIBRARY_URL, LibraryTestCase

TAGS_URL = "/api/shelfaware/v1/tags/"


def title_url(entry):
    return f"/api/shelfaware/v1/items/{entry.item_id}/"


@patch(
    "app.models.providers.services.get_media_metadata", return_value={"max_progress": 0}
)
class FavoriteAndTagTests(LibraryTestCase):
    """PATCH /api/shelfaware/v1/items/{id}/ and GET tags/."""

    def change(self, entry, **data):
        return self.client.patch(
            title_url(entry), data, content_type="application/json"
        )

    def tag_names(self):
        return self.client.get(TAGS_URL).json()["results"]

    def test_favorite_on_and_off(self, _):
        movie = self.add(Movie, "movie", "Filme")

        self.assertTrue(self.change(movie, favorite=True).json()["favorite"])
        self.assertTrue(self.client.get(LIBRARY_URL).json()["results"][0]["favorite"])

        self.assertFalse(self.change(movie, favorite=False).json()["favorite"])
        self.assertEqual(Favorite.objects.count(), 0)

    def test_tags_are_reused_whatever_case_and_accents(self, _):
        movie = self.add(Movie, "movie", "Filme")
        game = self.add(Game, "game", "Jogo")

        self.change(movie, tags=["Sessão curta", "Rever"])
        response = self.change(game, tags=["sessao  CURTA", "rever", "REVER"])

        self.assertEqual(response.json()["tags"], ["Rever", "Sessão curta"])
        self.assertEqual(self.tag_names(), ["Rever", "Sessão curta"])

    def test_a_tag_nobody_uses_is_gone(self, _):
        movie = self.add(Movie, "movie", "Filme")
        self.change(movie, tags=["rever"])

        self.change(movie, tags=[])

        self.assertEqual(self.tag_names(), [])
        self.assertEqual(Tag.objects.count(), 0)

    def test_fields_not_sent_are_kept(self, _):
        movie = self.add(Movie, "movie", "Filme")
        self.change(movie, favorite=True)

        body = self.change(movie, tags=["rever"]).json()

        self.assertTrue(body["favorite"])

    def test_another_users_title_cannot_be_changed(self, _):
        theirs = self.add(Movie, "movie", "Deles", user=self.other)

        self.assertEqual(self.change(theirs, favorite=True).status_code, 404)
        self.assertEqual(Favorite.objects.count(), 0)

    def test_platforms_a_game_was_played_on(self, _):
        game = self.add(Game, "game", "Jogo")

        body = self.change(game, played_on=["PC", "Nintendo Switch", "PC"]).json()
        self.assertEqual(body["played_on"], ["Nintendo Switch", "PC"])
        self.assertEqual(
            self.change(game, played_on=["PC"]).json()["played_on"], ["PC"]
        )

        self.client.delete(title_url(game))
        self.assertEqual(PlayedPlatform.objects.count(), 0)

    def test_marks_and_tags_are_private(self, _):
        mine = self.add(Movie, "movie", "Filme")
        Movie.objects.create(item=mine.item, user=self.other, status=mine.status)
        self.change(mine, favorite=True, tags=["meu"], played_on=["PC"])

        self.client.force_login(self.other)

        entry = self.client.get(LIBRARY_URL).json()["results"][0]
        self.assertFalse(entry["favorite"])
        self.assertEqual(entry["tags"], [])
        self.assertEqual(entry["played_on"], [])
        self.assertEqual(self.tag_names(), [])

    def test_too_long_a_tag_is_rejected(self, _):
        movie = self.add(Movie, "movie", "Filme")

        self.assertEqual(self.change(movie, tags=["x" * 41]).status_code, 400)

    def test_requires_login(self, _):
        movie = self.add(Movie, "movie", "Filme")

        self.assertIn(Client().get(TAGS_URL).status_code, (401, 403))
        self.assertIn(Client().patch(title_url(movie)).status_code, (401, 403))
