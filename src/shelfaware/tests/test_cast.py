from unittest.mock import patch

import requests
from django.core.cache import cache
from django.test import SimpleTestCase

from shelfaware import cast, tvdb_data

TVDB = "https://artworks.thetvdb.com/banners/person/1"
MAL = "https://cdn.myanimelist.net/images/characters/9"
MAP = {
    "mal:1": {"anidb:9": {}, "tvdb_show:70:s0": {}, "tvdb_show:71:s2": {}},
    "mal:2": {"tvdb_show:70:s0": {}, "tvdb_movie:80": {}},
}


def played(name, voice="Romi Park", image=f"{TVDB}/a.jpg", **more):
    return {
        "name": name,
        "personName": voice,
        "image": image,
        "peopleType": "Actor",
        "sort": 1,
        "isFeatured": False,
    } | more


def listed(first, last="", role="Supporting", image=f"{MAL}/1.jpg"):
    node = {"first_name": first, "last_name": last, "main_picture": {"medium": image}}
    return {"node": node, "role": role}


class CastTests(SimpleTestCase):
    def setUp(self):
        cache.clear()
        self.tvdb = self.fake("shelfaware.tvdb_data.get")
        self.tvdb.return_value = {}
        self.mal = self.fake("shelfaware.cast.services.api_request")
        self.mal.return_value = {"data": []}
        self.fake(
            "shelfaware.cast.anime_mappings.fetch_mapping_data",
        ).return_value = MAP

    def fake(self, target):
        patcher = patch(target)
        self.addCleanup(patcher.stop)
        return patcher.start()

    def in_tvdb(self, *characters, slug="a-show"):
        data = {"slug": slug, "characters": list(characters)}
        self.tvdb.return_value = {"data": data}

    def names(self, media_id="1"):
        return [one["character"] for one in cast.of(media_id)["cast"]]

    def test_tvdb_gives_characters_voices_and_the_credit(self):
        self.in_tvdb(
            played("Winry", sort=9, isFeatured=True),
            played("Scar", sort=2),
            played("Edward", sort=1, isFeatured=True),
            played(None, peopleType="Director"),
            played("Someone", peopleType="Writer"),
        )

        found = cast.of("1")

        self.assertEqual(self.names(), ["Edward", "Winry", "Scar"])
        self.assertEqual(
            found["cast"][0],
            {"name": "Romi Park", "character": "Edward", "image": f"{TVDB}/a.jpg"},
        )
        self.assertEqual(
            found["cast_source"],
            {"name": "TheTVDB", "url": "https://thetvdb.com/series/a-show"},
        )
        # The season counts before the specials, and the answer is kept.
        self.tvdb.assert_called_once_with("series/71/extended")
        self.mal.assert_not_called()

    def test_a_film_has_its_own_page(self):
        self.in_tvdb(played("Haku"), slug="a-film")

        found = cast.of("2")

        self.tvdb.assert_called_once_with("movies/80/extended")
        self.assertEqual(
            found["cast_source"]["url"],
            "https://thetvdb.com/movies/a-film",
        )

    def test_names_are_the_ones_read_here(self):
        self.in_tvdb(
            played("カンナ / Kanna", voice="長縄まりあ / Maria Naganawa"),
            played("Chihiro / Sen (voice)", voice="Rumi Hiiragi"),
            played("カンナ", voice=None),
        )

        self.assertEqual(self.names(), ["Kanna", "Chihiro / Sen", "カンナ"])
        voices = [one["name"] for one in cast.of("1")["cast"]]
        self.assertEqual(voices, ["Maria Naganawa", "Rumi Hiiragi", ""])

    def test_a_picture_from_elsewhere_is_left_out(self):
        self.in_tvdb(
            played("A"),
            played("B", image=f"{TVDB}/a.jpg"),
            played("C", image="https://example.com/banners/a.jpg"),
            played("D", image=f"{TVDB}/../../x.jpg"),
        )

        images = [one["image"] for one in cast.of("1")["cast"]]

        self.assertEqual(images, [f"{TVDB}/a.jpg", f"{TVDB}/a.jpg", None, None])

    def test_few_pictures_or_no_title_go_to_myanimelist(self):
        self.mal.return_value = {
            "data": [listed("Pinako"), listed("Edward", "Elric", role="Main")],
        }
        self.in_tvdb(played("A"), played("B", image=None), played("C", image=None))
        for media_id in ("1", "999"):
            with self.subTest(media_id):
                found = cast.of(media_id)

                self.assertIsNone(found["cast_source"])
                self.assertEqual(self.names(media_id), ["Edward Elric", "Pinako"])
                self.assertEqual(
                    found["cast"][0],
                    {
                        "name": "",
                        "character": "Edward Elric",
                        "image": f"{MAL}/1.jpg",
                    },
                )

    def test_few_pictures_are_better_than_nobody(self):
        self.in_tvdb(played("A"), played("B", image=None), played("C", image=None))

        self.assertEqual(self.names(), ["A", "B", "C"])
        self.assertEqual(cast.of("1")["cast_source"]["name"], "TheTVDB")

    def test_a_failure_goes_to_the_other_and_is_asked_again_later(self):
        self.mal.return_value = {"data": [listed("Edward")]}
        for failure in (
            tvdb_data.UnavailableError(),
            requests.ConnectionError(),
            AttributeError(),
        ):
            with self.subTest(failure), self.assertLogs("shelfaware.cast"):
                self.tvdb.side_effect = failure
                self.assertEqual(self.names(), ["Edward"])
            # As if some minutes had passed.
            cache.delete("shelfaware_no_answer_tvdb")
        self.mal.assert_called_once()
        self.tvdb.side_effect = None
        self.in_tvdb(played("Alphonse"))

        self.assertEqual(self.names(), ["Alphonse"])

    def test_nobody_anywhere_is_kept(self):
        for _ in range(2):
            self.assertEqual(cast.of("999"), {"cast": [], "cast_source": None})
        self.mal.assert_called_once()

    def test_at_most_thirty(self):
        self.in_tvdb(*[played(f"N{number}", sort=number) for number in range(40)])

        self.assertEqual(self.names(), [f"N{number}" for number in range(30)])
