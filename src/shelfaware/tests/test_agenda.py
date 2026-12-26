from datetime import UTC, datetime, time, timedelta
from unittest.mock import patch

from django.test import Client
from django.utils import timezone

from app.models import (
    TV,
    Anime,
    Book,
    Episode,
    Game,
    Item,
    MediaTypes,
    Movie,
    Season,
    Status,
)
from events.models import Event
from shelfaware.models import ItemDuration
from shelfaware.tests.base import LibraryTestCase

CALENDAR_URL = "/api/shelfaware/v1/calendar/"
REFRESH_URL = "/api/shelfaware/v1/calendar/refresh/"


def lengths(media_type, *_):
    """Give only the anime an end to reach."""
    return {"max_progress": 12 if media_type == MediaTypes.ANIME.value else None}


def at(day, hour=12):
    """Return a moment of a day of March 2026 in the instance's time zone."""
    return timezone.make_aware(datetime(2026, 3, day, hour))


@patch("app.models.providers.services.get_media_metadata", side_effect=lengths)
class CalendarApiTests(LibraryTestCase):
    """GET /api/shelfaware/v1/calendar/."""

    def calendar(self, query="?month=2026-03"):
        response = self.client.get(CALENDAR_URL + query)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def days(self, key, query="?month=2026-03"):
        """Return {day of the month: what it has under `key`}."""
        return {
            int(day["date"][-2:]): day[key]
            for day in self.calendar(query)["days"]
            if day[key]
        }

    def event(self, item, day, number=None, at_time=None):
        """Put a release on a day of March, at no set time."""
        moment = datetime.combine(
            datetime(2026, 3, day).date(),
            at_time or time(11, 59, 59, 999999),
            tzinfo=UTC,
        )
        return Event.objects.create(item=item, content_number=number, datetime=moment)

    def series(self, *, status=Status.IN_PROGRESS):
        show = self.add(TV, "tv", f"Série {self.count}", status=status)
        season_item = self.child(show, MediaTypes.SEASON)
        [season] = Season.objects.bulk_create(
            [
                Season(
                    item=season_item,
                    user=self.user,
                    related_tv=show,
                    status=status.value,
                ),
            ],
        )
        return show, season

    def child(self, show, media_type, number=None):
        return Item.objects.create(
            media_id=show.item.media_id,
            source=show.item.source,
            media_type=media_type.value,
            season_number=1,
            episode_number=number,
            title=show.item.title,
        )

    def watched(self, show, season, number, when):
        item = self.child(show, MediaTypes.EPISODE, number)
        Episode.objects.bulk_create(
            [Episode(item=item, related_season=season, end_date=when)],
        )
        return item

    def test_requires_login(self, _):
        self.assertEqual(Client().get(CALENDAR_URL).status_code, 403)

    def test_current_month_and_the_feed_of_the_user(self, _):
        data = self.calendar("")

        self.assertEqual(data["month"], data["today"][:8] + "01")
        self.assertEqual(data["week_start"], self.user.week_start_day)
        self.assertTrue(
            data["feed_url"].endswith(f"/calendar/download/{self.user.token}"),
        )
        self.assertEqual(data["days"], [])

    def test_refuses_a_month_out_of_reason(self, _):
        for month in ("1800-01", "2900-01", "março"):
            response = self.client.get(f"{CALENDAR_URL}?month={month}")
            self.assertEqual(response.status_code, 400, month)

    def test_a_film_has_its_time_and_score(self, _):
        film = self.add(Movie, "movie", "Film", end_date=at(5), score=8)
        ItemDuration.objects.create(item=film.item, minutes=112)

        data = self.calendar()

        self.assertEqual(
            data["titles"],
            [
                {
                    "id": film.item_id,
                    "media_type": "movie",
                    "source": "tmdb",
                    "media_id": film.item.media_id,
                    "title": "Film",
                    "image": film.item.image,
                    "colors": None,
                    "yamtrack_url": f"/details/tmdb/movie/{film.item.media_id}/film",
                },
            ],
        )
        self.assertEqual(
            data["days"][0]["done"],
            [
                {
                    "title": film.item_id,
                    "amount": 1,
                    "minutes": 112,
                    "episodes": [],
                    "first": None,
                    "last": None,
                    "numbers": [],
                    "finished": True,
                    "score": 8.0,
                },
            ],
        )

    def test_episodes_are_named_and_a_finished_series_scored_once(self, _):
        show, season = self.series(status=Status.COMPLETED)
        TV.objects.filter(pk=show.pk).update(score=9)
        for number, day in ((1, 2), (2, 9), (3, 9)):
            item = self.watched(show, season, number, at(day))
            ItemDuration.objects.create(item=item, minutes=48)

        found = self.days("done")

        self.assertEqual(found[2][0]["episodes"], [{"season": 1, "number": 1}])
        self.assertEqual(
            (found[2][0]["finished"], found[2][0]["score"]),
            (False, None),
        )
        self.assertEqual(
            found[9][0],
            {
                "title": show.item_id,
                "amount": 2,
                "minutes": 96,
                "episodes": [{"season": 1, "number": 2}, {"season": 1, "number": 3}],
                "first": None,
                "last": None,
                "numbers": [],
                "finished": True,
                "score": 9.0,
            },
        )

    def test_progress_says_the_numbers_it_went_through(self, _):
        anime = self.add(Anime, "anime", "Anime", status=Status.IN_PROGRESS)
        game = self.add(Game, "game", "Jogo", status=Status.IN_PROGRESS)
        for entry, progress in ((anime, 6), (anime, 8), (game, 90)):
            entry.progress = progress
            entry.save()

        data = self.calendar("")
        found = {one["title"]: one for one in data["days"][0]["done"]}

        self.assertEqual(
            (found[anime.item_id]["first"], found[anime.item_id]["last"]),
            (1, 8),
        )
        self.assertIsNone(found[anime.item_id]["minutes"])
        self.assertEqual(found[game.item_id]["minutes"], 90)

    def test_releases_of_a_series_and_whether_each_was_seen(self, _):
        show, season = self.series()
        self.watched(show, season, 1, at(20))
        for number, day in ((1, 3), (2, 10)):
            self.event(season.item, day, number)

        found = self.days("releases")

        self.assertEqual(
            found[3],
            [
                {
                    "title": show.item_id,
                    "season": 1,
                    "number": 1,
                    "time": None,
                    "seen": True,
                    "can_mark": False,
                    "status": None,
                },
            ],
        )
        self.assertFalse(found[10][0]["seen"])
        self.assertEqual(
            (found[10][0]["can_mark"], found[10][0]["status"]),
            (True, "In progress"),
        )

    def test_of_an_anime_only_the_next_episode_can_be_marked(self, _):
        anime = self.add(Anime, "anime", "Anime", status=Status.IN_PROGRESS)
        Anime.objects.filter(pk=anime.pk).update(progress=4)
        for number, day in ((5, 1), (6, 8)):
            self.event(anime.item, day, number)
        coming = self.add(Anime, "anime", "Coming", status=Status.IN_PROGRESS)
        Event.objects.create(
            item=coming.item,
            content_number=1,
            datetime=timezone.now() + timedelta(days=3),
        )

        found = self.days("releases")
        later = self.calendar("")["days"]

        self.assertEqual(
            [found[1][0]["can_mark"], found[8][0]["can_mark"]], [True, False]
        )
        self.assertFalse(
            any(one["can_mark"] for day in later for one in day["releases"]),
        )

    def test_seen_for_what_is_followed_by_a_number_and_for_one_offs(self, _):
        anime = self.add(Anime, "anime", "Anime", status=Status.IN_PROGRESS)
        Anime.objects.filter(pk=anime.pk).update(progress=4)
        done = self.add(Movie, "movie", "Seen", status=Status.COMPLETED)
        planned = self.add(Movie, "movie", "Planned", status=Status.PLANNING)
        played = self.add(Game, "game", "Played", status=Status.PLANNING)
        Game.objects.filter(pk=played.pk).update(progress=30)
        waiting = self.add(Game, "game", "Waiting", status=Status.PLANNING)
        book = self.add(Book, "book", "Livro", status=Status.PLANNING)
        self.event(anime.item, 1, 4, time(15, 30))
        self.event(anime.item, 8, 5)
        for entry in (done, planned, played, waiting, book):
            self.event(entry.item, 12)

        found = self.days("releases")

        self.assertTrue(found[1][0]["seen"])
        self.assertEqual(found[1][0]["time"][:10], "2026-03-01")
        self.assertFalse(found[8][0]["seen"])
        self.assertEqual(
            {one["title"]: one["seen"] for one in found[12]},
            {
                done.item_id: True,
                planned.item_id: False,
                played.item_id: True,
                waiting.item_id: False,
                book.item_id: False,
            },
        )

    def test_leaves_out_what_the_calendar_leaves_out(self, _):
        paused = self.add(Game, "game", "Paused", status=Status.PAUSED)
        theirs = self.add(Game, "game", "Theirs", user=self.other)
        again = self.add(Movie, "movie", "Twice", end_date=at(1, 9))
        Movie.objects.bulk_create(
            [Movie(item=again.item, user=self.user, status=Status.COMPLETED.value)],
        )
        for entry in (paused, theirs, again):
            self.event(entry.item, 6)

        found = self.days("releases")

        self.assertEqual(
            [one["title"] for one in found[6]],
            [again.item_id],
            "once, however many entries the title has",
        )

    def test_titles_that_entered_the_list_to_see(self, _):
        planned = self.add(Movie, "movie", "Later", status=Status.PLANNING)
        self.add(Movie, "movie", "Theirs", status=Status.PLANNING, user=self.other)
        self.add(Game, "game", "Started", status=Status.IN_PROGRESS)
        removed = self.add(Game, "game", "Removed", status=Status.PLANNING)
        removed.delete()

        data = self.calendar("")

        self.assertEqual(
            [(day["date"], day["added"]) for day in data["days"]],
            [(data["today"], [planned.item_id])],
        )

    def test_one_media_at_a_time(self, _):
        film = self.add(Movie, "movie", "Film", end_date=at(5))
        game = self.add(Game, "game", "Jogo", status=Status.PLANNING)
        self.event(game.item, 5)

        data = self.calendar("?month=2026-03&media=game")

        self.assertEqual([one["id"] for one in data["titles"]], [game.item_id])
        self.assertNotIn(film.item_id, [one["id"] for one in data["titles"]])

    def test_asks_nothing_of_providers(self, _):
        self.add(Anime, "anime", "Anime", status=Status.PLANNING)

        with patch("requests.sessions.Session.request") as request:
            self.calendar()

        request.assert_not_called()


class CalendarRefreshTests(LibraryTestCase):
    """POST /api/shelfaware/v1/calendar/refresh/."""

    def test_queues_yamtracks_own_refresh(self):
        with patch("shelfaware.api.views.event_tasks.reload_calendar.delay") as delay:
            response = self.client.post(REFRESH_URL)

        self.assertEqual(response.status_code, 202)
        delay.assert_called_once_with(self.user)

    def test_requires_login(self):
        with patch("shelfaware.api.views.event_tasks.reload_calendar.delay") as delay:
            response = Client().post(REFRESH_URL)

        self.assertEqual(response.status_code, 403)
        delay.assert_not_called()

    def test_releases_of_today_count_as_the_day_of_the_instance(self):
        game = self.add(Game, "game", "Jogo", status=Status.PLANNING)
        Event.objects.create(
            item=game.item,
            datetime=timezone.localtime().replace(hour=12) + timedelta(seconds=1),
        )

        data = self.client.get(CALENDAR_URL).json()

        self.assertEqual(data["days"][0]["date"], data["today"])
