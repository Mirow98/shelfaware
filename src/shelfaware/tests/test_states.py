"""Owned and wanted: two statuses beside the queue (spec 0014)."""

from unittest.mock import patch

from django.utils import timezone
from simple_history.utils import bulk_update_with_history

from app.models import Game, Movie, Status
from integrations import tasks as import_tasks
from shelfaware import discover, tasks
from shelfaware.models import TitleState
from shelfaware.states import OWNED, STEAM_NOTE, WANTED
from shelfaware.tests.base import LIBRARY_URL, LibraryTestCase

TIDY_URL = "/api/shelfaware/v1/queue/tidy/"
METADATA = "app.providers.services.get_media_metadata"
FILM = {"title": "Film", "image": "http://example.com/a.jpg", "max_progress": 1}


def title_url(entry):
    """Return the address of the title of an entry."""
    return f"/api/shelfaware/v1/items/{entry.item_id}/"


class StateTestCase(LibraryTestCase):
    """A planned film and a game, and what to ask about them."""

    def film(self, title="Film", status=Status.PLANNING, **fields):
        """Put a film in the library."""
        return self.add(Movie, "movie", title, status=status, **fields)

    def game(self, title="Game", status=Status.PLANNING, **fields):
        """Put a game in the library."""
        return self.add(Game, "game", title, status=status, **fields)

    def give(self, entry, status):
        """Change the status of a title as the front does."""
        response = self.client.patch(
            title_url(entry),
            {"status": status},
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        return response.json()

    def titles(self, **params):
        """Return the titles of the library with their status."""
        results = self.client.get(LIBRARY_URL, params).json()["results"]
        return {title["title"]: title["status"] for title in results}


class ChoosingTests(StateTestCase):
    """Giving a title one of the two statuses, and losing it."""

    def test_is_planned_for_yamtrack_and_owned_here(self):
        film = self.film()

        self.assertEqual(self.give(film, OWNED)["status"], OWNED)

        film.refresh_from_db()
        self.assertEqual(film.status, Status.PLANNING.value)
        self.assertEqual(self.titles(), {"Film": OWNED})

    def test_each_status_filters_apart(self):
        self.give(self.film("Owned"), OWNED)
        self.give(self.film("Wanted"), WANTED)
        self.film("Next")

        self.assertEqual(list(self.titles(status=OWNED)), ["Owned"])
        self.assertEqual(list(self.titles(status=WANTED)), ["Wanted"])
        self.assertEqual(list(self.titles(status=Status.PLANNING.value)), ["Next"])

    def test_leaves_it_with_another_status_and_does_not_come_back(self):
        film = self.film()
        self.give(film, WANTED)

        self.give(film, Status.PAUSED.value)
        self.give(film, Status.PLANNING.value)

        self.assertFalse(TitleState.objects.exists())
        self.assertEqual(self.titles(), {"Film": Status.PLANNING.value})

    def test_a_status_given_in_yamtrack_wins(self):
        film = self.film()
        self.give(film, OWNED)

        film.refresh_from_db()
        film.status = Status.DROPPED.value
        film.save()

        self.assertFalse(TitleState.objects.exists())

    def test_a_status_written_in_bulk_wins_and_is_cleared_later(self):
        game = self.game()
        self.give(game, OWNED)
        game.refresh_from_db()
        game.status = Status.IN_PROGRESS.value
        bulk_update_with_history([game], Game, ["status"], default_user=self.user)

        self.assertEqual(self.titles(), {"Game": Status.IN_PROGRESS.value})
        tasks.tidy_title_statuses()

        self.assertFalse(TitleState.objects.exists())

    def test_goes_with_the_title(self):
        film = self.film()
        self.give(film, OWNED)

        self.client.delete(title_url(film))

        self.assertFalse(TitleState.objects.exists())

    def test_is_private(self):
        film = self.film()
        self.give(film, OWNED)
        theirs = Movie.objects.create(
            item=film.item,
            user=self.other,
            status=Status.PLANNING.value,
        )

        self.client.force_login(self.other)

        self.assertEqual(self.titles(), {"Film": theirs.status})

    @patch(METADATA, return_value=FILM)
    def test_can_be_added_so(self, _):
        response = self.client.post(
            LIBRARY_URL,
            {
                "media_type": "movie",
                "source": "tmdb",
                "media_id": "9",
                "status": WANTED,
            },
            content_type="application/json",
        )

        self.assertEqual(response.json()["title"]["status"], WANTED)
        self.assertEqual(Movie.objects.get().status, Status.PLANNING.value)

    @patch(METADATA, return_value=FILM)
    def test_undoing_what_started_it_brings_the_status_back(self, _):
        film = self.film()
        self.give(film, OWNED)
        progress = f"{title_url(film)}progress/"

        done = self.client.post(progress, {}, content_type="application/json").json()
        self.assertEqual(self.titles(), {"Film": Status.COMPLETED.value})
        self.client.post(
            f"{progress}undo/",
            {"token": done["undo"]},
            content_type="application/json",
        )

        self.assertEqual(self.titles(), {"Film": OWNED})

    def test_the_title_page_says_it(self):
        game = self.game()
        self.give(game, OWNED)

        data = self.client.get(
            f"/api/shelfaware/v1/titles/game/manual/{game.item.media_id}/",
        ).json()

        self.assertEqual(data["title"]["status"], OWNED)
        self.assertEqual(data["viewings"][0]["status"], OWNED)


class QueueTests(StateTestCase):
    """The queue has only what is planned and neither owned nor wanted."""

    def setUp(self):
        """Keep one film in the queue, one owned and one wanted."""
        super().setUp()
        self.next = self.film("Next")
        self.give(self.film("Owned"), OWNED)
        self.give(self.film("Wanted"), WANTED)

    def names(self, found):
        """Return the titles of a list of planned ones."""
        return sorted(one.title for one in found)

    def test_descobrir_reads_only_the_queue(self):
        types = ["movie"]

        self.assertEqual(self.names(discover.queue(self.user, types, set())), ["Next"])
        self.assertEqual(
            self.names(discover.queue(self.user, types, set(), held=True)),
            ["Owned", "Wanted"],
        )

    def test_the_draw_can_look_at_what_is_held(self):
        url = "/api/shelfaware/v1/discover/pick/"

        queue = self.client.get(url, {"origin": "queue"}).json()
        held = self.client.get(url, {"origin": "held"}).json()

        self.assertEqual((queue["count"], held["count"]), (1, 2))
        self.assertEqual(queue["pick"]["status"], Status.PLANNING.value)
        self.assertIn(held["pick"]["status"], (OWNED, WANTED))

    def test_the_film_queue_of_inicio(self):
        url = "/api/shelfaware/v1/home/continue/"

        found = self.client.get(url, {"media": "movie"}).json()["results"]

        self.assertEqual([title["title"] for title in found], ["Next"])

    def test_what_entered_the_queue_in_the_calendar(self):
        month = timezone.localdate().strftime("%Y-%m")

        data = self.client.get(
            "/api/shelfaware/v1/calendar/",
            {"month": month},
        ).json()

        added = [item for day in data["days"] for item in day["added"]]
        self.assertEqual(added, [self.next.item_id])

    def test_the_time_to_clear_the_queue(self):
        data = self.client.get("/api/shelfaware/v1/dashboard/library/").json()

        self.assertEqual(data["backlog"]["planned"], 1)
        counts = {one["status"]: one["count"] for one in data["media"][0]["statuses"]}
        self.assertEqual((counts["Planning"], counts[OWNED], counts[WANTED]), (1, 1, 1))


class SortingOutTests(StateTestCase):
    """Moving the games never played out of the queue at once."""

    def setUp(self):
        """Fill the queue the way the Steam import did."""
        super().setUp()
        self.first = self.game("First", notes=STEAM_NOTE)
        self.second = self.game("Second", notes=STEAM_NOTE)
        self.game("Chosen")
        self.game("Played", status=Status.PAUSED, notes=STEAM_NOTE, progress=50)
        self.game("Theirs", user=self.other, notes=STEAM_NOTE)

    def test_moves_the_number_announced_and_gives_them_back(self):
        self.assertEqual(self.client.get(TIDY_URL).json(), {"count": 2})

        moved = self.client.post(TIDY_URL).json()["items"]
        self.assertCountEqual(moved, [self.first.item_id, self.second.item_id])
        self.assertEqual(list(self.titles(status=Status.PLANNING.value)), ["Chosen"])
        self.assertEqual(self.client.get(TIDY_URL).json(), {"count": 0})

        response = self.client.post(
            f"{TIDY_URL}undo/",
            {"items": moved},
            content_type="application/json",
        )

        self.assertEqual(response.json(), {"restored": 2})
        self.assertFalse(TitleState.objects.exists())

    def test_skips_what_changed_since(self):
        moved = self.client.post(TIDY_URL).json()["items"]
        self.give(self.first, Status.IN_PROGRESS.value)
        self.give(self.second, WANTED)

        response = self.client.post(
            f"{TIDY_URL}undo/",
            {"items": moved},
            content_type="application/json",
        )

        self.assertEqual(response.json(), {"restored": 0})
        self.assertEqual(self.titles(status=WANTED), {"Second": WANTED})


class SteamImportTests(StateTestCase):
    """What Steam brings and was never played is owned, not next."""

    def run_import(self, games, mode="new"):
        """Run Yamtrack's Steam task against an answer of Steam and IGDB."""
        answer = {
            "response": {
                "games": [
                    {
                        "appid": appid,
                        "name": name,
                        "playtime_forever": minutes,
                        "playtime_2weeks": 0,
                    }
                    for appid, name, minutes in games
                ],
            },
        }
        with (
            patch(
                "integrations.imports.steam.services.api_request",
                return_value=answer,
            ),
            patch(
                "integrations.imports.steam.external_game",
                side_effect=[appid for appid, _, _ in games],
            ),
            patch(
                "integrations.imports.steam.services.get_media_metadata",
                side_effect=[
                    {"title": name, "image": "http://example.com/a.jpg"}
                    for _, name, _ in games
                ],
            ),
        ):
            import_tasks.import_steam.apply(
                kwargs={"username": "1", "user_id": self.user.id, "mode": mode},
            ).get()

    def test_new_games_never_played_come_in_as_owned(self):
        self.run_import([(1, "Never", 0), (2, "Played", 90)])

        titles = self.titles()
        self.assertEqual(titles["Never"], OWNED)
        self.assertNotEqual(titles["Played"], OWNED)

    def test_what_was_already_there_keeps_its_status(self):
        self.run_import([(1, "Never", 0)])
        game = Game.objects.get()
        self.give(game, Status.PLANNING.value)

        self.run_import([(1, "Never", 0)], mode="overwrite")

        self.assertEqual(self.titles(), {"Never": Status.PLANNING.value})
