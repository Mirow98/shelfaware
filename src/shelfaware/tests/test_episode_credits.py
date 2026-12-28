"""What TMDB says of an episode (spec 0030, part C)."""

from unittest.mock import patch

import requests
from django.core.cache import cache

from shelfaware.tests.test_anime_episodes import AnimeTestCase
from shelfaware.tests.test_library import LibraryTestCase

GET = "shelfaware.episode_credits._get"
FETCH = "shelfaware.episode_credits.anime_info.fetch"

EPISODE = {
    "vote_count": 51,
    "vote_average": 8.234,
    "credits": {
        "crew": [
            {"job": "Director", "name": "Haru"},
            {"job": "Writer", "name": "Nobu"},
            {"job": "Storyboard Artist", "name": "Haru"},
            {"job": "Animation Director", "name": "Aki"},
            {"job": "Animation Director", "name": "Aki"},
            {"job": "Supervising Animation Director", "name": "Emi"},
            {"job": "Key Animation", "name": "Ren"},
        ],
        "guest_stars": [
            {"name": "Sora", "character": "Vendedora", "profile_path": "/a.jpg"},
            {"name": "Yu", "character": "", "profile_path": "http://elsewhere/x.jpg"},
        ],
    },
    "images": {"stills": [{"file_path": "/still.jpg"}, {"file_path": "../x.jpg"}]},
    "videos": {
        "results": [
            {"site": "YouTube", "key": "abcdefghijk", "name": "Prévia"},
            {"site": "Vimeo", "key": "abcdefghijk", "name": "Outro"},
        ]
    },
}


def url(media_type, source, media_id, code):
    """Return the address of the credits of an episode."""
    return (
        f"/api/shelfaware/v1/titles/{media_type}/{source}/{media_id}"
        f"/episodes/{code}/credits/"
    )


def http_error(status):
    """Return the error of a request TMDB refused."""
    response = requests.Response()
    response.status_code = status
    return requests.HTTPError(response=response)


class SeriesCreditsTests(LibraryTestCase):
    """A series is asked by season and number."""

    def setUp(self):
        """Start with an empty cache."""
        super().setUp()
        cache.clear()
        self.url = url("tv", "tmdb", "8", "s2e4")

    def test_everything_tmdb_says(self):
        """Score, crew by block, guests, pictures and videos, checked."""
        with patch(GET, return_value=EPISODE) as get:
            data = self.client.get(self.url).json()
            again = self.client.get(self.url).json()

        self.assertEqual(get.call_count, 1)
        self.assertEqual(get.call_args.args, ("tv/8/season/2/episode/4",))
        self.assertEqual(data, again)
        self.assertEqual((data["score"], data["votes"]), (8.2, 51))
        self.assertEqual(data["directors"], ["Haru"])
        self.assertEqual(data["writers"], ["Nobu"])
        self.assertEqual(data["storyboard"], ["Haru"])
        self.assertEqual(data["animation"], ["Emi", "Aki"])
        self.assertEqual(
            [(one["name"], one["image"]) for one in data["guests"]],
            [("Sora", "https://image.tmdb.org/t/p/w185/a.jpg"), ("Yu", None)],
        )
        self.assertEqual(len(data["pictures"]), 1)
        self.assertEqual([one["name"] for one in data["videos"]], ["Prévia"])
        self.assertEqual(
            data["source_url"],
            "https://www.themoviedb.org/tv/8/season/2/episode/4",
        )

    def test_nothing_to_say(self):
        """An episode without votes has no score."""
        with patch(GET, return_value={"vote_count": 0, "vote_average": 0}):
            data = self.client.get(self.url).json()

        self.assertIsNone(data["score"])
        self.assertEqual((data["directors"], data["guests"]), ([], []))

    def test_an_episode_tmdb_does_not_have(self):
        """Not found is nothing to show, not a failure."""
        with patch(GET, side_effect=http_error(404)):
            response = self.client.get(self.url)

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json()["source_url"])

    def test_tmdb_down(self):
        """The page hears it, and the next visit asks again."""
        with patch(GET, side_effect=http_error(500)):
            down = self.client.get(self.url)
        with patch(GET, return_value=EPISODE):
            up = self.client.get(self.url)

        self.assertEqual((down.status_code, up.status_code), (503, 200))

    def test_only_series_of_tmdb_and_anime(self):
        """Other titles have no episodes here."""
        response = self.client.get(url("tv", "manual", "8", "s1e1"))

        self.assertEqual(response.status_code, 404)


class AnimeCreditsTests(AnimeTestCase):
    """An episode of an anime is found by its TheTVDB id."""

    def setUp(self):
        """Start with an empty cache."""
        super().setUp()
        cache.clear()

    def ask(self, code, found):
        """Ask for an episode, with what TMDB finds by the id."""
        asked = []

        def get(path, **_):
            asked.append(path)
            return {"tv_episode_results": found} if path.startswith("find/") else EPISODE

        listed = {"episodes": {2: {"id": 777}}, "specials": [], "url": ""}
        with patch(GET, side_effect=get), patch(FETCH, return_value=listed):
            data = self.client.get(url("anime", "mal", "50", code)).json()
        return data, asked

    def test_by_the_id_of_tvdb(self):
        """The numbers of TMDB come from what it finds."""
        hit = [{"show_id": 9, "season_number": 1, "episode_number": 14}]

        data, asked = self.ask("2", hit)

        self.assertEqual(asked, ["find/777", "tv/9/season/1/episode/14"])
        self.assertEqual(data["votes"], 51)

    def test_a_special_is_named_by_its_id(self):
        """Its code already is the id."""
        _, asked = self.ask("especial-900", [])

        self.assertEqual(asked, ["find/900"])

    def test_what_tvdb_does_not_list(self):
        """Without an id, TMDB is not asked."""
        data, asked = self.ask("5", [])

        self.assertEqual(asked, [])
        self.assertEqual(data["votes"], 0)
