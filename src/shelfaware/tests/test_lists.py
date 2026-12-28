"""The screen "Listas" and its goals (spec 0026)."""

from datetime import timedelta
from unittest.mock import patch

from django.test import Client
from django.utils import timezone

from app.models import TV, Episode, Game, Item, Movie, Season, Status
from lists.models import CustomList, CustomListItem
from shelfaware.models import ItemDuration, ItemInfo, ListCounted
from shelfaware.tests.base import LIBRARY_URL, LibraryTestCase

URL = "/api/shelfaware/v1/lists/"
METADATA = "app.providers.services.get_media_metadata"


def today():
    """Return today where the server is."""
    return timezone.localdate()


def day(days):
    """Return a date that many days from today, as the API writes it."""
    return (today() + timedelta(days=days)).isoformat()


class ListTestCase(LibraryTestCase):
    """Lists made through the API."""

    def movie(self, title, *, minutes=100, **fields):
        """Put a film in the library, with its length."""
        movie = self.add(Movie, "movie", title, **fields)
        ItemDuration.objects.create(item=movie.item, minutes=minutes)
        return movie

    def make(self, name="Lista", client=None, **data):
        """Create a list and return its id."""
        response = (client or self.client).post(
            URL,
            {"name": name, **data},
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()["id"]

    def goal(self, *entries, start=-10, end=10, before=False):
        """Create a goal with these titles."""
        return self.make(
            "Meta",
            items=[entry.item_id for entry in entries],
            goal={"start": day(start), "end": day(end), "count_before": before},
        )

    def read(self, list_id, client=None):
        """Return one list."""
        response = (client or self.client).get(f"{URL}{list_id}/")
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def titles(self, list_id):
        """Return the titles of a list in order."""
        return [
            one for group in self.read(list_id)["sections"] for one in group["items"]
        ]

    def change(self, list_id, **data):
        """Change a list."""
        return self.client.patch(
            f"{URL}{list_id}/",
            data,
            content_type="application/json",
        )


@patch(METADATA, return_value={"max_progress": 1})
class PlainListTests(ListTestCase):
    """Creating, changing and deleting."""

    def test_create_read_and_delete(self, _):
        film = self.movie("Um")

        list_id = self.make("Feriado", description="Curtos", items=[film.item_id])

        data = self.read(list_id)
        self.assertEqual(data["description"], "Curtos")
        self.assertEqual((data["total"], data["done"]), (1, 1))
        self.assertIsNone(data["goal"])
        self.assertEqual(self.client.delete(f"{URL}{list_id}/").status_code, 204)
        self.assertFalse(CustomList.objects.exists())
        # The title stays.
        self.assertTrue(Movie.objects.exists())

    def test_someone_else_sees_nothing(self, _):
        list_id = self.make()
        stranger = Client()
        stranger.force_login(self.other)

        self.assertEqual(stranger.get(f"{URL}{list_id}/").status_code, 404)
        self.assertEqual(stranger.delete(f"{URL}{list_id}/").status_code, 404)
        self.assertEqual(stranger.get(URL).json()["results"], [])

    def test_only_the_owner_deletes_and_invites(self, _):
        list_id = self.make(collaborators=["bia"])
        guest = Client()
        guest.force_login(self.other)

        self.assertEqual(guest.delete(f"{URL}{list_id}/").status_code, 409)
        response = guest.patch(
            f"{URL}{list_id}/",
            {"collaborators": []},
            content_type="application/json",
        )
        self.assertEqual(response.json()["detail"], "owner_only")

    def test_unknown_collaborator(self, _):
        response = self.client.post(
            URL,
            {"name": "x", "collaborators": ["ninguem"]},
            content_type="application/json",
        )

        self.assertEqual(response.json()["detail"], "unknown_user")
        self.assertFalse(CustomList.objects.exists())

    def test_favorite_is_of_each_person(self, _):
        list_id = self.make(collaborators=["bia"])
        guest = Client()
        guest.force_login(self.other)

        self.client.put(f"{URL}{list_id}/favorite/")

        self.assertTrue(self.read(list_id)["favorite"])
        self.assertFalse(self.read(list_id, guest)["favorite"])

    def test_add_from_the_catalogue_does_not_enter_the_library(self, metadata):
        metadata.return_value = {"title": "Novo", "image": "x.jpg"}
        list_id = self.make()

        response = self.client.post(
            f"{URL}{list_id}/items/",
            {"title": {"media_type": "movie", "source": "tmdb", "media_id": "99"}},
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        [title] = self.titles(list_id)
        self.assertEqual((title["title"], title["in_library"]), ("Novo", False))
        self.assertFalse(Movie.objects.exists())

    def test_remove_a_title(self, _):
        film = self.movie("Um")
        list_id = self.make(items=[film.item_id])

        self.client.delete(f"{URL}{list_id}/items/{film.item_id}/")

        self.assertEqual(self.titles(list_id), [])


@patch(METADATA, return_value={"max_progress": 1})
class OrderTests(ListTestCase):
    """Sections and the order given by hand."""

    def test_arrange_and_add_to_the_end(self, _):
        one, two, three = (self.movie(name) for name in ("A", "B", "C"))
        list_id = self.make(items=[one.item_id, two.item_id])

        response = self.client.put(
            f"{URL}{list_id}/order/",
            {
                "sections": [
                    {"name": "Fase 1", "items": [two.item_id]},
                    {"name": "Fase 2", "items": [one.item_id]},
                ],
            },
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 204)
        # Added from a screen of Yamtrack: no place yet.
        CustomList.objects.get(id=list_id).items.add(three.item)

        data = self.read(list_id)
        self.assertEqual(
            [
                (group["name"], [t["title"] for t in group["items"]])
                for group in data["sections"]
            ],
            [("Fase 1", ["B"]), ("Fase 2", ["A", "C"])],
        )

    def test_one_part_with_no_name_is_no_section(self, _):
        one, two = self.movie("A"), self.movie("B")
        list_id = self.make(items=[one.item_id, two.item_id])

        self.client.put(
            f"{URL}{list_id}/order/",
            {"sections": [{"name": "", "items": [two.item_id, one.item_id]}]},
            content_type="application/json",
        )

        [group] = self.read(list_id)["sections"]
        self.assertIsNone(group["id"])
        self.assertEqual([t["title"] for t in group["items"]], ["B", "A"])

    def test_copy_only_what_is_left(self, _):
        seen = self.movie("Visto")
        planned = self.movie("Falta", status=Status.PLANNING)
        first = self.make(items=[seen.item_id, planned.item_id])

        second = self.make("Outra", copy_from=first, copy_left=True)

        self.assertEqual([t["title"] for t in self.titles(second)], ["Falta"])


@patch(METADATA, return_value={"max_progress": 1})
class GoalTests(ListTestCase):
    """What counts for a goal."""

    def test_only_what_is_finished_in_the_period(self, _):
        old = self.movie("Antigo", days=100)
        new = self.movie("Novo", days=2)
        planned = self.movie("Depois", status=Status.PLANNING, minutes=90)

        data = self.read(self.goal(old, new, planned))

        self.assertEqual((data["done"], data["done_in_period"]), (1, 1))
        self.assertEqual(data["minutes_left"], 190)
        old_title = data["sections"][0]["items"][0]
        self.assertTrue(old_title["finished_before"])
        self.assertFalse(old_title["done"])

    def test_what_was_seen_before_counts_when_asked(self, _):
        old = self.movie("Antigo", days=100)

        data = self.read(self.goal(old, before=True))

        self.assertEqual((data["done"], data["done_in_period"]), (1, 0))
        self.assertTrue(data["closed"])

    def test_count_by_hand_and_take_back(self, _):
        old = self.movie("Antigo", days=100)
        planned = self.movie("Depois", status=Status.PLANNING)
        list_id = self.goal(old, planned)
        url = f"{URL}{list_id}/items/{old.item_id}/counted/"

        self.assertEqual(self.client.put(url).status_code, 204)
        self.assertEqual(self.read(list_id)["done"], 1)
        self.assertTrue(self.titles(list_id)[0]["counted"])

        self.client.delete(url)
        self.assertEqual(self.read(list_id)["done"], 0)

    def test_nothing_is_counted_outside_the_goal(self, _):
        old = self.movie("Antigo", days=100)
        list_id = self.goal(old, start=-20, end=-10)

        response = self.client.put(f"{URL}{list_id}/items/{old.item_id}/counted/")

        self.assertEqual(response.json()["detail"], "goal_not_running")
        self.assertFalse(ListCounted.objects.exists())

    def test_after_the_end_the_result_stays(self, _):
        late = self.movie("Tarde", days=1)
        list_id = self.goal(late, start=-20, end=-10)

        data = self.read(list_id)

        self.assertTrue(data["closed"])
        self.assertEqual(data["done"], 0)

    def test_progress_is_of_each_person(self, _):
        film = self.movie("Um", days=2)
        list_id = self.make(
            items=[film.item_id],
            collaborators=["bia"],
            goal={"start": day(-10), "end": day(10)},
        )
        guest = Client()
        guest.force_login(self.other)

        self.assertEqual(self.read(list_id)["done"], 1)
        self.assertEqual(self.read(list_id, guest)["done"], 0)

    def test_dates_in_order(self, _):
        response = self.client.post(
            URL,
            {"name": "x", "goal": {"start": day(5), "end": day(1)}},
            content_type="application/json",
        )

        self.assertEqual(response.json()["detail"], "bad_dates")

    def test_a_series_counts_when_completed(self, _):
        show = self.add(TV, "tv", "Série", status=Status.IN_PROGRESS)
        ItemDuration.objects.create(item=show.item, minutes=40)
        ItemInfo.objects.create(item=show.item, episodes=10)
        season = Season.objects.bulk_create(
            [
                Season(
                    item=self.item("season", "T1", season_number=1),
                    user=self.user,
                    related_tv=show,
                    status=Status.IN_PROGRESS.value,
                ),
            ],
        )[0]
        Episode.objects.bulk_create(
            [
                Episode(
                    item=self.item(
                        "episode",
                        f"E{number}",
                        season_number=1,
                        episode_number=number,
                    ),
                    related_season=season,
                    end_date=timezone.now(),
                )
                for number in range(1, 5)
            ],
        )
        list_id = self.goal(show)

        data = self.read(list_id)
        self.assertEqual((data["done"], data["minutes_left"]), (0, 240))

        TV.objects.filter(pk=show.pk).update(status=Status.COMPLETED.value)
        self.assertEqual(self.read(list_id)["done"], 1)

    def test_a_game_takes_off_what_was_played(self, _):
        game = self.add(Game, "game", "Jogo", status=Status.PLANNING)
        Game.objects.filter(pk=game.pk).update(progress=60)
        ItemDuration.objects.create(item=game.item, minutes=300)

        self.assertEqual(self.read(self.goal(game))["minutes_left"], 240)

    def item(self, media_type, title, **numbers):
        """Make an item of a series."""
        self.count += 1
        return Item.objects.create(
            media_id=str(self.count),
            source="manual",
            media_type=media_type,
            title=title,
            image="x.jpg",
            **numbers,
        )


@patch(METADATA, return_value={"max_progress": 1})
class AutomaticListTests(ListTestCase):
    """Lists that fill themselves."""

    def test_the_rules_fill_it(self, _):
        self.movie("Curto", status=Status.PLANNING, minutes=90)
        self.movie("Longo", status=Status.PLANNING, minutes=200)
        self.movie("Visto", minutes=80)
        rules = {"media": "movie", "status": "Planning", "max_minutes": 120}

        preview = self.client.post(
            f"{URL}preview/",
            rules,
            content_type="application/json",
        )
        list_id = self.make(rules=rules)

        self.assertEqual(preview.json()["count"], 1)
        self.assertEqual([t["title"] for t in self.titles(list_id)], ["Curto"])
        library = self.client.get(LIBRARY_URL, {"list": list_id}).json()
        self.assertEqual([t["title"] for t in library["results"]], ["Curto"])

    def test_nothing_is_added_by_hand(self, _):
        film = self.movie("Um")
        list_id = self.make(rules={"media": "movie"})

        response = self.client.post(
            f"{URL}{list_id}/items/",
            {"item_id": film.item_id},
            content_type="application/json",
        )

        self.assertEqual(response.json()["detail"], "automatic")
        self.assertFalse(CustomListItem.objects.exists())
        offered = self.client.get(
            f"/api/shelfaware/v1/items/{film.item_id}/lists/",
        ).json()["results"]
        self.assertEqual(offered, [])

    def test_it_is_not_a_goal(self, _):
        response = self.client.post(
            URL,
            {
                "name": "x",
                "rules": {"media": "movie"},
                "goal": {"start": day(0), "end": day(3)},
            },
            content_type="application/json",
        )

        self.assertEqual(response.json()["detail"], "automatic_goal")


@patch(METADATA, return_value={"max_progress": 1})
class ElsewhereTests(ListTestCase):
    """The calendar and Início."""

    def test_the_end_of_a_goal_is_in_the_calendar(self, _):
        film = self.movie("Um", status=Status.PLANNING)
        list_id = self.goal(film, start=0, end=0)

        days = self.client.get("/api/shelfaware/v1/calendar/").json()["days"]

        ending = [one for one in days if one["goals"]]
        self.assertEqual(ending[0]["date"], day(0))
        self.assertEqual(ending[0]["goals"], [{"id": list_id, "name": "Meta"}])

    def test_goals_can_be_put_on_inicio(self, _):
        available = self.client.get("/api/shelfaware/v1/home/layout/").json()
        self.assertIn("goals", [one["id"] for one in available["available"]])
