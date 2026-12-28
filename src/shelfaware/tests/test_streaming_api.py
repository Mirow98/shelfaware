"""The endpoints of "Sincronização". Every title here is invented."""

from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client
from django.utils import timezone

from app.models import TV, Item, Movie, Status
from shelfaware.models import StreamingTitle, StreamingViewing, SyncBatch
from shelfaware.tests.streaming_base import StreamingTestCase

API = "/api/shelfaware/v1/sync"


def day(days_ago):
    # Year first: "01/03" could be either way, and the app would ask which.
    return (timezone.localdate() - timedelta(days=days_ago)).isoformat()


def csv_file(*rows, name="NetflixViewingHistory.csv"):
    lines = "".join(f'"{title}","{when}"\n' for title, when in rows)
    return SimpleUploadedFile(name, f"Title,Date\n{lines}".encode())


class ApiTestCase(StreamingTestCase):
    def setUp(self):
        super().setUp()
        patcher = patch("shelfaware.streaming.processing.reload_calendar")
        patcher.start()
        self.addCleanup(patcher.stop)
        self.catalogue.movie(1, "Filme Raro", year=2001)
        self.catalogue.movie(2, "Retorno", year=1990)
        self.catalogue.movie(3, "Retorno", year=2020)
        self.catalogue.show(10, "Escuro", {1: ["Um", "Dois"]})
        self.client = Client()
        self.client.force_login(self.user)

    def upload(self, *rows, client=None, **data):
        with self.captureOnCommitCallbacks(execute=True):
            return (client or self.client).post(
                f"{API}/files/netflix/",
                {"file": csv_file(*rows), **data},
            )

    def imported(self, *rows):
        batch_id = self.upload(*rows).json()["batch"]["id"]
        return self.batch(batch_id)

    def batch(self, batch_id):
        return self.client.get(f"{API}/batches/{batch_id}/").json()

    def post(self, path, data=None, client=None):
        with self.captureOnCommitCallbacks(execute=True):
            return (client or self.client).post(
                f"{API}/{path}",
                data or {},
                content_type="application/json",
            )


class UploadTests(ApiTestCase):
    def test_a_file_becomes_a_preview(self):
        response = self.upload(("Filme Raro", day(5)), ("Retorno", day(4)))

        self.assertEqual(response.status_code, 201)
        batch = self.batch(response.json()["batch"]["id"])
        self.assertEqual(batch["stage"], "preview")
        self.assertEqual(
            (batch["counts"]["ready"], batch["counts"]["movies"]),
            (1, 1),
        )
        self.assertEqual(batch["counts"]["review"], 1)
        self.assertEqual(batch["progress"], {"done": 2, "total": 2})
        rare = next(t for t in batch["titles"] if t["name"] == "Filme Raro")
        self.assertEqual(
            (rare["matched_title"], rare["matched_year"], rare["ready"]),
            ("Filme Raro", 2001, 1),
        )
        self.assertFalse(Movie.objects.exists())

    def test_the_labels_of_the_file_give_its_language(self):
        self.upload(("Escuro: Temporada 1: Um", day(5)), language="en")

        self.assertEqual(SyncBatch.objects.get().language, "pt-BR")

    def test_without_labels_the_language_of_the_app_is_used(self):
        self.upload(("Filme Raro", day(5)), language="pt-BR")

        self.assertEqual(SyncBatch.objects.get().language, "pt-BR")

    def test_a_wrong_file_stores_nothing(self):
        for content, reason in ((b"PK\x03\x04", "zip"), (b"a,b\n1,2\n", "format")):
            response = self.client.post(
                f"{API}/files/netflix/",
                {"file": SimpleUploadedFile("x", content)},
            )

            self.assertEqual(response.status_code, 400)
            self.assertEqual(response.json(), {"detail": reason})
        self.assertFalse(SyncBatch.objects.exists())

    def test_asks_for_the_order_of_the_dates_and_takes_the_answer(self):
        rows = (("Filme Raro", "03/04/2025"),)

        asked = self.upload(*rows).json()

        self.assertEqual(asked["needs"], "date_order")
        self.assertEqual([one["value"] for one in asked["date_orders"]], ["dmy", "mdy"])
        self.assertFalse(SyncBatch.objects.exists())
        self.upload(*rows, date_order="mdy")
        self.assertEqual(
            StreamingViewing.objects.get().day.isoformat(),
            "2025-03-04",
        )


class ConfirmAndUndoTests(ApiTestCase):
    def test_confirming_records_and_undoing_takes_it_back(self):
        batch = self.imported(("Filme Raro", day(5)))

        confirmed = self.post(f"batches/{batch['id']}/confirm/")

        # The answer comes before the job; the screen follows its progress.
        self.assertEqual(confirmed.json()["stage"], "recording")
        self.assertEqual(self.batch(batch["id"])["stage"], "done")
        self.assertEqual(Movie.objects.count(), 1)
        self.assertEqual(
            self.post(f"batches/{batch['id']}/confirm/").status_code,
            409,
        )

        undone = self.client.delete(f"{API}/batches/{batch['id']}/")

        self.assertEqual(undone.json(), {"kept": 0})
        self.assertFalse(Movie.objects.exists())
        self.assertEqual(self.batch(batch["id"])["stage"], "undone")
        self.assertEqual(
            self.client.delete(f"{API}/batches/{batch['id']}/").status_code,
            409,
        )

    def test_a_date_of_the_preview_is_left_out_and_put_back(self):
        batch = self.imported(("Filme Raro", day(5)), ("Filme Raro", day(40)))
        title = batch["titles"][0]
        self.assertEqual([one["count"] for one in title["days"]], [1, 1])
        asked = {"title": title["id"], "day": title["days"][0]["day"]}
        path = f"batches/{batch['id']}/days/"

        left = self.post(path, asked | {"record": False})

        self.assertEqual(left.status_code, 204)
        first = self.batch(batch["id"])["titles"][0]["days"][0]
        self.assertEqual((first["count"], first["left_out"]), (0, 1))

        self.post(path, asked | {"record": True})
        self.assertEqual(self.batch(batch["id"])["counts"]["ready"], 2)

    def test_the_dates_of_another_user_are_not_found(self):
        batch = self.imported(("Filme Raro", day(5)))
        other = Client()
        other.force_login(get_user_model().objects.create_user(username="other"))
        asked = {"title": batch["titles"][0]["id"], "day": day(5), "record": False}

        response = self.post(f"batches/{batch['id']}/days/", asked, client=other)

        self.assertEqual(response.status_code, 404)

    def test_the_preview_says_which_statuses_will_change(self):
        item = Item.objects.create(
            media_id="10",
            source="tmdb",
            media_type="tv",
            title="Escuro",
            image="none",
        )
        TV.objects.bulk_create(
            [TV(item=item, user=self.user, status=Status.PLANNING.value)],
        )

        batch = self.imported(("Escuro: Temporada 1: Um", day(-0)))

        self.assertEqual(batch["titles"][0]["status_change"], "Planning")

    def test_the_preview_announces_no_status_for_what_is_seen_again(self):
        self.imported(("Escuro: Temporada 1: Um", day(300)))
        batch = StreamingViewing.objects.get().batch
        self.post(f"batches/{batch.pk}/confirm/")

        later = self.imported(("Escuro: Temporada 1: Um", day(1)))

        self.assertEqual(later["counts"]["rewatch"], 1)
        self.assertIsNone(later["titles"][0]["status_change"])


class ReviewTests(ApiTestCase):
    def test_choosing_resolves_every_viewing_of_the_name(self):
        batch = self.imported(("Retorno", day(40)), ("Retorno", day(5)))
        review = self.client.get(f"{API}/review/").json()
        doubt = review["titles"][0]
        self.assertEqual((doubt["name"], doubt["amount"]), ("Retorno", 2))
        self.assertEqual([c["year"] for c in doubt["candidates"]], [1990, 2020])

        answer = self.post(
            f"titles/{doubt['id']}/",
            {"action": "choose", "media_type": "movie", "media_id": "3"},
        )

        self.assertEqual(answer.json()["matched_year"], 2020)
        counts = self.batch(batch["id"])["counts"]
        # The second one is part of what is ready, and counted apart too.
        self.assertEqual((counts["ready"], counts["rewatch"]), (2, 1))
        self.post(f"batches/{batch['id']}/confirm/")
        self.assertEqual(Movie.objects.count(), 2)

    def test_a_discarded_import_leaves_no_doubt_to_answer(self):
        batch = self.imported(("Retorno", day(40)))

        self.client.delete(f"{API}/batches/{batch['id']}/")

        self.assertEqual(self.client.get(f"{API}/review/").json()["titles"], [])
        # Sent again, the file brings the doubt back.
        self.imported(("Retorno", day(40)))
        doubts = self.client.get(f"{API}/review/").json()["titles"]
        self.assertEqual([one["amount"] for one in doubts], [1])

    def test_searching_the_catalogue_tells_titles_of_one_name_apart(self):
        found = self.client.get(f"{API}/search/?media=movie&q=Retorno").json()

        self.assertEqual([one["year"] for one in found["results"]], [1990, 2020])
        self.assertEqual(
            self.client.get(f"{API}/search/?media=game&q=Retorno").status_code,
            400,
        )
        self.catalogue.down = True
        self.assertEqual(
            self.client.get(f"{API}/search/?media=movie&q=Outro").status_code,
            503,
        )

    def test_choosing_an_id_that_does_not_exist_changes_nothing(self):
        self.imported(("Retorno", day(5)))
        title = StreamingTitle.objects.get()
        self.catalogue.down = True

        response = self.post(
            f"titles/{title.pk}/",
            {"action": "choose", "media_type": "movie", "media_id": "999"},
        )

        self.assertEqual(response.status_code, 503)
        title.refresh_from_db()
        self.assertEqual(title.state, "review")

    def test_ignoring_and_bringing_back(self):
        self.imported(("Retorno", day(5)))
        title = StreamingTitle.objects.get()

        self.post(f"titles/{title.pk}/", {"action": "ignore"})
        ignored = self.client.get(f"{API}/review/").json()["ignored"]
        self.assertEqual([one["name"] for one in ignored], ["Retorno"])

        self.post(f"titles/{title.pk}/", {"action": "restore"})
        self.assertEqual(
            len(self.client.get(f"{API}/review/").json()["titles"]),
            1,
        )

    def test_saying_which_episode_it_was(self):
        self.imported(("Escuro: Temporada 1: Nome Trocado", day(5)))
        found = self.client.get(f"{API}/review/").json()["episodes"][0]
        viewing = found["viewings"][0]
        self.assertEqual(viewing["episode_name"], "Nome Trocado")

        self.post(
            "viewings/",
            {"action": "episode", "ids": [viewing["id"]], "season": 1, "episode": 2},
        )

        self.assertEqual(self.client.get(f"{API}/review/").json()["episodes"], [])
        self.assertEqual(StreamingViewing.objects.get().state, "ready")

    def test_answers_that_miss_something_are_refused(self):
        title_id = 1
        self.assertEqual(
            self.post("viewings/", {"action": "episode"}).status_code,
            400,
        )
        self.imported(("Retorno", day(5)))
        title_id = StreamingTitle.objects.get().pk
        self.assertEqual(
            self.post(f"titles/{title_id}/", {"action": "choose"}).status_code,
            400,
        )


class BatchReviewTests(ApiTestCase):
    """The doubts of one import (spec 0025)."""

    def review(self, batch_id):
        return self.client.get(f"{API}/batches/{batch_id}/review/").json()

    def test_only_what_that_import_waits_for(self):
        first = self.imported(("Retorno", day(40)))
        second = self.imported(("Escuro: Temporada 1: Nome Trocado", day(5)))

        one, other = self.review(first["id"]), self.review(second["id"])

        self.assertEqual(
            ([t["name"] for t in one["titles"]], one["episodes"]),
            (["Retorno"], []),
        )
        self.assertEqual(other["titles"], [])
        self.assertEqual([t["name"] for t in other["episodes"]], ["Escuro"])
        self.assertEqual((first["doubts"], second["doubts"]), (1, 1))

    def test_one_title_in_two_imports_is_answered_once(self):
        first = self.imported(("Retorno", day(40)))
        second = self.imported(("Retorno", day(5)))

        [doubt] = self.review(second["id"])["titles"]
        # Counted with what both brought.
        self.assertEqual(doubt["amount"], 2)
        self.assertEqual(self.batch(first["id"])["doubts"], 1)
        self.post(
            f"titles/{doubt['id']}/",
            {"action": "choose", "media_type": "movie", "media_id": "3"},
        )

        for batch in (first, second):
            self.assertEqual(self.batch(batch["id"])["doubts"], 0)
            self.assertEqual(self.review(batch["id"])["titles"], [])

    def test_an_old_import_with_doubts_is_still_listed(self):
        old = self.imported(("Retorno", day(40)))
        self.post(f"batches/{old['id']}/confirm/")
        new = self.imported(("Filme Raro", day(5)))
        self.post(f"batches/{new['id']}/confirm/")

        listed = self.client.get(f"{API}/batches/?limit=1").json()

        self.assertEqual(
            [one["id"] for one in listed["results"]],
            [new["id"], old["id"]],
        )
        self.assertFalse(listed["more"])

    def test_nobody_reads_the_doubts_of_another(self):
        batch = self.imported(("Retorno", day(5)))
        stranger = Client()
        stranger.force_login(self.other)

        response = stranger.get(f"{API}/batches/{batch['id']}/review/")

        self.assertEqual(response.status_code, 404)


class OwnershipTests(ApiTestCase):
    def test_nobody_sees_or_touches_what_is_of_another(self):
        batch = self.imported(("Filme Raro", day(5)), ("Retorno", day(4)))
        title = StreamingTitle.objects.get(name="Retorno")
        stranger = Client()
        stranger.force_login(self.other)
        url = f"{API}/batches/{batch['id']}/"

        self.assertEqual(
            stranger.get(f"{API}/batches/").json(),
            {"results": [], "more": False},
        )
        self.assertEqual(stranger.get(url).status_code, 404)
        self.assertEqual(stranger.delete(url).status_code, 404)
        self.assertEqual(
            self.post(f"batches/{batch['id']}/confirm/", client=stranger).status_code,
            404,
        )
        self.assertEqual(
            self.post(
                f"titles/{title.pk}/",
                {"action": "ignore"},
                client=stranger,
            ).status_code,
            404,
        )
        self.assertEqual(stranger.get(f"{API}/review/").json()["titles"], [])
        ids = list(StreamingViewing.objects.values_list("pk", flat=True))
        self.post("viewings/", {"action": "skip", "ids": ids}, client=stranger)
        stranger.delete(f"{API}/data/")

        self.assertEqual(StreamingViewing.objects.count(), 2)
        self.assertEqual(self.batch(batch["id"])["counts"]["ready"], 1)

    def test_logged_out_gets_an_error_and_not_the_login_page(self):
        for path in ("batches/", "review/"):
            self.assertIn(Client().get(f"{API}/{path}").status_code, (401, 403))

    def test_erasing_keeps_the_library(self):
        batch = self.imported(("Filme Raro", day(5)))
        self.post(f"batches/{batch['id']}/confirm/")

        self.assertEqual(self.client.delete(f"{API}/data/").status_code, 204)

        self.assertFalse(SyncBatch.objects.exists())
        self.assertFalse(StreamingTitle.objects.exists())
        self.assertEqual(Movie.objects.count(), 1)
