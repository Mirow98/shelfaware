from datetime import UTC, date, datetime, timedelta
from unittest.mock import Mock, patch
from zoneinfo import ZoneInfo

import requests
from django.conf import settings
from django.core.cache import cache
from django.test import SimpleTestCase, TestCase
from django.utils import timezone

from app.models import Item, MediaTypes, Sources
from events.calendar.main import fetch_releases
from events.models import Event, SentinelDatetime
from shelfaware import anime_calendar

REQUEST = "app.providers.services.api_request"
METADATA = "app.providers.services.get_media_metadata"
DAY_ONLY = SentinelDatetime.HOUR


def http_error(status):
    return requests.HTTPError(response=Mock(status_code=status, text="no"))


def row(season, number, aired):
    return {"seasonNumber": season, "number": number, "aired": aired}


def weekly(season, first, count, start):
    """Episodes of TVDB, a week apart."""
    return [
        row(
            season,
            first + index,
            (date.fromisoformat(start) + timedelta(weeks=index)).isoformat(),
        )
        for index in range(count)
    ]


class Providers:
    """Answers every request of a refresh, and remembers what was asked."""

    def __init__(self, mapping, episodes=(), total=None, **details):
        """Say what each one knows."""
        self.mapping = mapping
        self.episodes = list(episodes)
        self.total = total
        self.details = details
        self.failing = {}
        self.asked = []

    def request(self, provider, method, url, **_):  # noqa: ARG002
        self.asked.append(url)
        for part, error in self.failing.items():
            if part in url:
                raise error
        if "anibridge" in url:
            return self.mapping
        if url.endswith("/login"):
            return {"data": {"token": "t"}}
        if "api4.thetvdb" in url:
            return {"data": {"episodes": self.episodes}, "links": {"next": None}}
        raise AssertionError(url)

    def metadata(self, *_, **__):
        return {"max_progress": self.total, "details": self.details}


class AnimeCalendarTests(TestCase):
    """A refresh of the calendar, with every provider answering by hand."""

    def setUp(self):
        cache.clear()
        self.item = Item.objects.create(
            media_id="20",
            source=Sources.MAL.value,
            media_type=MediaTypes.ANIME.value,
            title="Anime",
            image="none",
        )

    def refresh(self, providers):
        with (
            patch(REQUEST, side_effect=providers.request),
            patch(METADATA, side_effect=providers.metadata),
        ):
            fetch_releases(items_to_process=[self.item])
        self.assertFalse([url for url in providers.asked if "anilist" in url])
        return dict(
            self.item.event_set.order_by("content_number").values_list(
                "content_number",
                "datetime",
            ),
        )

    def store(self, *moments):
        for number, moment in enumerate(moments, 1):
            Event.objects.create(
                item=self.item,
                content_number=number,
                datetime=moment,
            )

    def test_a_season_in_the_middle_of_another_starts_at_one(self):
        found = self.refresh(
            Providers(
                {"mal:20": {"tvdb_show:7:s3": {"1-10": "13-22"}}},
                weekly(3, 1, 22, "2019-01-07"),
                total=10,
            ),
        )

        self.assertEqual(list(found), list(range(1, 11)))
        # The thirteenth of the season, with no hour known.
        self.assertEqual(found[1].date(), date(2019, 4, 1))
        self.assertEqual(found[1].hour, DAY_ONLY)

    def test_the_hour_is_that_of_the_channel_in_japan(self):
        # Yamtrack turns 01:20 of a Friday in Japan into the hour of the instance.
        there = datetime(2014, 10, 10, 1, 20, tzinfo=ZoneInfo("Asia/Tokyo"))
        found = self.refresh(
            Providers(
                {"mal:20": {"tvdb_show:7:s22": {"1100-": "1-"}}},
                weekly(22, 1, 2, "2014-10-10"),
                start_date="2014-10-10",
                broadcast=there.astimezone(settings.TZ).strftime("%A %H:%M"),
            ),
        )

        self.assertEqual(list(found), [1100, 1101])
        self.assertEqual(found[1100], there)
        self.assertEqual(found[1101], there + timedelta(weeks=1))

    def test_an_episode_with_no_date_is_not_released(self):
        coming = (timezone.localdate() + timedelta(days=3)).isoformat()

        found = self.refresh(
            Providers(
                {"mal:20": {"tvdb_show:7:s1": {"1-3": "1-3"}}},
                [row(1, 1, coming), row(1, 2, None), row(1, 3, "")],
                total=3,
            ),
        )

        self.assertEqual(found[1].date().isoformat(), coming)
        self.assertEqual(found[2], SentinelDatetime.max_datetime())
        self.assertEqual(found[3], SentinelDatetime.max_datetime())

    def test_the_last_one_shows_before_it_is_listed(self):
        found = self.refresh(
            Providers(
                {"mal:20": {"tvdb_show:7:s1": {"1-12": "1-12"}}},
                weekly(1, 1, 3, "2030-01-06"),
                total=12,
                end_date="2030-03-24",
            ),
        )

        self.assertEqual(list(found), [1, 2, 3, 12])
        self.assertEqual(found[12].date(), date(2030, 3, 24))

    def test_more_than_there_are_is_left_out(self):
        found = self.refresh(
            Providers(
                {"mal:20": {"tvdb_show:7:s1": {"1-": "1-"}}},
                weekly(1, 1, 14, "2020-01-05"),
                total=12,
            ),
        )

        self.assertEqual(list(found), list(range(1, 13)))

    def test_outside_the_map_there_is_one_on_the_end_date(self):
        found = self.refresh(Providers({}, total=1, end_date="1997-08-05"))

        self.assertEqual(list(found), [1])
        self.assertEqual(found[1].date(), date(1997, 8, 5))

    def test_outside_the_map_the_dates_already_there_stay(self):
        self.store(*(datetime(2024, 1, day, 15, tzinfo=UTC) for day in (1, 8, 15)))

        found = self.refresh(Providers({}, total=3, end_date="2024-01-15"))

        self.assertEqual(found[1], datetime(2024, 1, 1, 15, tzinfo=UTC))
        self.assertEqual(len(found), 3)

    def test_who_does_not_answer_erases_nothing(self):
        before = [datetime(2024, 1, day, 15, tzinfo=UTC) for day in (1, 8, 15)]
        self.store(*before)
        for part, error in (
            ("anibridge", requests.ConnectionError()),
            ("api4.thetvdb", requests.ConnectionError()),
            ("/episodes/", http_error(500)),
            ("/episodes/", http_error(401)),
        ):
            with self.subTest(part=part, error=error):
                cache.clear()
                providers = Providers(
                    {"mal:20": {"tvdb_show:7:s1": {"1-3": "1-3"}}},
                    total=3,
                    end_date="2024-01-15",
                )
                providers.failing = {part: error}

                self.assertEqual(list(self.refresh(providers).values()), before)

    def test_without_the_hour_the_known_ones_stay(self):
        known = datetime(2024, 1, 1, 15, tzinfo=UTC)
        # A week late: that hour is of another day.
        self.store(known, datetime(2024, 1, 15, 15, tzinfo=UTC))
        providers = Providers(
            {"mal:20": {"tvdb_show:7:s1": {"1-3": "1-3"}}},
            weekly(1, 1, 3, "2024-01-01"),
            total=3,
        )
        providers.metadata = Mock(side_effect=requests.ConnectionError)

        found = self.refresh(providers)

        self.assertEqual(found[1], known)
        self.assertEqual(
            [(found[number].day, found[number].hour) for number in (2, 3)],
            [(8, DAY_ONLY), (15, DAY_ONLY)],
        )

    def test_an_expired_token_is_renewed_once(self):
        cache.set("tvdb_access_token", "old")
        providers = Providers(
            {"mal:20": {"tvdb_show:7:s1": {}}},
            weekly(1, 1, 2, "2024-01-01"),
        )
        answer = providers.request
        used = []

        def expired(provider, method, url, headers=None, **rest):
            if "/episodes/" in url:
                used.append(headers["Authorization"])
                if len(used) == 1:
                    raise http_error(401)
            return answer(provider, method, url, **rest)

        providers.request = expired

        self.assertEqual(list(self.refresh(providers)), [1, 2])
        self.assertEqual(used, ["Bearer old", "Bearer t"])

    def test_an_odd_range_in_the_map_stops_only_its_anime(self):
        self.store(datetime(2024, 1, 1, 15, tzinfo=UTC))

        found = self.refresh(
            Providers(
                {"mal:20": {"tvdb_show:7:s1": {"a-b": "1-2"}}},
                weekly(1, 1, 2, "2020-01-05"),
            ),
        )

        self.assertEqual(list(found), [1])

    def test_a_special_does_not_take_the_place_of_an_episode(self):
        found = self.refresh(
            Providers(
                {
                    "mal:20": {
                        "tvdb_show:7:s0": {"2": "9"},
                        "tvdb_show:7:s1": {"1-2": "1-2"},
                    },
                },
                [row(0, 9, "2001-01-01"), *weekly(1, 1, 2, "2024-01-01")],
            ),
        )

        self.assertEqual(found[2].date(), date(2024, 1, 8))


class RangeTests(SimpleTestCase):
    """How the map writes which episode is which."""

    def numbered(self, ranges, count):
        episodes = {number: number for number in range(1, count + 1)}
        return dict(anime_calendar._numbered(episodes, ranges))

    def test_two_short_episodes_shown_together(self):
        self.assertEqual(self.numbered({"1-3": "1-6|-2"}, 6), {1: 1, 2: 3, 3: 5})

    def test_one_split_in_two(self):
        self.assertEqual(self.numbered({"1-4": "1-2|2"}, 2), {1: 1, 2: 1, 3: 2, 4: 2})

    def test_holes(self):
        self.assertEqual(self.numbered({"1-4": "1-2,4-5"}, 5), {1: 1, 2: 2, 3: 4, 4: 5})

    def test_without_ranges_the_numbers_are_the_same(self):
        self.assertEqual(self.numbered({}, 2), {1: 1, 2: 2})
