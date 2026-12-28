"""A title is found by any of its names (spec 0029)."""

from unittest.mock import patch

from app.models import Anime, Item, Movie, Sources, Status
from shelfaware.models import AnimeEntry, ItemInfo
from shelfaware.tests.base import LIBRARY_URL, LibraryTestCase

SEARCH = "shelfaware.catalogue.services.search"
SAID = "shelfaware.catalogue.sources.told_by_search"


class NameTests(LibraryTestCase):
    def anime(self, media_id, title, english="", names=()):
        entry = self.add(Anime, "anime", title, status=Status.PLANNING)
        Item.objects.filter(pk=entry.item_id).update(
            source=Sources.MAL.value,
            media_id=media_id,
        )
        AnimeEntry.objects.create(
            media_id=media_id,
            title=title,
            english=english,
            names=list(names),
        )
        return entry

    def film(self, title, english="", names=()):
        entry = self.add(Movie, "movie", title, status=Status.PLANNING)
        ItemInfo.objects.create(
            item_id=entry.item_id,
            english=english,
            names=list(names),
        )
        return entry

    def found(self, text, **params):
        data = self.client.get(LIBRARY_URL, {"q": text, **params}).json()
        return [(one["title"], one.get("english")) for one in data["results"]]

    def test_by_the_english_name_which_comes_with_it(self):
        self.anime(
            "23273",
            "Shigatsu wa Kimi no Uso",
            "Your Lie in April",
            ["Your Lie in April", "Kimiuso"],
        )
        expected = [("Shigatsu wa Kimi no Uso", "Your Lie in April")]

        self.assertEqual(self.found("your lie in april"), expected)
        self.assertEqual(self.found("kimiuso"), expected)

    def test_a_card_takes_the_name_of_the_season_it_is_named_after(self):
        self.anime("1", "Re:Zero", "Re:ZERO -Starting Life-", ["Re:ZERO -Starting Life-"])
        self.anime("2", "Re:Zero 2nd Season", "Re:ZERO Season 2", ["Re:ZERO Season 2"])
        AnimeEntry.objects.update(group="1", trunk=True, kind="tv")

        self.assertEqual(
            [one[1] for one in self.found("season 2")],
            ["Re:ZERO -Starting Life-"],
        )

    def test_a_card_is_found_by_a_first_season_the_library_lacks(self):
        self.anime("2", "Kimi 2nd Season")
        self.anime("3", "Kimi 3rd Season")
        AnimeEntry.objects.create(media_id="1", title="Kimi", english="You")
        AnimeEntry.objects.update(group="1", trunk=True, kind="tv")

        self.assertEqual([one[1] for one in self.found("you")], ["You"])

    def test_words_in_any_order_in_one_name(self):
        self.film("SPY x FAMILY")

        self.assertEqual(self.found("spy f"), [("SPY x FAMILY", None)])
        self.assertEqual(self.found("family spy"), [("SPY x FAMILY", None)])
        self.assertEqual(self.found("spy z"), [])

    def test_words_of_two_names_do_not_add_up(self):
        self.film("Cidade de Deus", names=["City of God"])

        self.assertEqual(self.found("cidade god"), [])

    def test_in_portuguese(self):
        self.film("Spirited Away", "Spirited Away", ["A Viagem de Chihiro"])

        self.assertEqual(self.found("viagem chihiro"), [("Spirited Away", None)])

    def test_what_only_a_synonym_found_comes_last(self):
        self.film("Alien")
        self.film("O Passageiro", names=["Alien, o passageiro"])

        self.assertEqual(
            [title for title, _ in self.found("alien", sort="added")],
            ["Alien", "O Passageiro"],
        )

    def test_without_a_search_no_english_name_is_told(self):
        self.anime("1", "Kimi", "You", ["You"])

        data = self.client.get(LIBRARY_URL).json()

        self.assertNotIn("english", data["results"][0])


class CatalogueTests(LibraryTestCase):
    def test_says_the_english_name_the_year_and_what_is_to_come(self):
        found = {
            "results": [
                {"media_id": 1, "title": "Kimi", "image": None},
                {"media_id": 2, "title": "Mirai", "image": None},
                {"media_id": 3, "title": "Nani", "image": None},
            ],
        }
        said = {
            "1": {"english": "You", "date": "2014-10-10"},
            "2": {"english": "Mirai", "date": "2999"},
            "3": {"upcoming": True},
        }

        with patch(SEARCH, return_value=found), patch(SAID, return_value=said):
            data = self.client.get(
                "/api/shelfaware/v1/search/",
                {"media": "anime", "q": "i"},
            ).json()

        keys = ("english", "year", "unreleased")
        self.assertEqual(
            [tuple(one.get(key) for key in keys) for one in data["results"]],
            [("You", 2014, None), (None, 2999, True), (None, None, True)],
        )
