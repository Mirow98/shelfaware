"""The calculated score of a season, a series and an anime (spec 0030)."""

from decimal import Decimal

from django.db import connection
from django.test.utils import CaptureQueriesContext

from app.models import TV, Item, MediaTypes, Season, Sources, Status
from shelfaware import averages, library
from shelfaware.home import current_scores
from shelfaware.models import EpisodeNote
from shelfaware.tests.test_anime_episodes import AnimeTestCase
from shelfaware.tests.test_episodes import EpisodeTestCase


def note(user, item, number, score, *, season=None, special=None):
    """Keep a score of an episode."""
    return EpisodeNote.objects.create(
        user=user,
        item=item,
        season=season,
        number=None if special else number,
        special=special,
        score=Decimal(score),
    )


class SeriesAverageTests(EpisodeTestCase):
    """A season without a score takes the average of its episodes."""

    def setUp(self):
        """Watch two episodes of the first season."""
        super().setUp()
        self.series = self.show(Status.IN_PROGRESS)
        self.season(self.series, 1, Status.IN_PROGRESS, 1, 2)

    def rate(self, *scores, season=1):
        """Score the first episodes of a season."""
        for number, score in enumerate(scores, 1):
            note(self.user, self.series.item, number, score, season=season)

    def season_data(self):
        """Return what the episodes tab gets of season 1."""
        return self.client.get(self.season_url(1)).json()

    def season_url(self, number):
        """Return the address of a season."""
        return f"/api/shelfaware/v1/titles/tv/tmdb/{self.series.item.media_id}/seasons/{number}/"

    def card(self, **filters):
        """Return the series as the library lists it, or None."""
        found = library.library(self.user, media=MediaTypes.TV.value, **filters)["results"]
        return found[0] if found else None

    def test_a_season_without_a_score_shows_the_average(self):
        """8, 9 and 10 make 9.0 of three episodes."""
        self.rate("8", "9", "10")

        data = self.season_data()

        self.assertIsNone(data["score"])
        self.assertEqual(data["average"], {"score": 9.0, "count": 3, "of": "episodes"})

    def test_a_given_score_replaces_it_until_removed(self):
        """The user's 7 shows, with the average beside; removing brings it back."""
        self.rate("8", "9", "10")

        given = self.client.patch(
            self.season_url(1), {"score": 7}, content_type="application/json"
        ).json()
        removed = self.client.patch(
            self.season_url(1), {"score": None}, content_type="application/json"
        ).json()

        self.assertEqual((given["score"], given["average"]["score"]), (7.0, 9.0))
        self.assertIsNone(removed["score"])
        self.assertEqual(removed["average"]["score"], 9.0)

    def test_the_score_of_a_season_is_the_one_yamtrack_keeps(self):
        """Yamtrack's own screen reads Season.score."""
        self.client.patch(
            self.season_url(1), {"score": 7.5}, content_type="application/json"
        )

        season = Season.objects.get(user=self.user, item__season_number=1)

        self.assertEqual(season.score, Decimal("7.5"))

    def test_a_season_never_watched_takes_no_score(self):
        """It would take making up a status for it."""
        response = self.client.patch(
            self.season_url(2), {"score": 7}, content_type="application/json"
        )

        self.assertEqual(response.status_code, 404)
        self.assertFalse(Season.objects.filter(item__season_number=2).exists())

    def test_the_series_takes_the_average_of_its_seasons(self):
        """A given 8 and an average of 9 make 8.5; specials stay out."""
        self.rate("9", "9")
        self.rate("8", season=2)
        self.rate("1", season=0)
        Season.objects.filter(user=self.user, item__season_number=1).update(score=8)

        card = self.card()

        self.assertIsNone(card["score"])
        self.assertEqual(card["average"], {"score": 8.0, "count": 2, "of": "seasons"})

    def test_it_counts_in_the_filters_but_stays_unrated(self):
        """Minimum score finds it, and so does "Sem nota"."""
        self.rate("8", "9")

        self.assertIsNotNone(self.card(min_score=8))
        self.assertIsNone(self.card(min_score=9))
        self.assertIsNotNone(self.card(unrated=True))
        self.assertEqual(
            current_scores(self.user, [("tv", self.series.item_id)]),
            {("tv", self.series.item_id): Decimal("8.5")},
        )

    def test_the_score_of_the_series_wins(self):
        """What the user gave the title is its score."""
        self.rate("9")
        TV.objects.filter(user=self.user).update(score=6)

        self.assertEqual(self.card()["score"], 6.0)
        self.assertIsNone(self.card(min_score=7))

    def test_nobody_reads_the_average_of_another(self):
        """Notes are of each user."""
        note(self.other, self.series.item, 1, "10", season=1)

        self.assertNotIn("average", self.card())

    def test_queries_do_not_grow_with_the_titles(self):
        """Two queries for one series or for many."""
        self.rate("9")
        with CaptureQueriesContext(connection) as one:
            averages.under(self.user, MediaTypes.TV.value)
        for media_id in range(900, 920):
            item = Item.objects.create(
                media_id=str(media_id),
                source=Sources.TMDB.value,
                media_type=MediaTypes.TV.value,
                title=f"Série {media_id}",
                image="",
            )
            note(self.user, item, 1, "5", season=1)
        with CaptureQueriesContext(connection) as many:
            found = averages.under(self.user, MediaTypes.TV.value)

        self.assertEqual(len(found), 21)
        self.assertEqual(len(one), len(many))


class AnimeAverageTests(AnimeTestCase):
    """An anime season takes the average of its episodes."""

    def card(self):
        """Return the anime as the library lists it."""
        return library.library(self.user, media=MediaTypes.ANIME.value)["results"][0]

    def test_the_entry_takes_the_average_of_its_episodes(self):
        """Specials stay out."""
        entry = self.anime(progress=2)
        note(self.user, entry.item, 1, "8")
        note(self.user, entry.item, 2, "9")
        note(self.user, entry.item, 0, "1", special=900)

        card = self.card()

        self.assertIsNone(card["score"])
        self.assertEqual(card["average"], {"score": 8.5, "count": 2, "of": "episodes"})
