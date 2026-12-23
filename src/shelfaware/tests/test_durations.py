from datetime import timedelta
from io import StringIO
from unittest.mock import patch

import requests
from django.conf import settings
from django.core.management import call_command
from django.utils import timezone

from app.models import (
    TV,
    Anime,
    Episode,
    Game,
    Item,
    MediaTypes,
    Movie,
    Season,
    Sources,
    Status,
)
from app.providers import services
from shelfaware import durations
from shelfaware.models import ItemDuration
from shelfaware.tests.base import LibraryTestCase

PROVIDER = "shelfaware.durations.services.get_media_metadata"


def answer(media_type, media_id, source, season_numbers=None):  # noqa: ARG001
    """Answer as the providers do, each in its own shape."""
    if media_type == MediaTypes.SEASON.value:
        return {
            "episodes": [
                {"episode_number": 1, "runtime": 57},
                {"episode_number": 2, "runtime": None},
            ],
        }
    if media_type == MediaTypes.GAME.value:
        return {"time_to_beat": {"hastily": 36000, "normally": 72000}}
    runtime = "24 min" if media_type == MediaTypes.ANIME.value else "1h 58m"
    return {"details": {"runtime": runtime}}


def failure(status_code):
    """Build the error Yamtrack raises for an HTTP status."""
    response = type("Response", (), {"status_code": status_code, "text": "no"})()
    error = requests.exceptions.HTTPError(response=response)
    return services.ProviderAPIError(Sources.TMDB.value, error)


class DurationCase(LibraryTestCase):
    """Titles as they come from providers."""

    def title(self, model, media_type, source=None, **fields):
        """Add a title, from the provider its type usually comes from."""
        entry = self.add(model, media_type, f"Título {self.count}", **fields)
        source = source or {
            MediaTypes.GAME.value: Sources.IGDB.value,
            MediaTypes.ANIME.value: Sources.MAL.value,
        }.get(media_type, Sources.TMDB.value)
        Item.objects.filter(pk=entry.item_id).update(source=source)
        return Item.objects.get(pk=entry.item_id)

    def episodes(self, season_number, numbers):
        """Record episodes of one season as watched; return their items."""
        kind = {"media_id": "900", "source": Sources.TMDB.value, "title": "Série"}
        show, _ = Item.objects.get_or_create(
            media_type=MediaTypes.TV.value,
            **kind,
        )
        season, _ = Item.objects.get_or_create(
            media_type=MediaTypes.SEASON.value,
            season_number=season_number,
            **kind,
        )
        tv = TV.objects.filter(item=show).first()
        if not tv:
            tv = TV(item=show, user=self.user, status=Status.IN_PROGRESS.value)
            TV.objects.bulk_create([tv])
            tv = TV.objects.get(item=show)
        Season.objects.bulk_create(
            [
                Season(
                    item=season,
                    user=self.user,
                    related_tv=tv,
                    status=Status.IN_PROGRESS.value,
                ),
            ],
        )
        record = Season.objects.get(item=season)
        items = [
            Item.objects.create(
                media_type=MediaTypes.EPISODE.value,
                season_number=season_number,
                episode_number=number,
                **kind,
            )
            for number in numbers
        ]
        Episode.objects.bulk_create(
            [
                Episode(item=item, related_season=record, end_date=timezone.now())
                for item in items
            ],
        )
        return items

    def pending(self):
        return set(durations.pending_items().values_list("id", flat=True))

    def minutes(self, item):
        return ItemDuration.objects.get(item=item).minutes


@patch(
    "app.models.providers.services.get_media_metadata",
    return_value={"max_progress": 0},
)
class PendingTests(DurationCase):
    """Which titles are worth asking about."""

    def test_only_what_is_counted_in_time(self, _):
        movie = self.title(Movie, "movie", days=1)
        undated = self.title(Movie, "movie")
        anime = self.title(Anime, "anime", status=Status.PAUSED, progress=2)
        playing = self.title(Game, "game", status=Status.IN_PROGRESS)
        paused = self.title(Game, "game", status=Status.PAUSED)
        self.title(Movie, "movie", status=Status.DROPPED)
        self.title(Game, "game")
        episode = self.episodes(1, [1])[0]
        self.episodes(0, [1])

        self.assertEqual(
            self.pending(),
            {movie.id, undated.id, anime.id, playing.id, paused.id, episode.id},
        )

    def test_what_is_planned_too(self, _):
        planned = [
            self.title(model, media_type, status=Status.PLANNING)
            for model, media_type in (
                (Movie, "movie"),
                (TV, "tv"),
                (Anime, "anime"),
                (Game, "game"),
            )
        ]

        self.assertEqual(self.pending(), {item.id for item in planned})

    def test_a_series_without_a_runtime_takes_that_of_its_episodes(self, _):
        series = self.title(TV, "tv", status=Status.PLANNING)

        def silent(media_type, *_):
            if media_type == MediaTypes.SEASON.value:
                return {
                    "episodes": [{"runtime": 40}, {"runtime": None}, {"runtime": 44}]
                }
            return {"details": {"runtime": None}}

        with patch(PROVIDER, side_effect=silent):
            durations.fetch_pending()

        self.assertEqual(self.minutes(series), 42)

    def test_nothing_typed_by_hand(self, _):
        self.title(Movie, "movie", source=Sources.MANUAL.value, days=1)

        self.assertEqual(self.pending(), set())

    def test_a_blank_is_asked_again_after_a_month(self, _):
        known = self.title(Movie, "movie", days=1)
        recent = self.title(Movie, "movie", days=1)
        old = self.title(Movie, "movie", days=1)
        ItemDuration.objects.create(item=known, minutes=90)
        ItemDuration.objects.create(item=recent)
        ItemDuration.objects.create(item=old)
        month_ago = timezone.now() - timedelta(days=31)
        ItemDuration.objects.filter(item__in=[known, old]).update(checked_at=month_ago)

        self.assertEqual(self.pending(), {old.id})


@patch(
    "app.models.providers.services.get_media_metadata",
    return_value={"max_progress": 0},
)
class FetchTests(DurationCase):
    """Asking the providers."""

    def test_reads_each_provider_its_own_way(self, _):
        movie = self.title(Movie, "movie", days=1)
        anime = self.title(Anime, "anime", status=Status.PAUSED, progress=2)
        game = self.title(Game, "game", status=Status.PAUSED)
        first, second, third = self.episodes(1, [1, 2, 3])

        with patch(PROVIDER, side_effect=answer) as provider:
            result = durations.fetch_pending()

        self.assertEqual(result, (4, 2, set()))
        self.assertEqual(
            [self.minutes(item) for item in (movie, anime, game, first)],
            [118, 24, 1200, 57],
        )
        # Without a runtime, or no longer in the season: blank, not asked again soon.
        self.assertIsNone(self.minutes(second))
        self.assertIsNone(self.minutes(third))
        self.assertEqual(provider.call_count, 4, "one request for the whole season")
        self.assertEqual(self.pending(), set())

    def test_a_title_gone_from_the_provider_is_left_blank(self, _):
        movie = self.title(Movie, "movie", days=1)

        with patch(PROVIDER, side_effect=failure(404)):
            result = durations.fetch_pending()

        self.assertEqual(result, (0, 1, set()))
        self.assertIsNone(self.minutes(movie))

    def test_an_odd_answer_does_not_hold_the_rest(self, _):
        self.title(Movie, "movie", days=1)
        game = self.title(Game, "game", status=Status.PAUSED)

        def odd(media_type, *args):
            if media_type == MediaTypes.MOVIE.value:
                raise KeyError
            return answer(media_type, *args)

        with patch(PROVIDER, side_effect=odd):
            result = durations.fetch_pending()

        self.assertEqual(result, (1, 1, set()))
        self.assertEqual(self.minutes(game), 1200)

    def test_a_provider_that_fails_is_left_for_later_and_the_others_go_on(self, _):
        for error in (failure(500), failure(401), requests.ConnectionError()):
            ItemDuration.objects.all().delete()
            Item.objects.all().delete()
            movies = [self.title(Movie, "movie", days=1) for _ in range(3)]
            game = self.title(Game, "game", status=Status.PAUSED)

            def broken(media_type, *args, error=error):
                if media_type == MediaTypes.MOVIE.value:
                    raise error
                return answer(media_type, *args)

            with patch(PROVIDER, side_effect=broken) as provider:
                result = durations.fetch_pending()

            self.assertEqual(result, (1, 0, {Sources.TMDB.value}))
            self.assertEqual(provider.call_count, 2)
            self.assertEqual(self.minutes(game), 1200)
            self.assertEqual(self.pending(), {movie.id for movie in movies})

    def test_stops_when_its_time_is_up(self, _):
        self.title(Movie, "movie", days=1)

        with patch(PROVIDER) as provider:
            result = durations.fetch_pending(seconds=0)

        self.assertEqual(result, (0, 0, set()))
        provider.assert_not_called()

    def test_the_command_fills_everything_and_says_who_did_not_answer(self, _):
        for _n in range(3):
            self.title(Movie, "movie", days=1)
        self.title(Game, "game", status=Status.PAUSED)
        out, err = StringIO(), StringIO()

        def broken(media_type, *args):
            if media_type == MediaTypes.GAME.value:
                raise requests.ConnectionError
            return answer(media_type, *args)

        with patch(PROVIDER, side_effect=broken):
            call_command("fetch_durations", stdout=out, stderr=err)

        self.assertIn("4 durations to fetch", out.getvalue())
        self.assertIn("3 found, 0 unknown", out.getvalue())
        self.assertIn("igdb", err.getvalue())

    def test_is_scheduled(self, _):
        scheduled = {job["task"] for job in settings.CELERY_BEAT_SCHEDULE.values()}

        self.assertIn("Fetch durations", scheduled)
