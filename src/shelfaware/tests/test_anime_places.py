"""The corrections of a user and the selector of the title page (spec 0020)."""

from app.models import Anime, Item, MediaTypes, Sources, Status
from shelfaware.library import library
from shelfaware.models import AnimeEntry, AnimePlace
from shelfaware.tests.test_anime_cards import CardTestCase


def data_url(media_id):
    return f"/api/shelfaware/v1/titles/anime/mal/{media_id}/"


class PlaceTestCase(CardTestCase):
    """Another anime, of two seasons, beside the one of the cards."""

    def setUp(self):
        super().setUp()
        self.known("20", "Lagoa", "2015", group="20")
        self.known("21", "Lagoa 2", "2016", group="20")

    def url(self, item, *extra):
        return "/".join(
            [f"/api/shelfaware/v1/items/{item.id}/group", *extra, ""],
        )

    def move(self, item, other):
        return self.client.put(
            self.url(item),
            {"with": other.id if other else None},
            content_type="application/json",
        )

    def restore(self, item):
        return self.client.delete(self.url(item))

    def undo(self, item, response):
        return self.client.post(
            self.url(item, "undo"),
            {"token": response.json()["undo"]},
            content_type="application/json",
        )

    def page(self, media_id):
        return self.client.get(data_url(media_id)).json()

    def selector(self, media_id):
        group = self.page(media_id)["group"]
        return group and [entry["media_id"] for entry in group["entries"]]


class SeparateTests(PlaceTestCase):
    """One entry out of a group."""

    def test_it_gets_its_own_card_and_the_others_stay(self):
        one = self.have("1")
        self.have("2")
        self.have("3")

        self.assertEqual(self.move(one, None).status_code, 200)

        self.assertEqual(len(self.cards()), 2)
        # In the order of release.
        self.assertEqual(self.selector("2"), ["8", "2", "7", "3", "4"])
        self.assertIsNone(self.page("1")["group"])
        self.assertTrue(self.page("1")["moved"])
        self.assertFalse(self.page("2")["moved"])

    def test_the_card_offers_to_take_it_back(self):
        one = self.have("1")
        self.have("2")
        self.move(one, None)

        moved = {card["media_id"]: card.get("moved", False) for card in self.cards()}

        self.assertEqual(moved, {"1": True, "2": False})

    def test_undo(self):
        one = self.have("1")
        self.have("2")
        response = self.move(one, None)

        self.assertEqual(self.undo(one, response).status_code, 204)

        self.assertEqual(len(self.cards()), 1)
        self.assertFalse(AnimePlace.objects.exists())

    def test_the_only_entry_has_nothing_to_leave(self):
        lone = self.have("99")

        response = self.move(lone, None)

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json(), {"detail": "alone"})

    def test_it_stays_after_the_relations_are_asked_again(self):
        one = self.have("1")
        self.have("2")
        self.move(one, None)

        AnimeEntry.objects.filter(group="1").update(relations=[])

        self.assertEqual(len(self.cards()), 2)

    def test_what_was_put_with_it_stays_with_the_others(self):
        one = self.have("1")
        two = self.have("2")
        lake = self.have("20")
        self.move(lake, one)

        self.move(one, None)

        cards = sorted(card.get("group", {}).get("entries", 1) for card in self.cards())
        self.assertEqual(cards, [1, 2])
        self.assertIsNone(self.page("1")["group"])
        self.assertIn("20", self.selector("2"))
        self.assertIn("21", self.selector(str(two.media_id)))

    def test_from_an_unknown_one_the_others_still_stay_together(self):
        lone = self.have("99")
        one = self.have("1")
        lake = self.have("20")
        self.move(one, lone)
        self.move(lake, lone)

        self.move(lone, None)

        self.assertIsNone(self.page("99")["group"])
        self.assertIn("20", self.selector("1"))


class JoinTests(PlaceTestCase):
    """One group into another."""

    def test_every_entry_of_the_first_goes(self):
        one = self.have("1")
        lake = self.have("20")

        self.assertEqual(self.move(lake, one).status_code, 200)

        card = self.card()
        self.assertEqual(card["group"]["entries"], 2)
        # The one the library does not have came too.
        self.assertIn("21", self.selector("1"))
        self.assertEqual(self.page("20")["group"]["key"], "1")

    def test_an_entry_nothing_is_known_about(self):
        one = self.have("1")
        lone = self.have("99")

        self.move(lone, one)

        self.assertEqual(self.card()["group"]["entries"], 2)
        self.assertIn("99", self.selector("1"))

    def test_undo_keeps_what_was_moved_before(self):
        one = self.have("1")
        lone = self.have("99")
        lake = self.have("20")
        self.move(lone, lake)
        response = self.move(lake, one)
        self.assertEqual(len(self.cards()), 1)

        self.undo(lake, response)

        self.assertEqual(len(self.cards()), 2)
        self.assertIn("99", self.selector("20"))

    def test_into_one_that_was_moved_goes_where_it_is(self):
        one = self.have("1")
        lone = self.have("99")
        lake = self.have("20")
        self.move(lone, one)

        self.move(lake, lone)

        self.assertEqual(self.card()["group"]["entries"], 3)

    def test_with_itself(self):
        one = self.have("1")
        two = self.have("2")

        response = self.move(two, one)

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json(), {"detail": "same_group"})

    def test_going_back(self):
        one = self.have("1")
        lone = self.have("99")
        self.move(lone, one)

        self.assertEqual(self.restore(lone).status_code, 200)

        self.assertEqual(len(self.cards()), 2)
        self.assertEqual(self.restore(lone).status_code, 409)


class OwnershipTests(PlaceTestCase):
    """A correction is of one user, and of their titles."""

    def test_it_changes_nothing_for_another_user(self):
        one = self.have("1")
        self.have("2")
        self.have("1", user=self.other)
        self.have("2", user=self.other)

        self.move(one, None)

        (card,) = library(self.other)["results"]
        self.assertEqual(card["group"]["entries"], 2)

    def test_both_titles_must_be_in_the_library(self):
        one = self.have("1")
        theirs = self.have("20", user=self.other)

        self.assertEqual(self.move(one, theirs).status_code, 404)
        self.assertEqual(self.move(theirs, one).status_code, 404)
        self.assertEqual(self.restore(theirs).status_code, 404)

    def test_only_anime_of_myanimelist(self):
        one = self.have("1")
        item = Item.objects.create(
            media_id="5",
            source=Sources.MANUAL.value,
            media_type=MediaTypes.ANIME.value,
            title="Meu",
            image="https://cdn.myanimelist.net/5.jpg",
        )
        Anime.objects.create(item=item, user=self.user, status=Status.PLANNING.value)

        self.assertEqual(self.move(item, one).status_code, 404)
        self.assertEqual(self.move(one, item).status_code, 404)

    def test_the_undo_of_another_user_is_refused(self):
        one = self.have("1")
        self.have("2")
        response = self.move(one, None)
        theirs = self.have("1", user=self.other)
        self.client.force_login(self.other)

        self.assertEqual(self.undo(theirs, response).status_code, 409)


class SelectorTests(PlaceTestCase):
    """What the title page shows of the anime."""

    def test_parts_marks_and_what_the_library_lacks(self):
        self.have("1", score=9)
        self.have("2", Status.IN_PROGRESS, score=8)

        group = self.page("2")["group"]

        self.assertEqual(group["name"], "Torre")
        self.assertEqual(group["score"], 8.5)
        entries = {entry["media_id"]: entry for entry in group["entries"]}
        self.assertEqual(list(entries), ["8", "1", "2", "7", "3", "4"])
        self.assertEqual(
            {one: entry["part"] for one, entry in entries.items()},
            {
                "1": "seasons",
                "2": "seasons",
                "3": "seasons",
                "4": "seasons",
                "7": "films",
                "8": "extras",
            },
        )
        self.assertEqual(entries["2"]["status"], Status.IN_PROGRESS.value)
        self.assertEqual(entries["2"]["score"], 8)
        self.assertIsNone(entries["3"]["item_id"])
        self.assertIsNone(entries["3"]["status"])
        self.assertTrue(entries["3"]["out"])
        self.assertFalse(entries["4"]["out"])

    def test_outside_the_library(self):
        page = self.page("3")

        self.assertIsNone(page["title"])
        self.assertEqual(page["group"]["name"], "Torre")
        self.assertIsNone(page["group"]["score"])

    def test_an_anime_of_one_entry_has_none(self):
        self.have("99")

        self.assertIsNone(self.page("99")["group"])
