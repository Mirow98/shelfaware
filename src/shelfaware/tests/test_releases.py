"""What is not out yet waits in a goal (spec 0029)."""

from datetime import timedelta
from unittest.mock import patch

from django.utils import timezone

from app.models import Anime, Item, Sources, Status
from shelfaware import anime_groups, info, release
from shelfaware.models import AnimeEntry, ItemInfo
from shelfaware.tests.test_lists import METADATA, ListTestCase, day


def dated(entry, date):
    ItemInfo.objects.create(
        item_id=entry.item_id,
        released_on=date,
        detailed=True,
    )
    return entry


@patch(METADATA, return_value={"max_progress": 1})
class WaitingGoalTests(ListTestCase):
    def planned(self, title, date):
        return dated(self.movie(title, status=Status.PLANNING), date)

    def anime(self, title, media_id, *, aired="not_yet_aired", start="", episodes=None):
        entry = self.add(Anime, "anime", title, status=Status.PLANNING)
        Item.objects.filter(pk=entry.item_id).update(
            source=Sources.MAL.value,
            media_id=media_id,
        )
        AnimeEntry.objects.create(
            media_id=media_id,
            title=title,
            airing_status=aired,
            start_date=start,
            episodes=episodes,
        )
        return entry

    def counts(self, list_id):
        data = self.read(list_id)
        return (
            data["total"],
            data["waiting"],
            data["waiting_within"],
            data["closed"],
        )

    def test_left_out_of_the_total_and_the_time(self, _):
        out = self.planned("Saiu", day(-100))
        later = self.planned("Vem", day(5))

        data = self.read(self.goal(out, later))

        self.assertEqual((data["total"], data["waiting"], data["done"]), (2, 1, 0))
        self.assertEqual(data["minutes_left"], 100)
        first, second = data["sections"][0]["items"]
        self.assertEqual(
            (second["unreleased"], second["release_date"], first["unreleased"]),
            (True, day(5), False),
        )

    def test_it_counts_on_the_day_it_comes_out(self, _):
        film = self.planned("Hoje", day(0))

        self.assertEqual(self.counts(self.goal(film))[:2], (1, 0))

    def test_no_date_counts_unless_the_anime_is_said_not_to_be_out(self, _):
        old = self.planned("Antigo", "")
        announced = self.anime("Anunciado", "9")

        self.assertEqual(self.counts(self.goal(old, announced))[:2], (2, 1))

    def test_a_month_waits(self, _):
        month = (timezone.localdate() + timedelta(days=40)).isoformat()[:7]
        film = self.planned("Um dia", month)

        data = self.read(self.goal(film, end=100))

        self.assertEqual((data["waiting"], data["waiting_within"]), (1, 1))

    def test_what_is_followed_is_out_whatever_the_source_says(self, _):
        film = dated(self.movie("Visto antes", status=Status.IN_PROGRESS), day(30))

        self.assertEqual(self.counts(self.goal(film))[:2], (1, 0))

    def test_all_out_done_waits_for_what_comes_within_the_goal(self, _):
        seen = dated(self.movie("Visto"), day(-100))
        later = self.planned("Vem", day(5))
        list_id = self.goal(seen, later, before=True)

        self.assertEqual(self.counts(list_id), (2, 1, 1, False))

    def test_what_comes_after_the_end_does_not_keep_it_open(self, _):
        seen = dated(self.movie("Visto"), day(-100))
        later = self.planned("Vem", day(50))
        undated = self.anime("Sem data", "9")
        list_id = self.goal(seen, later, undated, before=True)

        self.assertEqual(self.counts(list_id), (3, 2, 0, True))

    def test_nothing_out_yet_is_not_closed(self, _):
        list_id = self.goal(self.anime("Sem data", "9"))

        self.assertEqual(self.counts(list_id), (1, 1, 0, False))

    def test_a_goal_that_ended_keeps_what_was_out_then(self, _):
        film = self.planned("Saiu depois", day(-2))
        list_id = self.goal(film, start=-30, end=-5)

        self.assertEqual(self.counts(list_id), (1, 1, 0, True))

        rest = self.make("Resto", copy_from=list_id, copy_left=True)
        self.assertEqual(len(self.titles(rest)), 1)

    def test_a_list_that_is_no_goal_only_shows_the_date(self, _):
        later = self.planned("Vem", day(5))

        data = self.read(self.make(items=[later.item_id]))

        self.assertEqual((data["total"], data["waiting"]), (1, 0))
        self.assertEqual(data["minutes_left"], 100)
        self.assertTrue(data["sections"][0]["items"][0]["unreleased"])

    def test_a_long_season_ends_after_the_goal(self, _):
        airing = self.anime(
            "No ar",
            "9",
            aired="currently_airing",
            start=day(-7),
            episodes=12,
        )
        short = self.anime(
            "Curta",
            "10",
            aired="currently_airing",
            start=day(-7),
            episodes=2,
        )

        first, second = self.titles(self.goal(airing, short))

        self.assertEqual((first["unreleased"], first["ends_late"]), (False, True))
        self.assertFalse(second["ends_late"])

    def test_an_anime_on_a_list_alone_is_asked_about(self, _):
        item = Item.objects.create(
            media_id="55",
            source=Sources.MAL.value,
            media_type="anime",
            title="Só na lista",
        )
        self.make(items=[item.id])

        self.assertIn("55", anime_groups.pending())


@patch(METADATA, return_value={"max_progress": 1})
class DateTests(ListTestCase):
    def test_as_precise_as_the_source_gives_it(self, _):
        found = [
            info.release_date(details)
            for details in (
                {"release_date": "2027-10-05"},
                {"start_date": "2027-10"},
                {"year": 2027},
                {"publish_date": "October 2005"},
                {"first_air_date": None},
            )
        ]

        self.assertEqual(found, ["2027-10-05", "2027-10", "2027", "", ""])

    def test_a_date_to_come_is_asked_again(self, _):
        coming = dated(self.movie("Vem"), day(30))
        out = dated(self.movie("Saiu"), day(-30))
        week = timezone.now() - timedelta(days=8)
        ItemInfo.objects.update(checked_at=week, genres=["Drama"])

        due = set(info.pending_items().values_list("id", flat=True))

        self.assertIn(coming.item_id, due)
        self.assertNotIn(out.item_id, due)

    def test_a_year_still_going_waits(self, _):
        when = release.When("2026")

        self.assertTrue(release.is_to_come(when, "2026-12-28"))
        self.assertFalse(release.is_to_come(when, "2027-01-01"))
