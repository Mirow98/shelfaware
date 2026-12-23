from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from django.test import Client
from django.utils import timezone

from app.models import TV, Episode, Game, Movie, Season, Status
from app.providers.services import ProviderAPIError
from lists.models import CustomList
from shelfaware.tests.base import LibraryTestCase

METADATA = "app.models.providers.services.get_media_metadata"


def title_url(entry):
    return f"/api/shelfaware/v1/items/{entry.item_id}/"


def series_metadata(media_type, *_args, **_kwargs):
    """A series of one season with two episodes, both released."""
    season = {
        "image": "x",
        "episodes": [
            {"episode_number": number, "air_date": "2020-01-01", "still_path": None}
            for number in (1, 2)
        ],
    }
    if media_type == "tv_with_seasons":
        return {"season/1": season}
    return {
        "max_progress": 2,
        "title": "Série",
        "image": "x",
        "related": {
            "seasons": [
                {"season_number": 1, "first_air_date": "2020-01-01", "image": "x"},
            ],
        },
    }


class RecordTestCase(LibraryTestCase):
    def change(self, entry, **data):
        return self.client.patch(
            title_url(entry), data, content_type="application/json"
        )


@patch(METADATA, return_value={"max_progress": 1})
class ScoreTests(RecordTestCase):
    def test_set_keep_and_remove(self, _):
        movie = self.add(Movie, "movie", "Filme")

        self.assertEqual(self.change(movie, score=7.3).json()["score"], 7.3)
        movie.refresh_from_db()
        self.assertEqual(movie.score, Decimal("7.3"))

        self.assertIsNone(self.change(movie, score=None).json()["score"])

    def test_out_of_range_is_refused(self, _):
        movie = self.add(Movie, "movie", "Filme")

        self.assertEqual(self.change(movie, score=10.5).status_code, 400)
        self.assertEqual(self.change(movie, score=-1).status_code, 400)

    def test_history_records_who_changed(self, _):
        movie = self.add(Movie, "movie", "Filme")

        self.change(movie, score=8)

        self.assertEqual(movie.history.first().history_user, self.user)


@patch(METADATA, return_value={"max_progress": 1})
class StatusTests(RecordTestCase):
    def test_completing_fills_the_finish_date_and_progress(self, _):
        movie = self.add(Movie, "movie", "Filme", status=Status.PLANNING)

        response = self.change(movie, status="Completed")

        self.assertEqual(response.json()["status"], "Completed")
        self.assertIsNotNone(response.json()["finished_at"])
        movie.refresh_from_db()
        self.assertEqual(movie.progress, 1)

    def test_dates_already_there_are_kept(self, _):
        started = timezone.now() - timedelta(days=30)
        game = self.add(Game, "game", "Jogo", status=Status.PAUSED, start_date=started)

        self.change(game, status="In progress")

        game.refresh_from_db()
        self.assertEqual(game.start_date, started)

    def test_starting_fills_the_start_date(self, _):
        game = self.add(Game, "game", "Jogo", status=Status.PLANNING)

        self.change(game, status="In progress")

        game.refresh_from_db()
        self.assertIsNotNone(game.start_date)
        self.assertIsNone(game.end_date)

    def test_unknown_status_is_refused(self, _):
        movie = self.add(Movie, "movie", "Filme")

        self.assertEqual(self.change(movie, status="Done").status_code, 400)


@patch(METADATA, side_effect=series_metadata)
class SeriesStatusTests(RecordTestCase):
    def test_completing_marks_the_released_episodes(self, _):
        show = self.add(TV, "tv", "Série", status=Status.PLANNING)

        response = self.change(show, status="Completed")

        self.assertEqual(response.json()["status"], "Completed")
        self.assertEqual(response.json()["progress"], 2)
        self.assertEqual(Episode.objects.count(), 2)

    def test_starting_opens_the_first_season(self, _):
        show = self.add(TV, "tv", "Série", status=Status.PLANNING)

        self.change(show, status="In progress")

        season = Season.objects.get()
        self.assertEqual(season.status, Status.IN_PROGRESS.value)
        self.assertEqual(season.related_tv_id, show.id)

    def test_dropping_drops_the_season_in_progress(self, _):
        show = self.add(TV, "tv", "Série", status=Status.PLANNING)
        self.change(show, status="In progress")

        self.change(show, status="Dropped")

        self.assertEqual(Season.objects.get().status, Status.DROPPED.value)

    def test_a_score_does_not_touch_the_episodes(self, _):
        show = self.add(TV, "tv", "Série", status=Status.PLANNING)

        self.change(show, score=9)

        self.assertEqual(Episode.objects.count(), 0)


class ProviderFailureTests(RecordTestCase):
    def test_nothing_is_saved(self):
        with patch(METADATA, return_value={"max_progress": 1}):
            movie = self.add(Movie, "movie", "Filme", status=Status.PLANNING)
        error = ProviderAPIError("tmdb", Exception("down"))

        with patch(METADATA, side_effect=error):
            response = self.change(movie, status="Completed", score=8)

        self.assertEqual(response.status_code, 503)
        movie.refresh_from_db()
        self.assertEqual(movie.status, Status.PLANNING.value)
        self.assertIsNone(movie.score)


@patch(METADATA, return_value={"max_progress": 1})
class ListTests(RecordTestCase):
    def url(self, entry, custom_list=None):
        base = f"{title_url(entry)}lists/"
        return f"{base}{custom_list.id}/" if custom_list else base

    def setUp(self):
        super().setUp()
        self.mine = CustomList.objects.create(name="Minha", owner=self.user)
        self.shared = CustomList.objects.create(name="Juntos", owner=self.other)
        self.shared.collaborators.add(self.user)
        self.theirs = CustomList.objects.create(name="Alheia", owner=self.other)

    def test_add_and_remove(self, _):
        movie = self.add(Movie, "movie", "Filme")

        self.assertEqual(self.client.put(self.url(movie, self.mine)).status_code, 204)
        self.client.put(self.url(movie, self.shared))
        lists = self.client.get(self.url(movie)).json()["results"]
        self.assertEqual(
            [(entry["name"], entry["has_item"]) for entry in lists],
            [("Juntos", True), ("Minha", True)],
        )

        self.client.delete(self.url(movie, self.mine))
        self.assertFalse(self.mine.items.exists())

    def test_someone_elses_list_is_not_found(self, _):
        movie = self.add(Movie, "movie", "Filme")

        response = self.client.put(self.url(movie, self.theirs))

        self.assertEqual(response.status_code, 404)
        self.assertFalse(self.theirs.items.exists())

    def test_someone_elses_title_is_not_found(self, _):
        movie = self.add(Movie, "movie", "Filme")
        stranger = Client()
        stranger.force_login(self.other)

        self.assertEqual(stranger.get(self.url(movie)).status_code, 404)
        self.assertEqual(stranger.put(self.url(movie, self.theirs)).status_code, 404)


@patch(METADATA, side_effect=series_metadata)
class RemoveTitleTests(RecordTestCase):
    def remove(self, entry):
        return self.client.delete(title_url(entry))

    def test_every_viewing_leaves_and_lists_stay(self, _):
        first = self.add(Movie, "movie", "Filme", status=Status.IN_PROGRESS)
        Movie.objects.create(
            item=first.item,
            user=self.user,
            status=Status.COMPLETED.value,
        )
        theirs = Movie.objects.create(
            item=first.item,
            user=self.other,
            status=Status.PLANNING.value,
        )
        mine = CustomList.objects.create(name="Minha", owner=self.user)
        mine.items.add(first.item)

        self.assertEqual(self.remove(first).status_code, 204)

        self.assertEqual(list(Movie.objects.all()), [theirs])
        self.assertTrue(mine.items.filter(id=first.item_id).exists())

    def test_a_series_takes_its_episodes(self, _):
        show = self.add(TV, "tv", "Série", status=Status.IN_PROGRESS)
        self.change(show, status="Completed")
        self.assertTrue(Episode.objects.exists())

        self.assertEqual(self.remove(show).status_code, 204)

        self.assertFalse(TV.objects.exists())
        self.assertFalse(Season.objects.exists())
        self.assertFalse(Episode.objects.exists())

    def test_only_from_the_own_library(self, _):
        movie = self.add(Movie, "movie", "Filme")
        stranger = Client()
        stranger.force_login(self.other)

        self.assertEqual(stranger.delete(title_url(movie)).status_code, 404)
        self.assertEqual(Movie.objects.count(), 1)
