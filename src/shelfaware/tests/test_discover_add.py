"""Saying a suggestion was already watched: the date and the score."""

from datetime import datetime, timedelta
from unittest.mock import patch

from django.utils import timezone

from app.models import TV, Anime, Episode, Game, Item, Movie
from shelfaware import activity
from shelfaware.tests.base import LIBRARY_URL, LibraryTestCase

METADATA = "app.models.providers.services.get_media_metadata"
SOURCES = {"movie": "tmdb", "tv": "tmdb", "anime": "mal", "game": "igdb"}
WHEN = "2025-03-10T15:00:00Z"

SEASON = {
    "image": "x",
    "episodes": [
        {"episode_number": 1, "air_date": "2020-01-01", "still_path": None},
        {"episode_number": 2, "air_date": "2020-01-08", "still_path": None},
    ],
}


def metadata(media_type, *_args, **_kwargs):
    if media_type == "tv_with_seasons":
        return {"season/1": SEASON}
    if media_type == "season":
        return SEASON
    return {
        "title": "Título",
        "image": "x",
        "max_progress": {"tv": 2, "anime": 12, "movie": 1}.get(media_type),
        "details": {},
        "related": {
            "seasons": [
                {"season_number": 1, "first_air_date": "2020-01-01", "image": "x"},
            ],
        },
    }


@patch(METADATA, side_effect=metadata)
class AddWatchedTests(LibraryTestCase):
    def post(self, media_type, **data):
        body = {
            "media_type": media_type,
            "source": SOURCES[media_type],
            "media_id": "7",
            "status": "Completed",
            **data,
        }
        return self.client.post(LIBRARY_URL, body, content_type="application/json")

    def counted(self, media_type, day=None):
        """Return what a month counts of what was added."""
        day = day or timezone.localdate()
        return activity.done(self.user, day, day, [media_type])

    def total(self, media_type):
        return sum(one.amount for one in activity.everything(self.user, [media_type]))

    def test_a_film_without_a_date(self, _):
        self.post("movie", date=None, score=8)

        movie = Movie.objects.get()
        self.assertEqual((movie.end_date, movie.score, movie.progress), (None, 8, 1))
        self.assertEqual(self.counted("movie"), [])
        self.assertEqual(self.total("movie"), 1)

    def test_a_film_on_a_day_of_the_past(self, _):
        self.post("movie", date=WHEN)

        movie = Movie.objects.get()
        self.assertEqual(movie.end_date, datetime.fromisoformat(WHEN))
        self.assertIsNone(movie.score)
        self.assertEqual(self.counted("movie"), [])
        day = timezone.localtime(movie.end_date).date()
        self.assertEqual(len(self.counted("movie", day)), 1)

    def test_an_anime_counts_on_the_day_told(self, _):
        self.post("anime", date=WHEN)

        day = timezone.localtime(datetime.fromisoformat(WHEN)).date()
        (one,) = self.counted("anime", day)
        self.assertEqual(one.amount, 12)
        self.assertEqual(self.counted("anime"), [])

    def test_an_anime_without_a_date_counts_on_no_day(self, _):
        self.post("anime", date=None)

        self.assertIsNone(Anime.objects.get().end_date)
        self.assertEqual(self.counted("anime"), [])
        self.assertEqual(self.total("anime"), 12)

    def test_a_game(self, _):
        self.post("game", date=None, score=10)

        game = Game.objects.get()
        self.assertEqual(
            (game.status, game.end_date, game.score), ("Completed", None, 10)
        )

    def test_every_episode_of_a_series_takes_the_date(self, _):
        for date, expected in ((None, None), (WHEN, datetime.fromisoformat(WHEN))):
            Item.objects.all().delete()

            self.post("tv", date=date, score=7)

            self.assertEqual(
                [episode.end_date for episode in Episode.objects.all()],
                [expected, expected],
            )
            self.assertEqual(TV.objects.get().score, 7)

    def test_undo_takes_the_series_and_its_episodes(self, _):
        entry = self.post("tv", date=None).json()["entry_id"]

        response = self.client.delete(f"/api/shelfaware/v1/entries/tv/{entry}/")

        self.assertEqual(response.status_code, 204)
        self.assertEqual((TV.objects.count(), Episode.objects.count()), (0, 0))

    def test_without_a_date_field_nothing_changes(self, _):
        self.post("movie")

        self.assertIsNotNone(Movie.objects.get().end_date)

    def test_refuses_a_score_or_date_out_of_range(self, _):
        future = (timezone.now() + timedelta(days=3)).isoformat()

        for data in ({"score": 0}, {"score": 11}, {"date": future}):
            self.assertEqual(self.post("movie", **data).status_code, 400, data)
        self.assertEqual(Movie.objects.count(), 0)
