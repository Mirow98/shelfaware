from datetime import timedelta
from unittest.mock import patch

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from app.models import Anime, Item, MediaTypes, Sources, Status
from events.models import Event
from lists.models import CustomList, CustomListItem
from shelfaware.home import continuing, releases
from shelfaware.library import library
from shelfaware.models import AnimeEntry, Favorite, ItemInfo, TitleState
from shelfaware.tests.base import LibraryTestCase


def image(media_id):
    return f"https://cdn.myanimelist.net/{media_id}.jpg"


class CardTestCase(LibraryTestCase):
    """An anime of four seasons, a film and a special."""

    def setUp(self):
        super().setUp()
        patcher = patch(
            "app.models.providers.services.get_media_metadata",
            return_value={"max_progress": None},
        )
        patcher.start()
        self.addCleanup(patcher.stop)
        self.known("1", "Torre", "2019")
        self.known("2", "Torre 2", "2020")
        self.known("3", "Torre 3", "2021")
        self.known("4", "Torre 4", "2999-10", airing="not_yet_aired")
        self.known("7", "Torre: O Cerco", "2020-06", kind="movie")
        self.known("8", "Torre: Extra", "2018", kind="special", trunk=False)

    def known(
        self,
        media_id,
        title,
        start,
        *,
        kind="tv",
        trunk=True,
        group="1",
        airing="finished_airing",
    ):
        AnimeEntry.objects.create(
            media_id=media_id,
            title=title,
            kind=kind,
            start_date=start,
            trunk=trunk,
            group=group,
            airing_status=airing,
        )

    def have(self, media_id, status=Status.COMPLETED, *, score=None, user=None):
        known = AnimeEntry.objects.filter(media_id=media_id).first()
        item, _ = Item.objects.get_or_create(
            media_id=media_id,
            source=Sources.MAL.value,
            media_type=MediaTypes.ANIME.value,
            defaults={
                "title": known.title if known else f"Outro {media_id}",
                "image": image(media_id),
            },
        )
        Anime.objects.create(
            item=item,
            user=user or self.user,
            status=status.value,
            score=score,
        )
        return item

    def cards(self, **asked):
        return library(self.user, **asked)["results"]

    def card(self, **asked):
        (card,) = self.cards(**asked)
        return card


class FoldTests(CardTestCase):
    """One card for one anime (spec 0020)."""

    def test_one_card_with_the_name_of_the_first_season(self):
        self.have("2")
        self.have("3")

        result = library(self.user)

        (card,) = result["results"]
        self.assertEqual(result["total"], 1)
        self.assertEqual(result["library_total"], 1)
        self.assertEqual(card["group"]["name"], "Torre")
        self.assertEqual(card["group"]["entries"], 2)
        self.assertEqual(card["group"]["seasons"], 4)

    def test_a_single_entry_keeps_its_card(self):
        self.have("2")

        self.assertNotIn("group", self.card())

    def test_what_is_not_known_yet_has_its_own_card(self):
        self.have("1")
        self.have("99")

        self.assertEqual(len(self.cards()), 2)

    def test_the_cover_is_the_latest_season_out(self):
        self.have("1")
        self.have("2")
        self.have("4", Status.PLANNING)
        self.have("7")

        self.assertEqual(self.card()["group"]["image"], image("2"))

    def test_without_a_season_out_the_cover_is_the_latest_out(self):
        self.have("7")
        self.have("8")

        self.assertEqual(self.card()["group"]["image"], image("7"))

    def test_the_score_is_the_average_of_the_seasons(self):
        self.have("1", score=9)
        self.have("2", score=8)
        self.have("3")
        self.have("7", score=6)

        self.assertEqual(self.card()["group"]["score"], 8.5)

    def test_films_do_not_score_an_anime_with_seasons(self):
        self.have("1")
        self.have("7", score=6)

        self.assertIsNone(self.card()["group"]["score"])

    def test_without_seasons_the_films_score(self):
        self.have("7", score=6)
        self.have("8", score=7)

        self.assertEqual(self.card()["group"]["score"], 6.5)


class CurrentEntryTests(CardTestCase):
    """The entry a card stands for."""

    def assert_current(self, media_id, status):
        card = self.card()
        self.assertEqual((card["media_id"], card["status"]), (media_id, status))
        return card

    def test_what_is_in_progress(self):
        self.have("1")
        self.have("2", Status.IN_PROGRESS)
        self.have("3", Status.PLANNING)

        card = self.assert_current("2", "In progress")
        self.assertEqual(card["group"]["position"], 2)
        self.assertEqual(self.cards(status=["Completed"]), [])

    def test_paused_before_what_was_not_seen(self):
        self.have("1", Status.PAUSED)
        self.have("2", Status.PLANNING)

        self.assert_current("1", "Paused")

    def test_between_seasons(self):
        self.have("1")
        self.have("3", Status.PLANNING)
        self.have("2", Status.PLANNING)

        self.assert_current("2", "Planning")

    def test_a_film_left(self):
        self.have("1")
        self.have("7", Status.PLANNING)

        card = self.assert_current("7", "Planning")
        self.assertIsNone(card["group"]["position"])

    def test_owned_counts_as_not_seen(self):
        self.have("1")
        item = self.have("2", Status.PLANNING)
        TitleState.objects.create(user=self.user, item=item, state="Owned")

        self.assert_current("2", "Owned")

    def test_the_last_season_dropped(self):
        self.have("1")
        self.have("2", Status.DROPPED)

        self.assert_current("2", "Dropped")

    def test_an_older_one_dropped_does_not(self):
        self.have("1", Status.DROPPED)
        self.have("2")

        self.assert_current("2", "Completed")

    def test_a_season_the_library_lacks_changes_nothing(self):
        self.have("1")
        self.have("2")

        self.assert_current("2", "Completed")

    def test_the_next_season_announced_does_not_count(self):
        self.have("1")
        self.have("2")
        self.have("4", Status.PLANNING)

        self.assert_current("2", "Completed")

    def test_with_nothing_out_the_announced_ones_count(self):
        self.known("5", "Torre 5", "", airing="not_yet_aired", group="5")
        self.known("6", "Torre 6", "", airing="not_yet_aired", group="5")
        self.have("5", Status.PLANNING)
        self.have("6", Status.PLANNING)

        self.assert_current("5", "Planning")

    def test_what_was_watched_is_out_whatever_was_stored(self):
        self.have("2")
        self.have("4", Status.IN_PROGRESS)

        self.assert_current("4", "In progress")

    def test_a_date_that_passed_makes_it_out(self):
        AnimeEntry.objects.filter(media_id="4").update(start_date="2022-01-01")
        self.have("2")
        self.have("4", Status.PLANNING)

        self.assert_current("4", "Planning")


class FindingTests(CardTestCase):
    """Filters, sorting and lists work on cards."""

    def test_the_name_of_any_entry(self):
        self.have("1")
        self.have("7")

        self.assertEqual(len(self.cards(q="cerco")), 1)
        self.assertEqual(self.cards(q="nada"), [])

    def test_what_one_of_them_is(self):
        first = self.have("1")
        second = self.have("2")
        ItemInfo.objects.create(item=first, year=2019, genres=["Action"])
        ItemInfo.objects.create(item=second, year=2024, genres=["Drama"])

        self.assertEqual(len(self.cards(year_from=2023)), 1)
        # What is asked of a title must be true of the same entry.
        self.assertEqual(self.cards(year_from=2023, genres=["Action"]), [])

    def test_a_favourite_among_them(self):
        first = self.have("1")
        self.have("2")
        Favorite.objects.create(user=self.user, item=first)

        card = self.card(favorite=True)

        self.assertFalse(card["favorite"])
        self.assertTrue(card["group"]["favorite"])

    def test_a_score_of_the_card(self):
        self.have("1", score=9)
        self.have("2", score=6)

        self.assertEqual(len(self.cards(min_score=7)), 1)
        self.assertEqual(self.cards(min_score=8), [])

    def test_a_list_shows_the_anime_once(self):
        listed = CustomList.objects.create(name="Para rever", owner=self.user)
        for media_id in ("1", "2"):
            CustomListItem.objects.create(custom_list=listed, item=self.have(media_id))

        result = library(self.user, list=listed.id, sort="listed")

        self.assertEqual(result["total"], 1)
        self.assertEqual(result["outside_list"], 0)

    def test_the_order_is_of_the_latest_of_them(self):
        self.have("1")
        self.have("99")
        self.have("2")

        self.assertEqual(
            [card["media_id"] for card in self.cards(sort="added")],
            ["2", "99"],
        )

    def test_another_user_has_their_own(self):
        self.have("1")
        self.have("2", user=self.other)

        self.assertNotIn("group", self.card())

    def test_queries_do_not_grow_with_the_entries(self):
        self.have("1")
        self.have("2")
        with CaptureQueriesContext(connection) as few:
            self.cards()
        self.have("3")
        self.have("7")
        self.known("5", "Outra", "2019", group="5")
        self.known("6", "Outra 2", "2020", group="5")
        self.have("5")
        self.have("6")

        with CaptureQueriesContext(connection) as many:
            self.cards()

        self.assertEqual(len(many), len(few))


class WaitingTests(CardTestCase):
    """A season that waits is found by its status (spec 0029)."""

    def test_an_announced_season_is_among_the_wanted(self):
        self.have("1")
        waiting = self.have("4", Status.PLANNING)

        card = self.card(status=["Planning"])

        self.assertEqual(card["id"], waiting.id)
        self.assertEqual(card["status"], "Planning")
        self.assertEqual(card["group"]["name"], "Torre")
        self.assertEqual(card["group"]["position"], 4)

    def test_without_the_filter_the_card_stays_where_it_was(self):
        self.have("1")
        self.have("4", Status.PLANNING)

        self.assertEqual(self.card()["status"], "Completed")
        self.assertEqual(self.card(status=["Completed"])["status"], "Completed")

    def test_an_anime_in_progress_has_its_wanted_season_too(self):
        self.have("1", Status.IN_PROGRESS)
        self.have("2", Status.PLANNING)

        self.assertEqual(self.card(status=["Planning"])["status"], "Planning")
        self.assertEqual(self.card(status=["In progress"])["status"], "In progress")

    def test_the_first_that_waits_stands_for_the_card(self):
        self.have("1")
        first = self.have("2", Status.PLANNING)
        self.have("4", Status.PLANNING)

        self.assertEqual(self.card(status=["Planning"])["id"], first.id)

    def test_what_is_owned_is_found_as_owned(self):
        self.have("1", Status.IN_PROGRESS)
        item = self.have("2", Status.PLANNING)
        TitleState.objects.create(user=self.user, item=item, state="Owned")

        self.assertEqual(self.card(status=["Owned"])["id"], item.id)
        self.assertEqual(self.cards(status=["Planning"]), [])

    def test_a_card_comes_once_for_two_statuses(self):
        self.have("1")
        self.have("4", Status.PLANNING)

        card = self.card(status=["Completed", "Planning"])

        self.assertEqual(card["status"], "Completed")


class HomeTests(CardTestCase):
    """Início shows an anime once."""

    def test_the_card_on_screen_stays_when_the_season_changes(self):
        first = self.have("1", Status.IN_PROGRESS)
        self.have("2", Status.PLANNING)
        self.assertEqual(continuing(self.user)["results"][0]["media_id"], "1")
        Anime.objects.filter(item=first).update(status=Status.COMPLETED.value)

        (card,) = continuing(self.user, keep=[first.id])["results"]

        self.assertEqual(card["media_id"], "2")
        self.assertEqual(card["group"]["key"], "1")

    def test_two_seasons_with_a_release_come_once(self):
        for media_id, days in (("1", 9), ("2", 2)):
            item = self.have(media_id, Status.IN_PROGRESS)
            Event.objects.create(
                item=item,
                content_number=5,
                datetime=timezone.now() + timedelta(days=days),
            )

        (release,) = releases(self.user)["results"]

        self.assertEqual(release["part"], "Torre 2")
        self.assertEqual(release["title"]["group"]["name"], "Torre")

    def test_the_api_says_it(self):
        self.have("1")
        self.have("2")

        (card,) = self.client.get("/api/shelfaware/v1/library/").json()["results"]

        self.assertEqual(card["group"]["name"], "Torre")

    def test_a_change_answers_about_the_entry_alone(self):
        item = self.have("1")
        self.have("2")

        answer = self.client.patch(
            f"/api/shelfaware/v1/items/{item.id}/",
            {"favorite": True},
            content_type="application/json",
        ).json()

        self.assertEqual(answer["title"], "Torre")
        self.assertNotIn("group", answer)
