"""The day the user tells when marking something as watched."""

from datetime import timedelta
from unittest.mock import patch

from django.core.cache import cache
from django.utils import timezone

from app.models import Anime, Episode, Movie, Status
from shelfaware import activity
from shelfaware.tests.base import LibraryTestCase
from shelfaware.tests.test_episodes import AIRED, API, METADATA, EpisodeTestCase

TYPES = ("movie", "anime")


def today():
    return timezone.localdate()


def days(user):
    """Return (day, amount) for what counts as consumed this month or so."""
    found = activity.done(user, today() - timedelta(days=60), today(), TYPES)
    return sorted((one.day, one.amount) for one in found)


class ToldDateTests(LibraryTestCase):
    def setUp(self):
        super().setUp()
        cache.clear()
        patcher = patch(
            METADATA,
            return_value={
                "max_progress": 3,
                "title": "T",
                "image": "none",
                "details": {},
            },
        )
        patcher.start()
        self.addCleanup(patcher.stop)
        self.last_week = (timezone.now() - timedelta(days=7)).replace(microsecond=0)

    def anime(self, status=Status.IN_PROGRESS):
        return self.add(Anime, "anime", "A", status=status)

    def send(self, method, url, **body):
        return getattr(self.client, method)(
            f"{API}/{url}",
            body,
            content_type="application/json",
        )

    def next_episode(self, entry, **body):
        return self.send("post", f"items/{entry.item_id}/progress/", **body)

    def test_an_anime_episode_counts_on_the_day_told(self):
        anime = self.anime()

        self.next_episode(anime, date=self.last_week.isoformat())
        self.next_episode(anime)

        day = timezone.localtime(self.last_week).date()
        self.assertEqual(days(self.user), [(day, 1), (today(), 1)])

    def test_without_a_date_it_counts_on_no_day_and_undo_takes_it_back(self):
        anime = self.anime()
        self.next_episode(anime)

        done = self.next_episode(anime, date=None).json()

        self.assertEqual(days(self.user), [(today(), 1)])
        self.send("post", f"items/{anime.item_id}/progress/undo/", token=done["undo"])
        self.assertEqual(days(self.user), [(today(), 1)])
        self.assertEqual(Anime.objects.get().progress, 1)

    def test_the_last_episode_takes_the_day_told_as_the_completion(self):
        anime = self.anime()

        self.next_episode(anime, to=3, date=None)

        anime = Anime.objects.get()
        self.assertEqual((anime.status, anime.end_date), ("Completed", None))
        self.assertEqual(days(self.user), [])

    def test_a_movie_marked_from_its_card(self):
        movie = self.add(Movie, "movie", "M", status=Status.PLANNING)

        self.next_episode(movie, date=None)

        movie = Movie.objects.get()
        self.assertEqual((movie.status, movie.end_date), ("Completed", None))

    def test_completing_by_the_status_takes_the_day_told(self):
        movie = self.add(Movie, "movie", "M", status=Status.PLANNING)
        anime = self.anime()

        for entry in (movie, anime):
            self.send(
                "patch",
                f"items/{entry.item_id}/",
                status="Completed",
                date=self.last_week.isoformat(),
            )

        day = timezone.localtime(self.last_week).date()
        # The film, and each of the three episodes.
        self.assertEqual(days(self.user), [(day, 1)] * 4)

    def test_completing_without_a_date(self):
        anime = self.anime()

        self.send("patch", f"items/{anime.item_id}/", status="Completed", date=None)

        self.assertIsNone(Anime.objects.get().end_date)
        self.assertEqual(days(self.user), [])


class WholeSeriesTests(EpisodeTestCase):
    def setUp(self):
        super().setUp()
        self.provider.seasons = {1: [AIRED] * 2}

    def test_completing_a_series_records_every_episode_undated(self):
        show = self.show(Status.IN_PROGRESS)
        self.season(show, 1, Status.IN_PROGRESS, 1)

        self.client.patch(
            f"{API}/items/{show.item_id}/",
            {"status": "Completed"},
            content_type="application/json",
        )

        dated = {
            one.item.episode_number: one.end_date is not None
            for one in Episode.objects.all()
        }
        # The one seen before keeps its date.
        self.assertEqual(dated, {1: True, 2: False})
