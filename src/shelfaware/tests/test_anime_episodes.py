from datetime import timedelta
from unittest.mock import patch

import requests
from django.core.cache import cache
from django.utils import timezone

from app.models import Anime, Item, MediaTypes, Sources, Status
from events.models import Event
from integrations.webhooks.jellyfin import JellyfinWebhookProcessor
from shelfaware import actions, activity, anime_info, anime_marks
from shelfaware.models import AnimeViewing
from shelfaware.tests.base import LibraryTestCase

API = "/api/shelfaware/v1"
TOTAL = 12


def metadata(media_type, media_id, *_args):
    """Say every anime has twelve episodes."""
    return {
        "media_id": str(media_id),
        "title": f"Anime {media_id}",
        "image": "https://cdn.myanimelist.net/images/anime/1.jpg",
        "max_progress": TOTAL,
        "details": {},
        "related": {},
    }


def tvdb(**info):
    """Return what TheTVDB says, with a title for each episode."""
    episodes = {
        number: {
            "id": 100 + number,
            "season": 1,
            "number": number,
            "aired": "2020-01-01",
            "runtime": 24,
            "title": f"Título {number}",
            "overview": "",
            "image": None,
        }
        for number in range(1, TOTAL + 1)
    }
    specials = [episodes[1] | {"id": 900, "season": 0, "title": "Especial"}]
    return {
        "episodes": episodes,
        "specials": specials,
        "url": "https://thetvdb.com/dereferrer/series/1",
    } | info


class AnimeTestCase(LibraryTestCase):
    def setUp(self):
        super().setUp()
        cache.clear()
        for target, value in (
            ("app.providers.services.get_media_metadata", metadata),
            ("app.providers.mal.anime", lambda media_id: metadata("anime", media_id)),
            ("shelfaware.anime_info.fetch", lambda *_: tvdb()),
        ):
            patcher = patch(target, side_effect=value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def anime(self, progress=0, status=Status.IN_PROGRESS, media_id="50"):
        item, _ = Item.objects.get_or_create(
            media_id=media_id,
            source=Sources.MAL.value,
            media_type=MediaTypes.ANIME.value,
            defaults={"title": f"Anime {media_id}", "image": "x"},
        )
        return Anime.objects.create(
            item=item,
            user=self.user,
            progress=progress,
            status=status.value,
        )

    def watched(self, entry):
        entry.refresh_from_db()
        return anime_marks.watched([(entry.pk, entry.progress)])[entry.pk]

    def dated(self, entry):
        """Return the numbers that have a day."""
        return sorted(
            entry.shelfaware_viewings.filter(watched_at__isnull=False).values_list(
                "number",
                flat=True,
            ),
        )

    def send(self, method, url, **body):
        return getattr(self.client, method)(
            f"{API}/{url}",
            body,
            content_type="application/json",
        )

    def mark(self, entry, number, **body):
        return self.send("post", f"items/{entry.item_id}/episodes/{number}/", **body)

    def listed(self, media_id="50"):
        response = self.client.get(f"{API}/titles/anime/mal/{media_id}/episodes/")
        self.assertEqual(response.status_code, 200)
        return response.json()

    def done(self):
        today = timezone.localdate()
        return sorted(
            one.upto
            for one in activity.done(
                self.user,
                today - timedelta(days=40),
                today,
                [MediaTypes.ANIME.value],
            )
        )


class MarkingTests(AnimeTestCase):
    def test_old_progress_is_the_first_episodes_without_a_date(self):
        entry = self.anime(progress=5)

        self.assertEqual(self.watched(entry), {1, 2, 3, 4, 5})
        self.assertEqual(self.done(), [])
        page = self.listed()
        self.assertEqual(
            [one["number"] for one in page["episodes"] if one["seen"]],
            [1, 2, 3, 4, 5],
        )
        self.assertEqual(page["next"], 6)
        self.assertEqual(page["episodes"][0]["viewings"][0]["end_date"], None)

    def test_out_of_order(self):
        entry = self.anime(progress=3)

        response = self.mark(entry, 5)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.watched(entry), {1, 2, 3, 5})
        self.assertEqual(entry.progress, 4)
        self.assertEqual(self.done(), [5])
        self.assertEqual(response.json()["title"]["next_episode"], 6)

    def test_the_button_goes_after_the_highest(self):
        entry = self.anime(progress=3)
        self.mark(entry, 5)

        response = self.send("post", f"items/{entry.item_id}/progress/", date=None)

        self.assertEqual(response.json()["episode"], 6)
        self.assertEqual(self.watched(entry), {1, 2, 3, 5, 6})

    def test_the_last_one_with_a_hole_completes_nothing(self):
        entry = self.anime(progress=10)

        self.mark(entry, 12)

        entry.refresh_from_db()
        self.assertEqual((entry.progress, entry.status), (11, Status.IN_PROGRESS.value))

    def test_completing_marks_the_rest_with_the_date_told(self):
        entry = self.anime(progress=10)
        when = (timezone.now() - timedelta(days=3)).replace(microsecond=0)

        self.send(
            "patch",
            f"items/{entry.item_id}/",
            status="Completed",
            date=when.isoformat(),
        )

        self.assertEqual(self.watched(entry), set(range(1, 13)))
        self.assertEqual(self.dated(entry), [11, 12])

    def test_unmarking_a_completed_one_keeps_it_completed(self):
        entry = self.anime(status=Status.COMPLETED)

        response = self.send("delete", f"items/{entry.item_id}/episodes/4/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.watched(entry), set(range(1, 13)) - {4})
        self.assertEqual((entry.progress, entry.status), (11, Status.COMPLETED.value))

    def test_watching_one_again(self):
        entry = self.anime(progress=3)

        self.mark(entry, 2)

        entry.refresh_from_db()
        self.assertEqual(entry.progress, 3)
        self.assertEqual(entry.shelfaware_viewings.filter(number=2).count(), 2)
        self.assertEqual(self.done(), [2])

    def test_a_whole_rewatch_dates_every_episode(self):
        entry = self.anime(status=Status.COMPLETED)

        again = actions.watch_again(self.user, entry, timezone.now())

        self.assertEqual(self.dated(again), list(range(1, 13)))
        self.assertEqual(self.done(), list(range(1, 13)))

    def test_every_released_one(self):
        entry = self.anime(progress=2)
        Event.objects.create(
            item=entry.item,
            content_number=7,
            datetime=timezone.now() + timedelta(days=2),
        )

        response = self.send(
            "post",
            f"items/{entry.item_id}/episodes/watch-released/",
        )

        self.assertEqual(response.json()["amount"], 4)
        self.assertEqual(self.watched(entry), set(range(1, 7)))
        self.assertEqual(self.done(), [], "no day was told")
        refused = self.mark(entry, 7)
        self.assertEqual(refused.json(), {"detail": "not_released"})

    def test_an_episode_it_does_not_have(self):
        entry = self.anime()

        self.assertEqual(self.mark(entry, 13).status_code, 409)

    def test_undo_takes_back_marks_and_progress(self):
        entry = self.anime(progress=3)
        token = self.mark(entry, 7).json()["undo"]

        response = self.send(
            "post",
            f"items/{entry.item_id}/progress/undo/",
            token=token,
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.watched(entry), {1, 2, 3})
        self.assertEqual(self.done(), [])

    def test_a_viewing_redated_and_deleted(self):
        entry = self.anime()
        self.mark(entry, 3)
        viewing = AnimeViewing.objects.get()
        when = (timezone.now() - timedelta(days=5)).replace(microsecond=0)

        self.send("patch", f"anime-viewings/{viewing.pk}/", end_date=when.isoformat())
        viewing.refresh_from_db()
        self.assertEqual(viewing.watched_at, when)

        self.send("delete", f"anime-viewings/{viewing.pk}/")
        self.assertEqual(self.watched(entry), set())
        self.assertEqual(entry.progress, 0)

    def test_another_user_reaches_nothing(self):
        entry = self.anime()
        self.mark(entry, 1)
        viewing = AnimeViewing.objects.get()
        self.client.force_login(self.other)

        self.assertEqual(self.mark(entry, 2).status_code, 404)
        deleted = self.send("delete", f"anime-viewings/{viewing.pk}/")
        self.assertEqual(deleted.status_code, 404)
        self.assertEqual(self.watched(entry), {1})


class ScreensOfYamtrackTests(AnimeTestCase):
    def save(self, entry, **fields):
        fresh = Anime.objects.get(pk=entry.pk)
        for name, value in fields.items():
            setattr(fresh, name, value)
        fresh.save()

    def test_one_more_marks_the_lowest_missing_one_now(self):
        entry = self.anime(progress=3)
        self.mark(entry, 5)

        self.save(entry, progress=5)

        self.assertEqual(self.watched(entry), {1, 2, 3, 4, 5})
        self.assertEqual(self.dated(entry), [4, 5])

    def test_one_less_takes_back_the_highest(self):
        entry = self.anime(progress=3)
        self.mark(entry, 5)

        self.save(entry, progress=3)

        self.assertEqual(self.watched(entry), {1, 2, 3})
        self.assertEqual(self.done(), [])

    def test_completing_there_says_no_day(self):
        entry = self.anime(progress=3)

        self.save(entry, status=Status.COMPLETED.value)

        self.assertEqual(self.watched(entry), set(range(1, 13)))
        self.assertEqual(self.done(), [])

    def test_the_last_one_there_counts_today(self):
        entry = self.anime(progress=11)

        self.save(entry, progress=12)

        self.assertEqual(self.done(), [12])


class ServicesTests(AnimeTestCase):
    def play(self, event, number):
        JellyfinWebhookProcessor()._handle_anime(
            "50",
            number,
            {"Event": event, "Item": {"UserData": {"Played": False}}},
            self.user,
        )

    def test_a_later_episode_alone(self):
        self.play("MarkPlayed", 5)

        entry = Anime.objects.get()
        self.assertEqual(self.watched(entry), {5})
        self.assertEqual(self.done(), [5])

    def test_one_playback_reported_twice(self):
        self.play("MarkPlayed", 5)
        self.play("MarkPlayed", 5)

        self.assertEqual(AnimeViewing.objects.count(), 1)

    def test_marked_unplayed(self):
        entry = self.anime(progress=3)
        self.play("MarkPlayed", 5)

        self.play("MarkUnplayed", 5)

        self.assertEqual(self.watched(entry), {1, 2, 3})

    def test_starting_to_play_marks_nothing(self):
        self.play("Play", 5)

        entry = Anime.objects.get()
        self.assertEqual(self.watched(entry), set())
        self.assertEqual(entry.status, Status.IN_PROGRESS.value)

    def test_the_first_of_a_completed_one_starts_another_time(self):
        self.anime(status=Status.COMPLETED)

        self.play("MarkPlayed", 1)

        self.assertEqual(Anime.objects.count(), 2)

    def test_netflix_marks_only_what_it_saw(self):
        changes = actions.Changes({})
        moment = timezone.now() - timedelta(days=2)

        pk = actions.record_anime(self.user, "50", [(5, moment)], changes)

        entry = Anime.objects.get(pk=pk)
        self.assertEqual(self.watched(entry), {5})
        self.assertIsNone(
            actions.record_anime(self.user, "50", [(5, moment)], changes),
        )

    def test_taking_back_an_import_takes_its_marks(self):
        entry = self.anime(progress=3)
        changes = actions.Changes({})
        actions.record_anime(self.user, "50", [(6, timezone.now())], changes)

        kept = actions.undo_import(self.user, changes.settle(), [])

        self.assertEqual(kept, 0)
        self.assertEqual(self.watched(entry), {1, 2, 3})


class ReadersTests(AnimeTestCase):
    def test_the_calendar_names_the_episodes(self):
        entry = self.anime(progress=2)
        self.mark(entry, 3)
        self.mark(entry, 5)

        data = self.client.get(f"{API}/calendar/").json()

        today = next(day for day in data["days"] if day["date"] == data["today"])
        self.assertEqual(today["done"][0]["numbers"], [3, 5])
        self.assertEqual(today["done"][0]["amount"], 2)

    def test_continuar_goes_after_the_highest(self):
        entry = self.anime(progress=3)
        self.mark(entry, 5)
        Event.objects.create(
            item=entry.item,
            content_number=12,
            datetime=timezone.now() - timedelta(days=1),
        )

        data = self.client.get(f"{API}/home/continue/").json()

        (step,) = [one["next"] for one in data["results"]]
        self.assertEqual(step["number"], 6)


class PageTests(AnimeTestCase):
    def test_outside_the_library(self):
        page = self.listed("77")

        self.assertEqual(len(page["episodes"]), 12)
        self.assertEqual(page["episodes"][1]["title"], "Título 2")
        self.assertEqual(page["specials"][0]["title"], "Especial")

    def test_tvdb_does_not_answer(self):
        with patch(
            "shelfaware.anime_info.fetch",
            side_effect=requests.ConnectionError,
        ):
            page = self.listed()

        self.assertTrue(page["failed"])
        self.assertEqual(len(page["episodes"]), 12)
        self.assertEqual(page["episodes"][0]["title"], "")

    def test_a_special_is_marked_and_counts_nowhere(self):
        entry = self.anime(progress=2)

        response = self.send("post", f"items/{entry.item_id}/specials/900/")

        self.assertEqual(response.status_code, 200)
        entry.refresh_from_db()
        self.assertEqual(entry.progress, 2)
        self.assertEqual(self.done(), [])
        self.assertTrue(self.listed()["specials"][0]["seen"])

        self.send("delete", f"items/{entry.item_id}/specials/900/")
        self.assertFalse(self.listed()["specials"][0]["seen"])


def row(number, season=1, **more):
    return {
        "id": season * 1000 + number,
        "seasonNumber": season,
        "number": number,
        "aired": f"202{season}-01-{number:02}",
        "name": None,
        "overview": None,
        "image": None,
    } | more


class TvdbTests(LibraryTestCase):
    """The reading of TheTVDB."""

    def fetch(self, rows, mapping, language="pt-BR", group=()):
        with (
            patch(
                "integrations.webhooks.anime_mappings.fetch_mapping_data",
                return_value=mapping,
            ),
            patch.object(
                anime_info,
                "_rows",
                side_effect=lambda _, lang: rows.get(lang, []),
            ),
        ):
            return anime_info.fetch("50", language, group)

    def test_brazil_then_portugal_then_english(self):
        rows = {
            "pt": [row(1, name="Um", overview=""), row(2), row(3)],
            "por": [row(1, name="Uno"), row(2, name="Dois"), row(3)],
            "eng": [
                row(1, overview="Text"),
                row(2),
                row(3, name="Three", image="/banners/episodes/1/3.jpg"),
            ],
        }
        found = self.fetch(rows, {"mal:50": {"tvdb_show:1:s1": {}}})["episodes"]

        self.assertEqual(
            [found[n]["title"] for n in (1, 2, 3)],
            ["Um", "Dois", "Three"],
        )
        self.assertEqual(found[1]["overview"], "Text")
        self.assertEqual(
            found[3]["image"],
            "https://artworks.thetvdb.com/banners/episodes/1/3.jpg",
        )

    def test_numbers_of_myanimelist(self):
        rows = {"eng": [row(n, name=f"E{n}") for n in range(1, 17)]}
        mapping = {"mal:50": {"tvdb_show:1:s1": {"1-3": "13-15"}}}

        found = self.fetch(rows, mapping, "en")["episodes"]

        self.assertEqual(
            {n: one["title"] for n, one in found.items()},
            {1: "E13", 2: "E14", 3: "E15"},
        )

    def test_pictures_of_other_places_are_left_out(self):
        rows = {"eng": [row(1, image="https://example.com/a.jpg")]}

        found = self.fetch(rows, {"mal:50": {"tvdb_show:1:s1": {}}}, "en")

        self.assertIsNone(found["episodes"][1]["image"])

    def test_a_special_that_is_an_entry_of_the_group(self):
        rows = {"eng": [row(1), row(1, season=0), row(2, season=0)]}
        mapping = {
            "mal:50": {"tvdb_show:1:s1": {}},
            "mal:60": {"tvdb_show:1:s0": {"1": "2"}},
        }

        found = self.fetch(rows, mapping, "en", group=["60"])

        self.assertEqual([one["number"] for one in found["specials"]], [1])

    def test_specials_of_each_season(self):
        specials = [
            {"aired": day} for day in ("2019-05-01", "2020-05-01", "2022-05-01", None)
        ]
        group = [("1", True, "2020-01-01"), ("2", True, "2022-01-01")]
        group.append(("3", False, "2021-01-01"))

        def days(media_id):
            found = anime_info.of_season(specials, group, media_id)
            return [one["aired"] for one in found]

        self.assertEqual(days("1"), ["2019-05-01", "2020-05-01"])
        self.assertEqual(days("2"), ["2022-05-01", None])
        self.assertEqual(days("3"), [], "a film has none")
