"""The page of an episode, and what the user says of it (spec 0030)."""

from unittest.mock import patch

from app.models import TV, Anime, Status
from app.providers.services import ProviderAPIError
from shelfaware.models import EpisodeNote
from shelfaware.tests.test_anime_episodes import AnimeTestCase
from shelfaware.tests.test_episodes import API, METADATA, UNAIRED, EpisodeTestCase


def series_url(code):
    return f"{API}/titles/tv/tmdb/8/episodes/{code}/"


def anime_url(code):
    return f"{API}/titles/anime/mal/50/episodes/{code}/"


class SeriesPageTests(EpisodeTestCase):
    def rate(self, code, **body):
        return self.client.patch(
            series_url(code),
            body,
            content_type="application/json",
        )

    def read(self, code):
        response = self.client.get(series_url(code))
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def test_the_episode_and_those_around_it(self):
        data = self.read("s1e3")

        self.assertEqual(data["episode"]["title"], "E3")
        self.assertEqual(
            [(one["code"], one["seen"]) for one in data["siblings"]],
            [("s1e1", False), ("s1e2", False), ("s1e3", False)],
        )
        self.assertEqual((data["previous"], data["next"]), ("s1e2", "s2e1"))
        self.assertEqual((data["record"], data["can_record"]), (None, False))

    def test_specials_stay_among_themselves(self):
        data = self.read("s0e2")

        self.assertEqual((data["previous"], data["next"]), ("s0e1", None))

    def test_score_note_and_favourite(self):
        self.show()

        answer = self.rate("s1e2", score=8.5, note="Ótimo", favorite=True)

        self.assertEqual(answer.status_code, 200, answer.content)
        said = {"score": 8.5, "note": "Ótimo", "favorite": True}
        self.assertEqual(answer.json(), said)
        self.assertEqual(self.read("s1e2")["record"], said)
        row = self.client.get(f"{API}/titles/tv/tmdb/8/seasons/1/").json()
        second = row["episodes"][1]
        self.assertEqual(
            (second["code"], second["score"], second["favorite"]),
            ("s1e2", 8.5, True),
        )

    def test_one_only_and_gone_when_empty(self):
        self.show()
        self.rate("s1e2", score=8)
        self.rate("s1e2", score=9)

        self.assertEqual(EpisodeNote.objects.get().score, 9)
        self.rate("s1e2", score=None)
        self.assertFalse(EpisodeNote.objects.exists())

    def test_only_of_a_title_in_the_library(self):
        self.assertEqual(self.rate("s1e2", score=8).status_code, 404)
        self.show(user=self.other)
        self.assertEqual(self.rate("s1e2", score=8).status_code, 404)

    def test_only_of_an_episode_that_is_out(self):
        self.provider.seasons[2] = [UNAIRED]
        self.show()

        self.assertEqual(self.rate("s2e1", score=8).status_code, 409)

    def test_what_another_person_said_is_not_told(self):
        self.show()
        self.show(user=self.other)
        self.rate("s1e1", note="Meu")
        self.client.force_login(self.other)

        self.assertEqual(self.read("s1e1")["record"]["note"], "")

    def test_taking_the_series_out_erases_them(self):
        show = self.show()
        self.rate("s1e1", score=8)

        TV.objects.get(pk=show.pk).delete()

        self.assertFalse(EpisodeNote.objects.exists())

    def test_without_the_source_the_page_shows_what_is_stored(self):
        self.season(self.show(), 1, Status.IN_PROGRESS, 2)

        with patch(METADATA, side_effect=ProviderAPIError("tmdb", None)):
            data = self.read("s1e2")

        self.assertTrue(data["failed"])
        self.assertEqual(len(data["episode"]["viewings"]), 1)

    def test_addresses_that_name_nothing(self):
        for code in ("14", "s1e9", "s9e1", "especial-1", "x"):
            self.assertEqual(self.client.get(series_url(code)).status_code, 404, code)


class AnimePageTests(AnimeTestCase):
    def test_an_episode_and_a_special(self):
        entry = self.anime()

        answer = self.send("patch", "titles/anime/mal/50/episodes/2/", score=7)
        special = self.send(
            "patch",
            "titles/anime/mal/50/episodes/especial-900/",
            favorite=True,
        )

        self.assertEqual((answer.status_code, special.status_code), (200, 200))
        page = self.client.get(anime_url("2")).json()
        self.assertEqual(
            (page["episode"]["title"], page["previous"], page["next"]),
            ("Título 2", "1", "3"),
        )
        listed = self.listed()
        self.assertEqual(listed["episodes"][1]["score"], 7)
        self.assertEqual(
            (listed["specials"][0]["code"], listed["specials"][0]["favorite"]),
            ("especial-900", True),
        )
        Anime.objects.get(pk=entry.pk).delete()
        self.assertFalse(EpisodeNote.objects.exists())

    def test_the_last_one_has_no_next(self):
        self.anime()

        self.assertIsNone(self.client.get(anime_url("12")).json()["next"])
