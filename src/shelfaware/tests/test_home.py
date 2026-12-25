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
from lists.models import CustomList, CustomListItem
from shelfaware.models import ItemDuration
from shelfaware.tests.base import LIBRARY_URL, LibraryTestCase

LAYOUT_URL = "/api/shelfaware/v1/home/layout/"
CONTINUE_URL = "/api/shelfaware/v1/home/continue/"
RELEASES_URL = "/api/shelfaware/v1/home/releases/"
MONTH_URL = "/api/shelfaware/v1/home/month/"


def ids(sections):
    return [section["id"] for section in sections]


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
        for url in (LAYOUT_URL, CONTINUE_URL, RELEASES_URL):
            self.assertIn(Client().get(url).status_code, (401, 403), url)

    def test_layout_lists_the_sections_and_the_media_with_titles(self, _):
        self.add(Game, MediaTypes.GAME, "Jogo")
        self.add(Movie, MediaTypes.MOVIE, "Filme", user=self.other)

        layout = self.client.get(LAYOUT_URL).json()

        self.assertEqual(
            ids(layout["sections"]), ["month", "continue", "releases", "discover"]
        )
        self.assertEqual(
            ids(layout["available"]),
            ["planned", "owned", "wanted", "recent", "favorites"],
        )
        self.assertEqual(layout["media_types"], ["game"])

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

    def test_one_that_now_belongs_follows_those_on_screen(self, _):
        shown = self.add(Game, "game", "Shown", status=Status.IN_PROGRESS)
        self.add(Game, "game", "Started since", status=Status.IN_PROGRESS)
        self.add(Game, "game", "Done")

        self.assertEqual(
            self.titles(f"?keep={shown.item_id}"),
            ["Shown", "Started since"],
        )

    def test_holds_the_first_forty_and_says_how_many(self, _):
        for n in range(42):
            self.add(Game, "game", f"Jogo {n}", status=Status.PAUSED)

        shelf = self.shelf()

        self.assertEqual((len(shelf["results"]), shelf["total"]), (40, 42))

    def test_films_show_the_queue_instead(self, _):
        self.add(Movie, "movie", "Old", status=Status.PLANNING)
        self.add(Movie, "movie", "Watching", status=Status.IN_PROGRESS)
        self.add(Movie, "movie", "New", status=Status.PLANNING)

        self.assertEqual(self.titles("?media=movie"), ["New", "Old"])
        self.assertEqual(self.titles(), ["Watching"])

    def test_keeps_the_titles_on_screen_where_they_were(self, _):
        first = self.add(Game, "game", "First", status=Status.IN_PROGRESS)
        second = self.add(Game, "game", "Second", status=Status.IN_PROGRESS)
        theirs = self.add(Game, "game", "Theirs", user=self.other)
        Game.objects.filter(pk=first.pk).update(status=Status.COMPLETED.value)

        shelf = self.shelf(
            f"?keep={first.item_id}&keep={second.item_id}&keep={theirs.item_id}"
        )

        self.assertEqual(
            [title["title"] for title in shelf["results"]],
            ["First", "Second"],
        )
        self.assertEqual(shelf["results"][0]["next"]["state"], "done")
        self.assertEqual(shelf["total"], 1)


@patch(
    "app.models.providers.services.get_media_metadata", return_value={"max_progress": 0}
)
class NextStepTests(LibraryTestCase):
    """What "Continuar" says comes next, from the calendar alone."""

    def next_step(self, media=""):
        response = self.client.get(CONTINUE_URL + media)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["results"][0]["next"]

    def release(self, item, numbers, days=-30):
        for number in numbers:
            Event.objects.create(
                item=item,
                content_number=number,
                datetime=timezone.now() + timedelta(days=days),
            )

    def series(self, seasons, *, status=Status.IN_PROGRESS):
        """Add a series; `seasons` maps numbers to (status, episodes seen)."""
        show = self.add(TV, "tv", "Show", status=status)
        items = {}
        for number, (season_status, seen) in seasons.items():
            items[number] = self.season_item(show, number)
            [season] = Season.objects.bulk_create(
                [
                    Season(
                        item=items[number],
                        user=self.user,
                        related_tv=show,
                        status=season_status.value,
                    ),
                ],
            )
            Episode.objects.bulk_create(
                [
                    Episode(
                        item=Item.objects.create(
                            media_id=show.item.media_id,
                            source=show.item.source,
                            media_type=MediaTypes.EPISODE.value,
                            season_number=number,
                            episode_number=episode,
                            title="Show",
                        ),
                        related_season=season,
                        end_date=timezone.now() - timedelta(days=100 - episode),
                    )
                    for episode in seen
                ],
            )
        return show, items

    def season_item(self, show, number):
        item, _ = Item.objects.get_or_create(
            media_id=show.item.media_id,
            source=show.item.source,
            media_type=MediaTypes.SEASON.value,
            season_number=number,
            defaults={"title": "Show"},
        )
        return item

    def test_series_names_the_next_released_episode(self, _):
        _, items = self.series({1: (Status.IN_PROGRESS, [1, 2, 3])})
        self.release(items[1], range(1, 5))
        self.release(items[1], [5], days=7)

        self.assertEqual(
            self.next_step(),
            {"state": "next", "season": 1, "number": 4, "ratio": 0.75},
        )

    def test_series_moves_to_the_next_season(self, _):
        show, items = self.series({1: (Status.COMPLETED, [1, 2])})
        self.release(items[1], [1, 2])
        self.release(self.season_item(show, 2), [1, 2])

        step = self.next_step()

        self.assertEqual((step["season"], step["number"]), (2, 1))

    def test_series_up_to_date(self, _):
        _, items = self.series({1: (Status.IN_PROGRESS, [1, 2])})
        self.release(items[1], [1, 2])
        self.release(items[1], [3], days=7)

        self.assertEqual(self.next_step()["state"], "up_to_date")

    def test_series_without_calendar_says_what_was_seen(self, _):
        self.series({1: (Status.IN_PROGRESS, [1, 2, 3])}, status=Status.PAUSED)

        self.assertEqual(
            self.next_step(),
            {"state": "unknown", "season": 1, "number": 3, "ratio": None},
        )

    def test_anime_counts_against_what_was_released(self, _):
        anime = self.add(Anime, "anime", "Anime", status=Status.IN_PROGRESS, progress=3)
        self.release(anime.item, [12], days=7)
        self.release(anime.item, [4])

        self.assertEqual(
            self.next_step(),
            {"state": "next", "season": None, "number": 4, "ratio": 0.75},
        )

        self.release(anime.item, [3], days=-60)
        Anime.objects.filter(pk=anime.pk).update(progress=4)
        self.assertEqual(self.next_step()["state"], "up_to_date")

    def test_a_game_says_what_is_left_to_beat_it(self, _):
        game = self.add(Game, "game", "Jogo", status=Status.IN_PROGRESS, progress=300)
        ItemDuration.objects.create(item=game.item, minutes=1200)

        self.assertEqual(
            self.next_step(),
            {"state": "time_left", "season": None, "number": 900, "ratio": 0.25},
        )

        Game.objects.filter(pk=game.pk).update(progress=1500)
        self.assertEqual(
            self.next_step(),
            {"state": "unknown", "season": None, "number": 1500, "ratio": 1.0},
        )

    def test_games_and_books_without_data_say_what_was_done(self, _):
        for model, media_type, done in ((Game, "game", 840), (Book, "book", 120)):
            self.add(
                model,
                media_type,
                media_type,
                status=Status.IN_PROGRESS,
                progress=done,
            )
            self.assertEqual(
                self.next_step(f"?media={media_type}"),
                {"state": "unknown", "season": None, "number": done, "ratio": None},
            )


@patch(
    "app.models.providers.services.get_media_metadata", return_value={"max_progress": 0}
)
class ReleaseTests(LibraryTestCase):
    """GET /api/shelfaware/v1/home/releases/."""

    def releases(self, query=""):
        response = self.client.get(RELEASES_URL + query)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["results"]

    def event(self, item, days, number=None, at=None):
        """Put a release in the calendar `days` from today, at no set time."""
        day = timezone.localdate() + timedelta(days=days)
        moment = datetime.combine(day, at or time(11, 59, 59, 999999), tzinfo=UTC)
        Event.objects.create(item=item, content_number=number, datetime=moment)

    def test_next_release_of_each_title_soonest_first(self, _):
        anime = self.add(Anime, "anime", "Anime", status=Status.IN_PROGRESS)
        film = self.add(Movie, "movie", "Film", status=Status.PLANNING)
        self.event(anime.item, 9, 7)
        self.event(anime.item, 2, 6, at=time(15, 30))
        self.event(anime.item, -3, 5)
        self.event(film.item, 200)

        found = self.releases()

        self.assertEqual(
            [(r["title"]["title"], r["number"]) for r in found],
            [("Anime", 6), ("Film", None)],
        )
        self.assertTrue(found[0]["time"])
        self.assertIsNone(found[1]["time"])
        self.assertEqual(
            found[1]["date"],
            str(timezone.localdate() + timedelta(days=200)),
        )
        self.assertEqual(
            [r["title"]["title"] for r in self.releases("?media=movie")], ["Film"]
        )

    def test_a_season_is_shown_as_its_series(self, _):
        show = self.add(TV, "tv", "Show", status=Status.IN_PROGRESS)
        season = Item.objects.create(
            media_id=show.item.media_id,
            source=show.item.source,
            media_type=MediaTypes.SEASON.value,
            season_number=2,
            title="Show",
        )
        self.event(season, 4, 2)
        self.event(season, 4, 1)

        [release] = self.releases()

        self.assertEqual(release["title"]["id"], show.item_id)
        self.assertEqual((release["season"], release["number"]), (2, 1))

    def test_leaves_out_what_the_calendar_leaves_out(self, _):
        for title, status in (("Paused", Status.PAUSED), ("Dropped", Status.DROPPED)):
            game = self.add(Game, "game", title, status=status)
            self.event(game.item, 5)
        unknown = self.add(Game, "game", "No date", status=Status.PLANNING)
        Event.objects.create(
            item=unknown.item,
            datetime=datetime(9999, 12, 31, 11, 59, 59, 999999, tzinfo=UTC),
        )
        theirs = self.add(Game, "game", "Theirs", user=self.other)
        self.event(theirs.item, 5)
        far = self.add(Game, "game", "Too far", status=Status.PLANNING)
        self.event(far.item, 400)

        self.assertEqual(self.releases(), [])

    def test_holds_twelve_and_says_how_weeks_start(self, _):
        for n in range(14):
            game = self.add(Game, "game", f"Jogo {n}", status=Status.PLANNING)
            self.event(game.item, n + 1)
        self.user.week_start_day = "sunday"
        self.user.save()

        data = self.client.get(RELEASES_URL).json()

        self.assertEqual(len(data["results"]), 12)
        self.assertEqual(data["week_start"], "sunday")
        self.assertEqual(data["today"], str(timezone.localdate()))


class NoProviderTests(LibraryTestCase):
    """Opening Início asks nothing of anyone."""

    def test_no_request_leaves_the_server(self):
        anime = self.add(Anime, "anime", "Planned", status=Status.PLANNING)
        with patch(
            "app.models.providers.services.get_media_metadata",
            return_value={"max_progress": 0},
        ):
            self.add(Game, "game", "Jogo", status=Status.IN_PROGRESS)
        Event.objects.create(
            item=anime.item,
            content_number=1,
            datetime=timezone.now() + timedelta(days=1),
        )

        with patch(
            "requests.sessions.Session.request",
            side_effect=AssertionError("asked a provider"),
        ):
            for url in (LAYOUT_URL, MONTH_URL, CONTINUE_URL, RELEASES_URL):
                self.assertEqual(self.client.get(url).status_code, 200, url)


class LayoutTests(LibraryTestCase):
    """Saving, restoring and whose layout is whose."""

    def make_list(self, name, owner=None):
        return CustomList.objects.create(name=name, owner=owner or self.user)

    def get(self):
        return self.client.get(LAYOUT_URL).json()

    def put(self, sections):
        return self.client.put(
            LAYOUT_URL,
            {"sections": sections},
            content_type="application/json",
        )

    def test_saves_the_order_and_restores_the_default(self):
        response = self.put(["recent", "continue"])

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(ids(self.get()["sections"]), ["recent", "continue"])
        self.assertEqual(
            ids(self.get()["available"]),
            [
                "month",
                "releases",
                "discover",
                "planned",
                "owned",
                "wanted",
                "favorites",
            ],
        )

        self.client.delete(LAYOUT_URL)
        self.assertEqual(
            ids(self.get()["sections"]), ["month", "continue", "releases", "discover"]
        )

    def test_may_be_empty(self):
        self.put([])
        self.assertEqual(self.get()["sections"], [])

    def test_refuses_what_is_unknown_repeated_or_someone_elses(self):
        theirs = self.make_list("Theirs", owner=self.other)
        for sections in (["nope"], ["recent", "recent"], [f"list:{theirs.id}"]):
            self.assertEqual(self.put(sections).status_code, 400, sections)
        self.assertEqual(
            ids(self.get()["sections"]), ["month", "continue", "releases", "discover"]
        )

    def test_each_user_has_their_own(self):
        self.put(["favorites"])
        other = Client()
        other.force_login(self.other)

        self.assertEqual(
            ids(other.get(LAYOUT_URL).json()["sections"]),
            ["month", "continue", "releases", "discover"],
        )

    def test_lists_owned_or_shared_and_forgets_deleted_ones(self):
        mine = self.make_list("Mine")
        shared = self.make_list("Shared", owner=self.other)
        shared.collaborators.add(self.user)
        self.make_list("Theirs", owner=self.other)

        offered = {
            section["id"]: section["name"]
            for section in self.get()["available"]
            if section["name"]
        }
        self.assertEqual(
            offered,
            {f"list:{mine.id}": "Mine", f"list:{shared.id}": "Shared"},
        )

        self.put([f"list:{mine.id}", "continue", f"list:{shared.id}"])
        mine.delete()
        shared.collaborators.remove(self.user)

        self.assertEqual(ids(self.get()["sections"]), ["continue"])


@patch(
    "app.models.providers.services.get_media_metadata", return_value={"max_progress": 0}
)
class ShelfFilterTests(LibraryTestCase):
    """What the extra shelves ask of the library."""

    def library(self, query):
        response = self.client.get(LIBRARY_URL + query)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def titles(self, query):
        return [title["title"] for title in self.library(query)["results"]]

    def test_only_titles_with_a_finish_date(self, _):
        self.add(Movie, "movie", "Old", days=30)
        self.add(Movie, "movie", "Undated")
        self.add(Movie, "movie", "New", days=1)

        self.assertEqual(self.titles("?sort=finished&finished=true"), ["New", "Old"])

    def test_a_list_shows_what_is_in_the_library_last_added_first(self, _):
        films = CustomList.objects.create(name="Films", owner=self.user)
        first = self.add(Movie, "movie", "First")
        second = self.add(Game, "game", "Second")
        theirs = self.add(Movie, "movie", "Theirs", user=self.other)
        self.add(Movie, "movie", "Not listed")
        for days, entry in ((3, second), (2, first), (1, theirs)):
            member = CustomListItem.objects.create(custom_list=films, item=entry.item)
            CustomListItem.objects.filter(pk=member.pk).update(
                date_added=timezone.now() - timedelta(days=days),
            )

        shelf = self.library(f"?list={films.id}&sort=listed")

        self.assertEqual([t["title"] for t in shelf["results"]], ["First", "Second"])
        self.assertEqual(shelf["outside_list"], 1)
        self.assertEqual(
            self.library(f"?list={films.id}&media=game")["outside_list"], 0
        )

    def test_someone_elses_list_is_not_found(self, _):
        theirs = CustomList.objects.create(name="Theirs", owner=self.other)

        response = self.client.get(f"{LIBRARY_URL}?list={theirs.id}")

        self.assertEqual(response.status_code, 404)
