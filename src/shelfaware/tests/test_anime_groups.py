from datetime import timedelta
from io import StringIO
from types import SimpleNamespace
from unittest.mock import Mock, patch

import requests
from django.core.management import call_command
from django.test import SimpleTestCase
from django.utils import timezone

from app.models import Anime, Item, MediaTypes, Sources, Status
from shelfaware import anime_groups
from shelfaware.models import AnimeEntry
from shelfaware.tests.base import LibraryTestCase

REQUEST = "shelfaware.sources.services.api_request"


def entry(start="", *relations):
    return SimpleNamespace(start_date=start, relations=[list(one) for one in relations])


def grouped(entries):
    """Return the groups as {anchor: {main line}, {what hangs from it}}."""
    found = {}
    for media_id, (group, trunk) in anime_groups.groups(entries).items():
        found.setdefault(group, (set(), set()))[not trunk].add(media_id)
    return found


class RuleTests(SimpleTestCase):
    """What goes together (spec 0020)."""

    def test_sequels_make_one_line_through_the_gaps(self):
        entries = {
            "1": entry("2019", ("2", "sequel")),
            "2": entry("2020", ("1", "prequel"), ("3", "sequel")),
            "3": entry("2021", ("2", "prequel")),
        }
        self.assertEqual(grouped(entries), {"1": ({"1", "2", "3"}, set())})

    def test_other_versions_stay_apart(self):
        entries = {
            "1": entry("2003", ("2", "alternative_version")),
            "2": entry("2009", ("1", "alternative_version")),
        }
        self.assertEqual(len(grouped(entries)), 2)

    def test_one_side_calling_it_a_spin_off_is_enough(self):
        entries = {
            "1": entry("2019", ("2", "spin_off")),
            "2": entry("2020", ("1", "parent_story")),
        }
        self.assertEqual(len(grouped(entries)), 2)

    def test_a_side_line_hangs_whole(self):
        entries = {
            "1": entry("2008", ("10", "side_story")),
            "10": entry("2009", ("1", "parent_story"), ("11", "sequel")),
            "11": entry("2013", ("10", "prequel")),
        }
        self.assertEqual(grouped(entries), {"1": ({"1"}, {"10", "11"})})

    def test_a_special_of_two_anime_goes_with_the_older(self):
        entries = {
            "1": entry("2015", ("9", "side_story")),
            "2": entry("2001", ("9", "side_story")),
            "9": entry("2016", ("1", "parent_story"), ("2", "parent_story")),
        }
        self.assertEqual(
            grouped(entries),
            {"1": ({"1"}, set()), "2": ({"2"}, {"9"})},
        )

    def test_parents_of_each_other_end(self):
        entries = {
            "1": entry("2010", ("2", "side_story")),
            "2": entry("2011", ("1", "side_story")),
        }
        self.assertEqual(grouped(entries), {"1": ({"1"}, {"2"})})

    def test_no_date_comes_last(self):
        entries = {
            "1": entry("", ("2", "prequel")),
            "2": entry("2020", ("1", "sequel")),
        }
        self.assertEqual(set(grouped(entries)), {"2"})

    def test_an_unknown_relation_or_entry_changes_nothing(self):
        entries = {"1": entry("2019", ("2", "something_new"), ("3", "sequel"))}
        self.assertEqual(grouped(entries), {"1": ({"1"}, set())})


class MyAnimeList:
    """Answers about the anime it is told of; 404 for the others."""

    def __init__(self, **anime):
        """Take {n123: (start date, [(id, relation)])}."""
        self.anime = {name.removeprefix("n"): value for name, value in anime.items()}
        self.asked = []
        self.down = False

    def __call__(self, provider, method, url, **_):
        media_id = url.rsplit("/", 1)[-1]
        self.asked.append(media_id)
        if self.down:
            raise requests.ConnectionError
        if media_id not in self.anime:
            raise requests.HTTPError(response=Mock(status_code=404, text="no"))
        start, relations = self.anime[media_id]
        return {
            "title": f"Anime {media_id}",
            "media_type": "tv",
            "status": "finished_airing",
            "start_date": start,
            "num_episodes": 12,
            "related_anime": [
                {"node": {"id": int(other)}, "relation_type": relation}
                for other, relation in relations
            ],
        }


@patch("app.models.providers.services.get_media_metadata", return_value={})
class FetchTests(LibraryTestCase):
    """The relations, asked in the background."""

    def have(self, media_id):
        item = Item.objects.create(
            media_id=media_id,
            source=Sources.MAL.value,
            media_type=MediaTypes.ANIME.value,
            title=f"Anime {media_id}",
            image="https://cdn.myanimelist.net/a.jpg",
        )
        Anime.objects.create(item=item, user=self.user, status=Status.PLANNING.value)

    def fetch(self, mal, **options):
        with patch(REQUEST, side_effect=mal):
            return anime_groups.fetch_pending(**options)

    def stored(self):
        return dict(AnimeEntry.objects.values_list("media_id", "group"))

    def age(self, days):
        AnimeEntry.objects.update(checked_at=timezone.now() - timedelta(days=days))

    def test_walks_through_what_the_library_lacks(self, _):
        self.have("1")
        self.have("3")
        mal = MyAnimeList(
            n1=("2019", [("2", "sequel")]),
            n2=("2020", [("1", "prequel"), ("3", "sequel")]),
            n3=("2021", [("2", "prequel")]),
        )

        self.assertEqual(self.fetch(mal), 3)

        self.assertEqual(self.stored(), {"1": "1", "2": "1", "3": "1"})
        self.assertEqual(anime_groups.pending(), [])

    def test_another_story_is_not_followed(self, _):
        self.have("1")
        mal = MyAnimeList(n1=("2019", [("2", "spin_off"), ("3", "other")]))

        self.fetch(mal)

        self.assertEqual(mal.asked, ["1"])

    def test_nor_beyond_one_that_calls_it_so(self, _):
        self.have("1")
        mal = MyAnimeList(
            n1=("2019", [("2", "side_story")]),
            n2=("2020", [("1", "spin_off"), ("3", "sequel")]),
        )

        self.fetch(mal)

        self.assertEqual(mal.asked, ["1", "2"])
        self.assertEqual(self.stored(), {"1": "1", "2": "2"})

    def test_a_walk_has_a_limit(self, _):
        self.have("1")
        chain = {f"n{n}": ("2019", [(str(n + 1), "sequel")]) for n in range(1, 9)}
        mal = MyAnimeList(**chain)

        with patch.object(anime_groups, "MOST_ENTRIES", 3):
            self.fetch(mal)

        self.assertEqual(mal.asked, ["1", "2", "3"])

    def test_the_limit_of_a_run_leaves_the_rest_for_later(self, _):
        self.have("1")
        mal = MyAnimeList(n1=("2019", [("2", "sequel")]), n2=("2020", []))

        self.assertEqual(self.fetch(mal, limit=1), 1)
        self.assertEqual(anime_groups.pending(), ["2"])

    def test_no_time_left_asks_nothing(self, _):
        self.have("1")
        mal = MyAnimeList(n1=("2019", []))

        self.assertEqual(self.fetch(mal, seconds=0), 0)
        self.assertEqual(mal.asked, [])

    def test_no_answer_keeps_what_is_stored(self, _):
        self.have("1")
        mal = MyAnimeList(n1=("2019", []))
        self.fetch(mal)
        self.age(31)
        mal.down = True

        self.assertEqual(self.fetch(mal), 0)

        self.assertEqual(AnimeEntry.objects.get().title, "Anime 1")
        self.assertEqual(anime_groups.pending(), ["1"])

    def test_one_that_is_gone_is_not_asked_every_run(self, _):
        self.have("1")

        self.assertEqual(self.fetch(MyAnimeList()), 1)

        self.assertEqual(self.stored(), {"1": ""})
        self.assertEqual(anime_groups.pending(), [])

    def test_one_that_disappears_keeps_its_data(self, _):
        self.have("1")
        self.fetch(MyAnimeList(n1=("2019", [])))
        self.age(31)

        self.fetch(MyAnimeList())

        self.assertEqual(AnimeEntry.objects.get().title, "Anime 1")
        self.assertEqual(anime_groups.pending(), [])

    def test_what_is_airing_is_asked_again_sooner(self, _):
        self.have("1")
        self.have("5")
        self.fetch(MyAnimeList(n1=("2019", []), n5=("2019", [])))
        AnimeEntry.objects.filter(media_id="1").update(
            airing_status="currently_airing",
        )
        self.age(8)

        self.assertEqual(anime_groups.pending(), ["1"])

    def test_the_command_fills_at_once(self, _):
        self.have("1")
        out = StringIO()

        with patch(REQUEST, side_effect=MyAnimeList(n1=("2019", []))):
            call_command("fetch_anime_groups", stdout=out)

        self.assertIn("1 entries asked", out.getvalue())
