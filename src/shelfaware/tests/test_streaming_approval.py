from datetime import timedelta
from unittest.mock import patch

from django.urls import reverse
from django.utils import timezone

from app.models import TV, Anime, Item, Sources, Status
from shelfaware import actions, episodes
from shelfaware.models import StreamingViewing, SyncBatch, SyncMark
from shelfaware.streaming import decisions, link, matching, processing, tmdb_data
from shelfaware.tests.test_streaming_crunchyroll import CrunchyrollTestCase, watched

STATE = StreamingViewing.State


class AutoApprovalTests(CrunchyrollTestCase):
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
