"""What Crunchyroll asks of the server (spec 0022). Every title here is invented."""

from datetime import date

from app.models import TV, Episode, Item, Status
from shelfaware.models import StreamingTitle, StreamingViewing, SyncBatch
from shelfaware.streaming import matching
from shelfaware.tests.test_streaming_link import LinkTestCase, ago

API = "/api/shelfaware/v1/sync"
STATE = StreamingViewing.State
BATCH = SyncBatch.State


def watched(number, *, name="Nome que o TMDB não tem", days=10, **more):
    """Return an episode as the extension sends one of Crunchyroll."""
    return {
        "kind": "episode",
        "title": "Reino",
        "watched_at": ago(days),
        "external_id": f"G{number}",
        "external_series_id": "GSERIES",
        "episode_name": name,
        "season": 1,
        "episode": number,
        "progress": 100,
        **more,
    }


class CrunchyrollTestCase(LinkTestCase):
    def setUp(self):
        super().setUp()
        # Two seasons; the second starts again at 1, as TMDB often does.
        self.catalogue.show(
            20,
            "Reino",
            {
                1: [
                    ("Chegada", "2024-01-07"),
                    ("Partida", "2024-01-14"),
                    ("Volta", "2024-01-21"),
                ],
                2: [("Retorno", "2025-04-06"), ("Depois", "2025-04-13")],
            },
            animated=True,
        )

    def crunchyroll(self, key, *viewings, sync_id="c1", **more):
        response = self.send(
            key,
            *viewings,
            sync_id=sync_id,
            service="crunchyroll",
            language="en-US",
            **more,
        )
        self.assertEqual(response.status_code, 200)
        return response.json()

    def batch(self):
        return SyncBatch.objects.filter(service="crunchyroll").order_by("id").last()

    def episodes(self):
        return sorted(
            Episode.objects.filter(related_season__user=self.user).values_list(
                "item__season_number",
                "item__episode_number",
            ),
        )


class EpisodeByDateTests(CrunchyrollTestCase):
    def find(self, number, day, name="Outro nome"):
        found = matching.find_episode(
            "20",
            "en-US",
            season=9,
            episode=number,
            episode_names=[name],
            air_date=day and date.fromisoformat(day),
        )
        return found and (found["season"], found["number"])

    def test_a_number_that_runs_on_across_seasons(self):
        self.assertEqual(self.find(4, "2025-04-06"), (2, 1))

    def test_a_number_within_its_season(self):
        self.assertEqual(self.find(2, "2025-04-13"), (2, 2))

    def test_the_day_may_differ_by_one(self):
        self.assertEqual(self.find(4, "2025-04-07"), (2, 1))

    def test_date_and_number_that_disagree_ask(self):
        # The service counts a premiere a week late: the date points elsewhere.
        self.assertIsNone(self.find(4, "2025-04-13"))

    def test_without_a_date_the_number_alone_is_not_taken(self):
        self.assertIsNone(self.find(4, None))

    def test_the_name_comes_first(self):
        self.assertEqual(self.find(4, "2025-04-06", name="Partida"), (1, 2))

    def test_two_episodes_of_one_day_are_told_apart_by_number(self):
        self.catalogue.show(
            21,
            "Dupla",
            {1: [("A", "2024-01-07"), ("B", "2024-01-07")]},
        )

        found = matching.find_episode(
            "21",
            "en-US",
            season=1,
            episode=2,
            air_date=date(2024, 1, 7),
        )

        self.assertEqual(found["number"], 2)

    def test_a_regular_episode_comes_before_a_special(self):
        self.catalogue.show(
            22,
            "Com Especial",
            {0: [("Extra", "2024-01-07")], 1: [("Um", "2024-01-07")]},
        )

        found = matching.find_episode(
            "22",
            "en-US",
            season=1,
            episode=1,
            air_date=date(2024, 1, 7),
        )

        self.assertEqual(found["season"], 1)

    def test_a_sync_records_the_episode_of_the_date(self):
        key = self.connect()

        self.crunchyroll(key, watched(4, air_date="2025-04-06"))
        self.confirm(self.batch())

        self.assertEqual(self.episodes(), [(2, 1)])

    def test_a_date_that_makes_no_sense_is_left_aside(self):
        key = self.connect()

        for at, value in enumerate(["0001-01-01", "ontem", "2024-13-45", "9999-12-31"]):
            answer = self.crunchyroll(
                key,
                watched(at + 1, days=at + 1, air_date=value),
                sync_id=f"c{at}",
            )

            self.assertEqual(answer["refused"], [])
        self.assertFalse(StreamingViewing.objects.exclude(air_date=None).exists())


class AnimationTests(CrunchyrollTestCase):
    def setUp(self):
        super().setUp()
        self.catalogue.show(30, "Lâmina", {1: [("Ator", "2023-08-31")]})
        self.catalogue.show(31, "Lâmina", {1: [("Traço", "1999-10-20")]}, animated=True)

    def matched(self, service):
        key = self.connect()
        self.send(
            key,
            watched(1, name="Traço", title="Lâmina", external_series_id="GL"),
            service=service,
            language="en-US",
        )
        return StreamingTitle.objects.get(service=service)

    def in_library(self, media_id):
        item = Item.objects.create(
            media_id=media_id,
            source="tmdb",
            media_type="tv",
            title="Lâmina",
            image="none",
        )
        TV.objects.bulk_create(
            [TV(item=item, user=self.user, status=Status.IN_PROGRESS.value)],
        )

    def test_the_anime_is_meant(self):
        self.assertEqual(self.matched("crunchyroll").media_id, "31")

    def test_another_service_asks(self):
        self.assertEqual(self.matched("netflix").state, StreamingTitle.State.REVIEW)

    def test_a_live_action_in_the_library_does_not_stand_for_it(self):
        self.in_library("30")

        self.assertEqual(self.matched("crunchyroll").media_id, "31")

    def test_the_anime_in_the_library_is_taken(self):
        self.in_library("31")

        self.assertEqual(self.matched("crunchyroll").media_id, "31")

    def test_two_anime_of_one_name_ask(self):
        self.catalogue.show(32, "Lâmina", {1: ["Novo"]}, animated=True)

        title = self.matched("crunchyroll")

        self.assertEqual(title.state, StreamingTitle.State.REVIEW)
        self.assertEqual(
            {one["media_id"] for one in title.candidates},
            {"31", "32"},
        )

    def test_the_only_title_of_a_name_is_taken_whatever_it_is(self):
        self.catalogue.show(33, "Só Ator", {1: ["Um"]})
        key = self.connect()

        self.crunchyroll(key, watched(1, title="Só Ator", external_series_id="GS"))

        self.assertEqual(StreamingTitle.objects.get().media_id, "33")


class FirstImportTests(CrunchyrollTestCase):
    def test_it_waits_even_with_netflix_already_confirmed(self):
        key = self.connect()
        self.send(
            key,
            {"kind": "movie", "title": "Filme Raro", "watched_at": ago(3)},
        )
        self.confirm(SyncBatch.objects.get(service="netflix"))

        self.crunchyroll(key, watched(1, name="Chegada"))

        self.assertEqual(self.batch().state, BATCH.PREVIEW)

    def test_the_same_episode_in_two_audios_is_recorded_once(self):
        key = self.connect()

        self.crunchyroll(
            key,
            watched(1, name="Chegada", external_id="SUB"),
            watched(1, name="Chegada", external_id="DUB"),
        )
        self.confirm(self.batch())

        self.assertEqual(self.episodes(), [(1, 1)])


class BringBackTests(CrunchyrollTestCase):
    def setUp(self):
        super().setUp()
        self.key = self.connect()

    def restore(self, batch, client=None):
        with self.captureOnCommitCallbacks(execute=True):
            return (client or self.browser).post(f"{API}/batches/{batch.pk}/restore/")

    def summary(self, batch):
        return self.browser.get(f"{API}/batches/{batch.pk}/").json()

    def test_an_undone_import_waits_in_the_preview_again(self):
        self.crunchyroll(self.key, watched(1, name="Chegada"))
        batch = self.batch()
        self.confirm(batch)
        # A later sync with nothing odd records by itself (spec 0027).
        self.crunchyroll(self.key, watched(2, name="Partida", days=5), sync_id="c2")
        self.undo(batch)
        self.assertTrue(self.summary(batch)["restorable"])

        response = self.restore(batch)

        self.assertEqual(response.status_code, 200)
        batch.refresh_from_db()
        self.assertEqual(batch.state, BATCH.PREVIEW)
        self.assertFalse(self.summary(batch)["restorable"])
        self.assertEqual(self.episodes(), [(1, 2)])

        self.confirm(batch)

        self.assertEqual(self.episodes(), [(1, 1), (1, 2)])

    def test_a_discarded_preview_comes_back_and_can_be_undone_again(self):
        self.crunchyroll(self.key, watched(1, name="Chegada"))
        batch = self.batch()
        self.undo(batch)

        self.restore(batch)
        batch.refresh_from_db()
        self.confirm(batch)
        self.undo(batch)

        self.assertEqual(self.episodes(), [])
        self.assertTrue(self.summary(batch)["restorable"])

    def test_it_does_not_come_back_by_itself(self):
        self.crunchyroll(self.key, watched(1, name="Chegada"))
        self.undo(self.batch())

        self.crunchyroll(self.key, watched(1, name="Chegada"), sync_id="c2")

        # Nothing new: the later sync leaves no import behind.
        self.assertEqual(SyncBatch.objects.get().state, BATCH.UNDONE)
        self.assertEqual(self.episodes(), [])

    def test_only_what_was_undone_can_be_brought_back(self):
        self.crunchyroll(self.key, watched(1, name="Chegada"))

        self.assertEqual(self.restore(self.batch()).status_code, 409)

    def test_a_file_is_just_sent_again(self):
        batch = SyncBatch.objects.create(
            user=self.user,
            service="netflix",
            origin="file",
            state=BATCH.UNDONE,
        )

        self.assertEqual(self.restore(batch).status_code, 409)

    def test_the_import_of_another_user_is_not_there(self):
        self.crunchyroll(self.key, watched(1, name="Chegada"))
        batch = self.batch()
        self.undo(batch)
        self.browser.force_login(self.other)

        self.assertEqual(self.restore(batch).status_code, 404)
