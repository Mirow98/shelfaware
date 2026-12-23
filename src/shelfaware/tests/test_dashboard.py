from datetime import datetime, timedelta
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
from shelfaware.models import ItemDuration, ItemInfo
from shelfaware.tests.base import LIBRARY_URL, LibraryTestCase

DASHBOARD_URL = "/api/shelfaware/v1/dashboard/"
SCORES_URL = "/api/shelfaware/v1/dashboard/scores/"
STATUS_URL = "/api/shelfaware/v1/dashboard/library/"
MONTH_URL = "/api/shelfaware/v1/home/month/"

# A past year, so what is recorded there does not depend on today.
YEAR = timezone.localdate().year - 1


def lengths(media_type, *_):
    """Give only the anime an end to reach."""
    return {"max_progress": 24 if media_type == MediaTypes.ANIME.value else None}


def at(month, day, year=YEAR):
    """Return noon of a day in the instance's time zone."""
    return timezone.make_aware(datetime(year, month, day, 12))


class DashboardCase(LibraryTestCase):
    """What the tests of the Dashboard share."""

    def setUp(self):
        """Keep Yamtrack from asking the providers how long things are."""
        super().setUp()
        provider = patch(
            "app.models.providers.services.get_media_metadata",
            side_effect=lengths,
        )
        provider.start()
        self.addCleanup(provider.stop)

    def get(self, url=DASHBOARD_URL, **query):
        response = self.client.get(url, query)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def year(self, **query):
        return self.get(period=YEAR, **query)

    def movie(self, title, when=None, *, minutes=None, genres=None, **fields):
        if when:
            fields["end_date"] = when
        movie = self.add(Movie, "movie", title, **fields)
        if minutes:
            ItemDuration.objects.create(item=movie.item, minutes=minutes)
        if genres:
            ItemInfo.objects.create(item=movie.item, genres=genres)
        return movie

    def series(self, title, dates, *, minutes=50, **fields):
        """Add a series with one episode watched on each date."""
        fields.setdefault("status", Status.IN_PROGRESS)
        show = self.add(TV, "tv", title, **fields)
        kind = {
            "media_id": show.item.media_id,
            "source": show.item.source,
            "season_number": 1,
            "title": title,
        }
        season_item = Item.objects.create(media_type=MediaTypes.SEASON.value, **kind)
        [season] = Season.objects.bulk_create(
            [
                Season(
                    item=season_item,
                    user=self.user,
                    related_tv=show,
                    status=Status.IN_PROGRESS.value,
                ),
            ],
        )
        for number, when in enumerate(dates, 1):
            episode = Item.objects.create(
                media_type=MediaTypes.EPISODE.value,
                episode_number=number,
                **kind,
            )
            ItemDuration.objects.create(item=episode, minutes=minutes)
            Episode.objects.bulk_create(
                [Episode(item=episode, related_season=season, end_date=when)],
            )
        return show

    def watch_today(self, model, media_type, title, progress, **fields):
        """Add a title and raise its progress now, which dates it today."""
        fields.setdefault("status", Status.IN_PROGRESS)
        entry = self.add(model, media_type, title, **fields)
        entry.progress = progress
        entry.save()
        return entry


class PeriodTests(DashboardCase):
    """Hours, counts, comparison and the chart."""

    def test_a_year_is_the_sum_of_its_months(self):
        self.movie("Um", at(1, 5), minutes=100)
        self.movie("Dois", at(3, 9), minutes=80)
        self.movie("Sem duração", at(3, 9))
        self.movie("De outro ano", at(3, 9, YEAR - 1), minutes=500)
        self.series("Série", [at(3, 9), at(12, 31)])

        data = self.year()
        months = [
            sum(
                part["minutes"]
                for day in self.get(MONTH_URL, month=f"{YEAR}-{month:02}")["current"][
                    "days"
                ]
                for part in day["parts"]
            )
            for month in range(1, 13)
        ]

        self.assertEqual(data["minutes"], 280)
        self.assertEqual(sum(months), 280)
        self.assertEqual(
            [sum(part["minutes"] for part in one["parts"]) for one in data["chart"]],
            months,
        )
        self.assertEqual(data["chart"][0]["key"], f"{YEAR}-01")
        self.assertEqual(data["missing"], 1)
        self.assertEqual(data["counts"]["movies"], 3)
        self.assertEqual(data["counts"]["episodes"], 2)
        self.assertEqual(data["counts"]["days"], 3)
        self.assertEqual(data["years"][:2], [YEAR + 1, YEAR])

    def test_everything_counts_what_has_no_date(self):
        self.movie("Datado", at(2, 2), minutes=100)
        self.movie("Sem data", minutes=90)
        self.movie("Na fila", status=Status.PLANNING, minutes=300)
        # Born with progress: an import.
        self.add(Game, "game", "Importado", progress=600)
        self.add(Book, "book", "Livro", status=Status.IN_PROGRESS, progress=40)

        data = self.get(period="all")

        self.assertEqual(data["minutes"], 790)
        # The undated game counts for which media took most time.
        self.assertEqual(
            {one["media_type"]: one["minutes"] for one in data["media_minutes"]},
            {"movie": 190, "game": 600},
        )
        self.assertEqual(data["undated_minutes"], 690)
        self.assertEqual(data["counts"]["movies"], 2)
        self.assertEqual(data["counts"]["games_finished"], 1)
        self.assertEqual(data["counts"]["pages"], 40)
        self.assertEqual(
            [column["key"] for column in data["chart"]],
            [str(YEAR), str(YEAR + 1)],
        )
        self.assertEqual(self.year()["minutes"], 100)

    def test_progress_made_here_is_of_the_day_it_was_made(self):
        game = self.watch_today(Game, "game", "Jogo", 90)
        anime = self.watch_today(Anime, "anime", "Anime", 2)
        ItemDuration.objects.create(item=anime.item, minutes=24)

        data = self.get()

        self.assertEqual(data["period"], str(YEAR + 1))
        self.assertEqual(data["minutes"], 138)
        self.assertEqual(data["counts"]["episodes"], 2)
        self.assertEqual(data["counts"]["games_played"], 1)
        self.assertEqual(data["counts"]["games_finished"], 0)
        self.assertEqual(game.progress, 90)

    def test_compares_with_the_year_before(self):
        self.assertIsNone(self.year()["previous_minutes"])

        self.movie("Antes", at(12, 30, YEAR - 1), minutes=70)

        self.assertEqual(self.year()["previous_minutes"], 70)
        self.assertIsNone(self.get(period="all")["previous_minutes"])

    def test_the_current_year_is_compared_up_to_today(self):
        today = timezone.localdate()
        if (today.month, today.day) in ((12, 31), (2, 29)):
            self.skipTest("there is no day after, or no twin")
        same = today.replace(year=today.year - 1)
        after = same + timedelta(days=1)
        self.movie("Até hoje", at(same.month, same.day, same.year), minutes=60)
        self.movie("Depois", at(after.month, after.day, after.year), minutes=500)

        self.assertEqual(self.get()["previous_minutes"], 60)

    def test_one_media_at_a_time(self):
        self.movie("Filme", at(1, 5), minutes=100)
        self.series("Série", [at(1, 5)], status=Status.COMPLETED)

        data = self.year(media="tv")

        self.assertEqual(data["minutes"], 50)
        self.assertEqual(data["counts"]["movies"], 0)
        self.assertEqual(data["counts"]["series_finished"], 1)

    def test_nothing_for_that_media(self):
        self.movie("Filme", at(1, 5))

        data = self.year(media="book")

        self.assertTrue(data["empty"])
        self.assertEqual(data["ratings"]["scores"], [])
        self.assertEqual(data["best"], [])

    def test_only_years_that_began(self):
        for period in (YEAR + 2, 1800, "ontem"):
            with self.subTest(period=period):
                response = self.client.get(DASHBOARD_URL, {"period": period})
                self.assertEqual(response.status_code, 400)

    def test_nobody_sees_the_numbers_of_another(self):
        self.movie("Da Bia", at(1, 5), minutes=100, user=self.other)

        self.assertEqual(self.year()["minutes"], 0)
        self.assertEqual(Client().get(DASHBOARD_URL).status_code, 403)


class BestAndScoreTests(DashboardCase):
    """Os melhores and Minhas notas."""

    def test_the_highest_seven_and_on_a_tie_the_newest(self):
        for day in range(1, 9):
            self.movie(f"Nove {day}", at(1, day), score=9)
        self.movie("Dez", at(1, 1), score=10)
        self.movie("Sem nota", at(1, 2))
        self.movie("De outro ano", at(1, 2, YEAR - 1), score=10)

        best = self.year()["best"]

        self.assertEqual(
            [one["title"] for one in best],
            ["Dez", "Nove 8", "Nove 7", "Nove 6", "Nove 5", "Nove 4", "Nove 3"],
        )
        self.assertEqual(best[0]["score"], 10)

    def test_everything_takes_any_scored_title(self):
        self.movie("Na fila", status=Status.PLANNING, score=8)

        self.assertEqual(self.year()["best"], [])
        self.assertEqual(
            [one["title"] for one in self.get(period="all")["best"]],
            ["Na fila"],
        )

    def test_how_many_titles_have_each_score(self):
        self.movie("Um", at(1, 1), score=8.5)
        self.movie("Dois", at(1, 2), score=8)
        self.movie("Três", at(1, 3), score=5)
        self.movie("Sem nota", at(1, 4))

        ratings = self.year()["ratings"]

        self.assertEqual((ratings["average"], ratings["count"]), (7.2, 3))
        self.assertEqual(
            {one["score"]: one["count"] for one in ratings["scores"] if one["count"]},
            {5: 1, 8: 2},
        )
        self.assertEqual(ratings["scores"][0]["score"], 1)

        opened = self.get(SCORES_URL, period=YEAR, score=8)

        self.assertEqual(opened["total"], 2)
        self.assertEqual([one["title"] for one in opened["results"]], ["Um", "Dois"])

    def test_zero_appears_only_when_used(self):
        self.movie("Ruim", at(1, 1), score=0)

        self.assertEqual(
            self.year()["ratings"]["scores"][0],
            {"score": 0, "count": 1},
        )

    def test_at_most_thirty_titles_of_a_score(self):
        for number in range(32):
            self.movie(f"Filme {number}", at(1, 1), score=7)

        opened = self.get(SCORES_URL, period=YEAR, score=7)

        self.assertEqual((opened["total"], len(opened["results"])), (32, 30))


class GenreTests(DashboardCase):
    """Gêneros."""

    def test_counts_titles_per_genre_of_each_media(self):
        self.movie("Um", at(1, 1), genres=["Drama", "Crime"])
        # Seen twice, counted once.
        twice = self.movie("Dois", at(1, 2), genres=["Drama"])
        Movie.objects.bulk_create(
            [
                Movie(
                    item=twice.item,
                    user=self.user,
                    status=Status.COMPLETED.value,
                    end_date=at(2, 2),
                ),
            ],
        )
        self.movie("Ainda não buscado", at(1, 3))
        self.movie("Na fila", status=Status.PLANNING, genres=["Terror"])

        data = self.year()

        self.assertEqual(
            data["genres"],
            [
                {
                    "media_type": "movie",
                    "genres": [
                        {"name": "Drama", "count": 2},
                        {"name": "Crime", "count": 1},
                    ],
                },
            ],
        )
        self.assertEqual(data["genres_missing"], 1)
        # What was never watched has no genre to tell, even in everything.
        self.assertEqual(self.get(period="all")["genres"], data["genres"])

    def test_five_of_each_media_or_eight_of_the_chosen_one(self):
        self.movie("Um", at(1, 1), genres=list("ABCDEFGHIJ"))

        self.assertEqual(len(self.year()["genres"][0]["genres"]), 5)
        self.assertEqual(len(self.year(media="movie")["genres"][0]["genres"]), 8)


class HabitTests(DashboardCase):
    """Hábito."""

    def test_days_runs_and_weekdays_of_a_past_year(self):
        for day in (1, 2, 3):
            self.movie(f"Março {day}", at(3, day), minutes=100)
        for day in (30, 31):
            self.movie(f"Dezembro {day}", at(12, day))

        habit = self.year()["habit"]

        self.assertEqual(habit["year"], YEAR)
        self.assertEqual(habit["end"], f"{YEAR}-12-31")
        self.assertEqual(habit["days"][0], {"date": f"{YEAR}-03-01", "minutes": 100})
        # Unknown duration: the day still counts.
        self.assertEqual(habit["days"][-1], {"date": f"{YEAR}-12-31", "minutes": 0})
        self.assertEqual(
            habit["longest"],
            {"length": 3, "start": f"{YEAR}-03-01", "end": f"{YEAR}-03-03"},
        )
        self.assertEqual(habit["current"]["length"], 2)
        self.assertEqual(habit["elapsed"], at(12, 31).timetuple().tm_yday)
        weekday = at(3, 1).weekday()
        self.assertGreater(habit["weekdays"][weekday], 0)
        self.assertEqual(len(habit["weekdays"]), 7)

    def test_a_broken_run_is_not_current(self):
        for day in (1, 2, 3):
            self.movie(f"Março {day}", at(3, day))

        habit = self.year()["habit"]

        self.assertEqual(habit["current"], {"length": 0, "start": None, "end": None})
        self.assertEqual(habit["last_length"], 3)

    def test_a_run_from_the_year_before_is_counted_whole(self):
        self.movie("Véspera", at(12, 31, YEAR - 1))
        self.movie("Ano novo", at(1, 1))

        habit = self.year()["habit"]

        self.assertEqual(habit["longest"]["length"], 2)
        self.assertEqual(len(habit["days"]), 1)

    def test_yesterday_keeps_the_run_going(self):
        yesterday = timezone.localdate() - timedelta(days=1)
        self.movie(
            "Ontem",
            at(yesterday.month, yesterday.day, yesterday.year),
        )

        # Everything shows the current year.
        habit = self.get(period="all")["habit"]

        self.assertEqual(habit["year"], timezone.localdate().year)
        if yesterday.year == habit["year"]:
            self.assertEqual(habit["current"]["length"], 1)


class LibraryStatusTests(DashboardCase):
    """Situação da biblioteca and the time to clear the plans."""

    def test_counts_what_biblioteca_lists(self):
        done = self.movie("Visto")
        # Repeated: the newest entry says where the title is.
        Movie.objects.bulk_create(
            [Movie(item=done.item, user=self.user, status=Status.PLANNING.value)],
        )
        self.movie("Outro")
        self.add(Game, "game", "Jogo", status=Status.DROPPED)
        self.movie("Da Bia", user=self.other)

        data = self.get(STATUS_URL)

        counts = {
            column["media_type"]: {
                one["status"]: one["count"]
                for one in column["statuses"]
                if one["count"]
            }
            for column in data["media"]
        }
        self.assertEqual(
            counts,
            {"movie": {"Completed": 1, "Planning": 1}, "game": {"Dropped": 1}},
        )
        listed = self.get(LIBRARY_URL, status="Planning")
        self.assertEqual(listed["total"], 1)

    def test_time_to_clear_what_is_planned(self):
        planned = {"status": Status.PLANNING}
        self.movie("Filme", minutes=100, **planned)
        self.movie("Sem duração", **planned)
        series = self.add(TV, "tv", "Série", **planned)
        ItemDuration.objects.create(item=series.item, minutes=40)
        ItemInfo.objects.create(item=series.item, episodes=10)
        anime = self.add(Anime, "anime", "Sem número de episódios", **planned)
        ItemDuration.objects.create(item=anime.item, minutes=24)
        game = self.add(Game, "game", "Jogo", **planned)
        ItemDuration.objects.create(item=game.item, minutes=1200)
        self.add(Book, "book", "Livro", **planned)

        backlog = self.get(STATUS_URL)["backlog"]

        self.assertEqual(backlog, {"planned": 5, "known": 3, "minutes": 1700})
        self.assertEqual(
            self.get(STATUS_URL, media="movie")["backlog"],
            {"planned": 2, "known": 1, "minutes": 100},
        )
