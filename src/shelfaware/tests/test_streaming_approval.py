from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import patch

import requests
from django.test import SimpleTestCase
from django.urls import reverse
from django.utils import timezone

from app.models import TV, Anime, Item, Sources, Status
from shelfaware import actions, anime_info, episodes
from shelfaware.models import StreamingViewing, SyncBatch, SyncMark
from shelfaware.streaming import (
    approval,
    decisions,
    link,
    matching,
    processing,
    tmdb_data,
)
from shelfaware.tests.test_streaming_crunchyroll import CrunchyrollTestCase, watched

STATE = StreamingViewing.State


class SyncTestCase(CrunchyrollTestCase):
    def first(self):
        """Send and confirm the first sync, which always waits."""
        self.key = self.connect()
        self.crunchyroll(self.key, watched(1, name="Chegada", days=40))
        batch = self.batch()
        self.assertEqual(batch.state, SyncBatch.State.PREVIEW)
        self.assertEqual(batch.approval, "waited")
        with self.captureOnCommitCallbacks(execute=True):
            decisions.confirm(batch)

    def later(self, *viewings, sync_id="c2"):
        self.crunchyroll(self.key, *viewings, sync_id=sync_id)
        return SyncBatch.objects.filter(sync_id=sync_id).get()


class AutoApprovalTests(SyncTestCase):
    def test_a_clean_sync_is_recorded_by_itself(self):
        self.first()

        batch = self.later(
            watched(2, name="Partida", days=3),
            watched(3, name="Volta", days=2),
        )

        self.assertEqual((batch.state, batch.approval), ("done", "auto"))
        self.assertIsNotNone(batch.confirmed_at)
        self.assertEqual(len(self.episodes()), 3)

    def test_finished_episodes_too_close_wait(self):
        self.first()
        when = timezone.now() - timedelta(days=2)

        batch = self.later(
            watched(2, name="Partida", watched_at=when.isoformat()),
            watched(
                3,
                name="Volta",
                watched_at=(when + timedelta(minutes=2)).isoformat(),
            ),
        )

        self.assertEqual((batch.state, batch.approval), ("preview", "dates"))
        self.assertEqual(len(self.episodes()), 1)

    def test_one_left_halfway_does_not_count_as_close(self):
        self.first()
        when = (timezone.now() - timedelta(days=2)).isoformat()

        batch = self.later(
            watched(2, name="Partida", watched_at=when),
            watched(3, name="Volta", watched_at=when, progress=5),
        )

        self.assertEqual(batch.approval, "auto")

    def test_a_preview_stays_one_after_an_answer(self):
        self.first()
        when = (timezone.now() - timedelta(days=2)).isoformat()
        batch = self.later(
            watched(2, name="Partida", watched_at=when),
            watched(3, name="Volta", watched_at=when),
        )
        batch.state = SyncBatch.State.RECOGNISING
        batch.save()

        processing.run(batch.pk)

        batch.refresh_from_db()
        self.assertEqual((batch.state, batch.approval), ("preview", "dates"))

    def test_the_first_sync_never_records_by_itself(self):
        key = self.connect()

        self.crunchyroll(key, watched(1, name="Chegada"))

        self.assertIsNone(self.batch().confirmed_at)

    def test_another_service_still_waits(self):
        self.first()
        with patch("shelfaware.streaming.approval.TRUSTED", frozenset()):
            batch = self.later(watched(2, name="Partida", days=2))

        self.assertEqual((batch.state, batch.approval), ("preview", "waited"))

    def test_the_menu_counts_what_waits(self):
        self.first()
        self.client.force_login(self.user)
        address = reverse("shelfaware_api_sync_pending")
        self.assertEqual(self.client.get(address).json(), {"count": 0})
        when = (timezone.now() - timedelta(days=2)).isoformat()

        self.later(
            watched(2, name="Partida", watched_at=when),
            watched(3, name="Volta", watched_at=when),
        )

        self.assertEqual(self.client.get(address).json(), {"count": 1})

    def test_a_browser_connected_again_goes_on_from_where_it_stopped(self):
        self.first()
        connected = self.user.extensionlink_set.get()
        profile = SyncMark.objects.get().profile
        stopped = link.stopped_at(connected, "crunchyroll", profile)
        connected.delete()
        self.connect()

        again = self.user.extensionlink_set.get()

        self.assertIsNotNone(stopped)
        self.assertEqual(link.stopped_at(again, "crunchyroll", profile), stopped)

    def test_erasing_the_data_forgets_where_it_stopped(self):
        self.first()
        self.client.force_login(self.user)

        self.client.delete(reverse("shelfaware_api_sync_data"))

        self.assertFalse(SyncMark.objects.exists())


class LengthTests(SyncTestCase):
    """How close is too close depends on the episode (spec 0028)."""

    def apart(self, minutes, length=24):
        self.first()
        when = timezone.now() - timedelta(days=2)
        with patch("shelfaware.streaming.approval.minutes_of", return_value=length):
            return self.later(
                watched(2, name="Partida", watched_at=when.isoformat()),
                watched(
                    3,
                    name="Volta",
                    watched_at=(when + timedelta(minutes=minutes)).isoformat(),
                ),
            )

    def test_opening_and_ending_skipped(self):
        self.assertEqual(self.apart(16).approval, "auto")

    def test_marked_and_not_watched(self):
        self.assertEqual(self.apart(8).approval, "dates")

    def test_short_episodes(self):
        self.assertEqual(self.apart(4, length=4).approval, "auto")

    def test_a_long_one_needs_more(self):
        self.assertEqual(self.apart(20, length=60).approval, "dates")


class LengthSourceTests(SimpleTestCase):
    """Where the length of an episode comes from (spec 0028)."""

    ROW = SimpleNamespace(
        media_type="anime",
        media_id="1",
        season_number=None,
        episode_number=2,
    )

    def test_the_episode_of_the_anime(self):
        found = {"episodes": {2: {"runtime": 4}}}

        with patch.object(anime_info, "fetch", return_value=found):
            self.assertEqual(approval.minutes_of(self.ROW, "en-US"), 4)

    def test_a_provider_that_does_not_answer_gives_the_default(self):
        with patch.object(anime_info, "fetch", side_effect=requests.Timeout):
            self.assertEqual(approval.minutes_of(self.ROW, "en-US"), 24)


class SyncResultTests(SyncTestCase):
    """What a sync found, and bringing back what was undone (spec 0028)."""

    def result(self):
        state = self.user.extensionlink_set.get().services.get()
        return state.new, state.undone, state.batch_id

    def undone(self):
        self.first()
        batch = self.later(watched(2, name="Partida", days=3))
        with self.captureOnCommitCallbacks(execute=True):
            decisions.undo(batch)
        return batch

    def test_the_new_ones_are_counted(self):
        self.first()

        batch = self.later(watched(2, name="Partida", days=3))

        self.assertEqual(self.result(), (1, 0, batch.pk))

    def test_nothing_new_is_said_too(self):
        self.first()

        self.later_nothing(watched(1, name="Chegada", days=40))

        self.assertEqual(self.result(), (0, 0, None))
        self.assertIsNotNone(
            self.user.extensionlink_set.get().services.get().synced_at,
        )

    def test_what_was_undone_is_counted_apart(self):
        self.undone()

        self.later_nothing(watched(2, name="Partida", days=3), sync_id="c3")

        self.assertEqual(self.result(), (0, 1, None))
        self.assertEqual(len(self.episodes()), 1)

    def later_nothing(self, *viewings, sync_id="c2"):
        self.crunchyroll(self.key, *viewings, sync_id=sync_id)
        self.assertFalse(SyncBatch.objects.filter(sync_id=sync_id).exists())

    def restore(self, batch, **body):
        self.client.force_login(self.user)
        address = reverse("shelfaware_api_sync_restore", args=[batch.pk])
        with self.captureOnCommitCallbacks(execute=True):
            answer = self.client.post(address, body, content_type="application/json")
        batch.refresh_from_db()
        return answer

    def test_brought_back_it_waits(self):
        batch = self.undone()

        self.restore(batch)

        self.assertEqual((batch.state, batch.approval), ("preview", "waited"))

    def test_brought_back_to_be_approved(self):
        batch = self.undone()

        self.restore(batch, auto=True)

        self.assertEqual((batch.state, batch.approval), ("done", "auto"))
        self.assertEqual(len(self.episodes()), 2)

    def test_only_a_trusted_service_is_approved(self):
        batch = self.undone()

        with patch("shelfaware.streaming.approval.TRUSTED", frozenset()):
            answer = self.restore(batch, auto=True)

        self.assertEqual(answer.status_code, 409)
        self.assertEqual(batch.state, SyncBatch.State.UNDONE)


class JoinedEpisodeTests(CrunchyrollTestCase):
    def test_two_episodes_in_one_are_recorded_as_two(self):
        key = self.connect()

        self.crunchyroll(
            key,
            watched(12, name="Partida \\ Volta", external_id="JOINED"),
        )

        rows = StreamingViewing.objects.order_by("episode_number")
        self.assertEqual(
            [(one.external_id, one.season_number, one.episode_number) for one in rows],
            [("JOINED", 1, 2), ("JOINED#2", 1, 3)],
        )

    def test_the_two_halves_are_not_close_dates(self):
        key = self.connect()
        self.crunchyroll(key, watched(1, name="Chegada", days=40))
        with self.captureOnCommitCallbacks(execute=True):
            decisions.confirm(self.batch())

        self.crunchyroll(
            key,
            watched(12, name="Partida \\ Volta", days=2),
            sync_id="c2",
        )

        self.assertEqual(SyncBatch.objects.get(sync_id="c2").approval, "auto")


class HalfwayTests(CrunchyrollTestCase):
    def test_an_unknown_episode_left_halfway_asks_nothing(self):
        key = self.connect()

        self.crunchyroll(key, watched(99, name="Nada disso", progress=0))

        self.assertEqual(StreamingViewing.objects.get().state, STATE.UNFINISHED)


class AnimeSeriesTests(CrunchyrollTestCase):
    def setUp(self):
        super().setUp()
        # One season in TMDB, two anime; only AniList knows the second.
        self.catalogue.mapping = {
            "tmdb_show:20:s1": {
                "mal:500": {"1-2": "1-2"},
                # Counts one apart, and must not be asked.
                "anidb:1:R": {"2-3": "1-2"},
                "anilist:9": {"3": "1"},
            },
            "anilist:9": {"mal:501": {"1": "1"}},
            "anidb:1:R": {"mal:500": {"1-2": "1-2"}},
        }
        self.catalogue.anime = {"500": 2, "501": 1}
        self.catalogue.show(
            20,
            "Reino",
            {0: ["Extra"], 1: ["Chegada", "Partida", "Volta"]},
            animated=True,
        )

    def test_the_mapping_goes_through_another_catalogue(self):
        self.assertEqual(matching.anime_episode("20", None, 1, 3), ("501", 1))
        self.assertIsNone(matching.anime_episode("20", None, 1, 4))

    def item(self, media_type, source, media_id):
        item, _ = Item.objects.get_or_create(
            media_id=media_id,
            source=source,
            media_type=media_type,
            season_number=None,
            defaults={"title": "Reino", "image": "none"},
        )
        return item

    def have(self, *, anime, episodes_seen=()):
        if anime:
            Anime.objects.create(
                user=self.user,
                item=self.item("anime", Sources.MAL.value, "500"),
                status=Status.COMPLETED.value,
                progress=2,
            )
        if episodes_seen:
            episodes.record_dated(
                self.user,
                "20",
                [(season, number, None) for season, number in episodes_seen],
                actions.Changes({}),
            )
        else:
            TV.objects.create(
                user=self.user,
                item=self.item("tv", Sources.TMDB.value, "20"),
                status=Status.PLANNING.value,
            )
        show = tmdb_data.show("20", "en-US")
        return matching.kept_as_series(self.user, "20", show)

    def test_a_series_with_episodes_stays_a_series(self):
        self.assertTrue(self.have(anime=True, episodes_seen=[(1, 1)]))

    def test_a_series_of_specials_alone_gives_way_to_the_anime(self):
        self.assertFalse(self.have(anime=True, episodes_seen=[(0, 1)]))

    def test_without_the_anime_it_stays_a_series(self):
        self.assertTrue(self.have(anime=False))
