from datetime import datetime
from unittest.mock import patch

from django.test import Client
from django.utils import timezone

from app.models import Anime, Book, Game, MediaTypes, Movie, Status
from shelfaware.models import ItemDuration
from shelfaware.tests.base import LibraryTestCase

MONTH_URL = "/api/shelfaware/v1/home/month/"


def lengths(media_type, *_):
    """Give only the anime an end to reach."""
    return {"max_progress": 12 if media_type == MediaTypes.ANIME.value else None}


def at(month, day):
    """Return noon of a day of 2026 in the instance's time zone."""
    return timezone.make_aware(datetime(2026, month, day, 12))


@patch("app.models.providers.services.get_media_metadata", side_effect=lengths)
class MonthApiTests(LibraryTestCase):
    """GET /api/shelfaware/v1/home/month/."""

    def month(self, query="?month=2026-03"):
        response = self.client.get(MONTH_URL + query)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def movie(self, title, when, *, minutes=None, **fields):
        movie = self.add(Movie, "movie", title, end_date=when, **fields)
        if minutes:
            ItemDuration.objects.create(item=movie.item, minutes=minutes)
        return movie

    def test_adds_up_each_day_of_the_month_and_of_the_one_before(self, _):
        self.movie("Um", at(3, 5), minutes=100, score=7)
        self.movie("Dois", at(3, 5), minutes=80, score=10)
        self.movie("Sem duração", at(3, 9))
        self.movie("Antes", at(2, 1), minutes=90, score=4)
        self.movie("Mais antigo", at(1, 31), minutes=90)

        data = self.month()

        self.assertEqual(data["month"], "2026-03-01")
        self.assertEqual(
            data["current"],
            {
                "score": 8.5,
                "missing": 1,
                "days": [
                    {
                        "day": 5,
                        "parts": [{"media_type": "movie", "amount": 2, "minutes": 180}],
                    },
                    {
                        "day": 9,
                        "parts": [{"media_type": "movie", "amount": 1, "minutes": 0}],
                    },
                ],
            },
        )
        self.assertEqual(data["previous"]["score"], 4)
        self.assertEqual([day["day"] for day in data["previous"]["days"]], [1])

    def test_time_of_episodes_and_games_and_what_only_counts(self, _):
        anime = self.add(Anime, "anime", "Anime", status=Status.IN_PROGRESS)
        ItemDuration.objects.create(item=anime.item, minutes=24)
        game = self.add(Game, "game", "Jogo", status=Status.IN_PROGRESS, score=9)
        book = self.add(Book, "book", "Livro", status=Status.IN_PROGRESS)
        for entry, progress in ((anime, 3), (game, 90), (book, 40)):
            entry.progress = progress
            entry.save()

        data = self.month("")

        self.assertEqual(data["month"], data["today"][:8] + "01")
        (day,) = data["current"]["days"]
        self.assertEqual(
            day["parts"],
            [
                {"media_type": "anime", "amount": 3, "minutes": 72},
                {"media_type": "game", "amount": 90, "minutes": 90},
                {"media_type": "book", "amount": 40, "minutes": 0},
            ],
        )
        self.assertEqual(data["current"]["missing"], 0)
        self.assertEqual(data["current"]["score"], 9)

    def test_one_media_at_a_time(self, _):
        self.movie("Filme", at(3, 5), score=2)
        game = self.add(Game, "game", "Jogo", status=Status.IN_PROGRESS, score=8)
        game.progress = 30
        game.save()

        current = self.month("?media=game")["current"]

        self.assertEqual(
            [part["media_type"] for day in current["days"] for part in day["parts"]],
            ["game"],
        )
        self.assertEqual(current["score"], 8)

    def test_a_disabled_media_leaves(self, _):
        self.movie("Filme", at(3, 5))
        self.user.movie_enabled = False
        self.user.save()

        self.assertEqual(self.month()["current"]["days"], [])

    def test_nothing_recorded(self, _):
        self.assertEqual(
            self.month()["current"],
            {"score": None, "missing": 0, "days": []},
        )

    def test_nobody_sees_the_numbers_of_another(self, _):
        self.movie("Delas", at(3, 5), user=self.other, score=9)

        self.assertEqual(self.month()["current"]["days"], [])
        self.assertIn(Client().get(MONTH_URL).status_code, (401, 403))

    def test_only_months_that_began(self, _):
        next_year = timezone.localdate().year + 1
        for month in (f"{next_year}-01", "1899-12", "2026-13", "março"):
            response = self.client.get(f"{MONTH_URL}?month={month}")
            self.assertEqual(response.status_code, 400, month)
