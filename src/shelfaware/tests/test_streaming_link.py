"""The addresses of the extension: connecting, receiving in parts, the states.

Every title here is invented.
"""

import re
from datetime import timedelta
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client
from django.urls import get_resolver
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from app.models import Movie
from shelfaware.models import (
    ExtensionLink,
    ServiceState,
    StreamingTitle,
    StreamingViewing,
    SyncBatch,
)
from shelfaware.tasks import resume_streaming_imports
from shelfaware.tests.streaming_base import StreamingTestCase

API = "/api/shelfaware/v1/sync"
STATE = StreamingViewing.State
BATCH = SyncBatch.State
# The routes the key is for.
OF_THE_KEY = ("/sync/pair/", "/sync/services/", "/sync/viewings/batch/")


def ago(days, hour=21):
    day = timezone.localdate() - timedelta(days=days)
    return f"{day.isoformat()}T{hour:02}:00:00-03:00"


def movie(title="Filme Raro", days=10, external_id="900", **more):
    return {
        "kind": "movie",
        "title": title,
        "watched_at": ago(days),
        "external_id": external_id,
        **more,
    }


def episode(number, days=10, **more):
    return {
        "kind": "episode",
        "title": "Escuro",
        "watched_at": ago(days),
        "external_id": f"80{number}",
        "external_series_id": "800",
        "season": 1,
        "episode": number,
        "season_size": 3,
        **more,
    }


def api_routes(patterns=None, prefix="/"):
    """Return every address of the own API, with 1 where an id goes."""
    for pattern in patterns or get_resolver().url_patterns:
        route = prefix + str(pattern.pattern)
        if hasattr(pattern, "url_patterns"):
            yield from api_routes(pattern.url_patterns, route)
        elif route.startswith("/api/shelfaware/"):
            yield re.sub(r"<[^>]+>", "1", route)


class LinkTestCase(StreamingTestCase):
    def setUp(self):
        super().setUp()
        patcher = patch("shelfaware.streaming.processing.reload_calendar")
        patcher.start()
        self.addCleanup(patcher.stop)
        self.catalogue.movie(1, "Filme Raro", year=2001)
        self.catalogue.movie(2, "Outro Filme", year=2002)
        self.catalogue.show(10, "Escuro", {1: ["Um", "Dois", "Três"]})
        # The logged-in page, and the extension, which has no session.
        self.browser = Client()
        self.browser.force_login(self.user)
        self.extension = Client()

    def code(self, browser=None):
        return (browser or self.browser).post(f"{API}/links/").json()["code"]

    def pair(self, code, name="Firefox", **extra):
        return self.extension.post(
            f"{API}/pair/",
            {"code": code, "name": name},
            content_type="application/json",
            **extra,
        )

    def connect(self, browser=None):
        return self.pair(self.code(browser)).json()["key"]

    def call(self, method, path, key, data=None):
        with self.captureOnCommitCallbacks(execute=True):
            return getattr(self.extension, method)(
                f"{API}/{path}",
                data,
                content_type="application/json",
                headers={"Authorization": f"Bearer {key}"},
            )

    def send(self, key, *viewings, last=True, sync_id="s1", **more):
        part = {
            "format": 1,
            "sync_id": sync_id,
            "service": "netflix",
            "profile": "p1",
            "language": "pt-BR",
            "last": last,
            "viewings": list(viewings),
            **more,
        }
        return self.call("post", "viewings/batch/", key, part)

    def stopped(self, key, profile="p1"):
        answer = self.call("get", "services/netflix/", key, {"profile": profile})
        found = answer.json()["last_viewing_at"]
        return found and parse_datetime(found)

    def confirm(self, batch):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.browser.post(f"{API}/batches/{batch.pk}/confirm/")
        self.assertEqual(response.status_code, 200)

    def undo(self, batch):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.browser.delete(f"{API}/batches/{batch.pk}/")
        self.assertEqual(response.status_code, 200)

    def quiet(self, minutes=11):
        """Let time pass with no part arriving, and run the periodic job."""
        before = timezone.now() - timedelta(minutes=minutes)
        SyncBatch.objects.update(updated_at=before)
        with self.captureOnCommitCallbacks(execute=True):
            resume_streaming_imports()

    def states(self, batch):
        return list(batch.viewings.values_list("state", flat=True))


class PairingTests(LinkTestCase):
    def test_a_code_becomes_a_key_once(self):
        asked = self.browser.post(f"{API}/links/")

        self.assertEqual(asked.status_code, 201)
        lasts = parse_datetime(asked.json()["expires_at"]) - timezone.now()
        self.assertAlmostEqual(lasts.total_seconds(), 600, delta=30)
        first = self.pair(asked.json()["code"], name="Firefox de casa")
        self.assertEqual(first.status_code, 201)
        self.assertTrue(first.json()["key"])
        self.assertEqual(self.pair(asked.json()["code"]).status_code, 400)
        listed = self.browser.get(f"{API}/links/").json()["results"]
        self.assertEqual([one["name"] for one in listed], ["Firefox de casa"])

    def test_wrong_used_and_expired_codes_get_the_same_answer(self):
        used = self.code()
        self.pair(used)
        expired = self.code()
        ExtensionLink.objects.filter(key_digest="").update(
            code_expires_at=timezone.now() - timedelta(seconds=1),
        )

        answers = [self.pair(one) for one in ("AAAAAAAAAA", used, expired, "-")]

        self.assertEqual({a.status_code for a in answers}, {400})
        self.assertEqual({a.content for a in answers}, {b'{"detail":"invalid_code"}'})

    def test_a_code_not_used_stops_working_when_another_is_asked(self):
        old = self.code()
        new = self.code()

        self.assertEqual(self.pair(old).status_code, 400)
        self.assertEqual(self.pair(new).status_code, 201)

    def test_the_code_may_be_typed_in_lowercase_with_a_dash(self):
        code = self.code().lower()

        response = self.pair(f"{code[:5]}-{code[5:]} ")

        self.assertEqual(response.status_code, 201)

    def test_attempts_are_limited_per_address(self):
        for _ in range(10):
            self.assertEqual(self.pair("AAAAAAAAAA").status_code, 400)

        self.assertEqual(self.pair("AAAAAAAAAA").status_code, 429)
        # Behind the proxy of the image, the last address is the real one.
        forged = self.pair("AAAAAAAAAA", HTTP_X_FORWARDED_FOR="9.9.9.9, 127.0.0.1")
        self.assertEqual(forged.status_code, 429)
        elsewhere = self.pair("AAAAAAAAAA", HTTP_X_FORWARDED_FOR="10.0.0.7")
        self.assertEqual(elsewhere.status_code, 400)

    def test_neither_the_code_nor_the_key_is_kept(self):
        code = self.code()
        waiting = str(ExtensionLink.objects.values().get())
        key = self.pair(code).json()["key"]
        connected = str(ExtensionLink.objects.values().get())

        self.assertNotIn(code, waiting)
        self.assertNotIn(key, connected)

    def test_disconnecting_stops_the_key_and_keeps_what_was_sent(self):
        key = self.connect()
        self.send(key, movie())
        link = self.browser.get(f"{API}/links/").json()["results"][0]["id"]

        response = self.browser.delete(f"{API}/links/{link}/")

        self.assertEqual(response.status_code, 204)
        self.assertEqual(self.send(key, movie()).status_code, 401)
        self.assertEqual(SyncBatch.objects.get().viewings.count(), 1)

    def test_the_extension_can_disconnect_itself(self):
        key = self.connect()

        self.assertEqual(self.call("delete", "pair/", key).status_code, 204)

        self.assertEqual(self.call("delete", "pair/", key).status_code, 401)
        self.assertFalse(ExtensionLink.objects.exists())

    def test_the_key_of_a_disabled_account_does_not_work(self):
        key = self.connect()
        code = self.code()
        self.user.is_active = False
        self.user.save()

        self.assertEqual(self.send(key, movie()).status_code, 401)
        self.assertEqual(self.pair(code).status_code, 400)

    def test_users_see_and_remove_only_their_connections(self):
        key = self.connect()
        self.send(key, movie())
        other = Client()
        other.force_login(self.other)

        self.assertEqual(other.get(f"{API}/links/").json()["results"], [])
        mine = ExtensionLink.objects.get().pk
        self.assertEqual(other.delete(f"{API}/links/{mine}/").status_code, 404)
        theirs = self.connect(other)
        self.assertIsNone(self.stopped(theirs))

    def test_the_key_opens_nothing_else(self):
        key = self.connect()
        routes = [r for r in api_routes() if not any(p in r for p in OF_THE_KEY)]
        self.assertIn(f"{API}/links/", routes)
        self.assertIn("/api/shelfaware/v1/me/", routes)

        for route in routes:
            for method in ("get", "post", "put", "patch", "delete"):
                with self.subTest(route=route, method=method):
                    answers = [
                        getattr(Client(), method)(route, headers=headers)
                        for headers in ({}, {"Authorization": f"Bearer {key}"})
                    ]
                    # The key changes nothing: the answer is that to a stranger.
                    self.assertEqual(answers[0].status_code, answers[1].status_code)
        page = Client().get("/", headers={"Authorization": f"Bearer {key}"})
        self.assertEqual(page.status_code, 302)

    def test_a_key_is_refused_with_401(self):
        for header in ("Bearer nothing", "Bearer", "Bearer a b"):
            with self.subTest(header=header):
                response = self.extension.get(
                    f"{API}/services/netflix/",
                    headers={"Authorization": header},
                )
                self.assertEqual(response.status_code, 401)
        self.assertEqual(
            self.extension.get(f"{API}/services/netflix/").status_code,
            401,
        )


class PartTests(LinkTestCase):
    def test_parts_form_one_import_recognised_when_the_sync_ends(self):
        key = self.connect()

        first = self.send(key, movie(), last=False)
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.json(), {"new": 1, "repeated": 0, "refused": []})
        batch = SyncBatch.objects.get()
        self.assertEqual(
            (batch.state, batch.language, batch.origin),
            (BATCH.RECEIVING, "pt-BR", "extension"),
        )
        self.assertEqual(self.states(batch), [STATE.PENDING])

        self.send(key, episode(1))

        batch = SyncBatch.objects.get()
        self.assertEqual(batch.state, BATCH.PREVIEW)
        self.assertEqual(self.states(batch), [STATE.READY, STATE.READY])
        self.assertFalse(Movie.objects.exists())

    def test_the_same_part_twice_changes_nothing(self):
        key = self.connect()
        self.send(key, movie(), episode(1), last=False)

        again = self.send(key, movie(), episode(1), last=False)

        self.assertEqual(again.json(), {"new": 0, "repeated": 2, "refused": []})
        batch = SyncBatch.objects.get()
        self.assertEqual((batch.viewings.count(), batch.repeated), (2, 0))

    def test_the_last_part_twice_changes_nothing(self):
        key = self.connect()
        self.send(key, movie())
        before = list(StreamingViewing.objects.values("pk", "state"))

        self.send(key, movie())

        self.assertEqual(SyncBatch.objects.count(), 1)
        self.assertEqual(SyncBatch.objects.get().state, BATCH.PREVIEW)
        self.assertEqual(list(StreamingViewing.objects.values("pk", "state")), before)

    def test_bad_items_are_refused_by_position_and_the_rest_accepted(self):
        key = self.connect()

        response = self.send(
            key,
            {"kind": "movie", "title": "Sem data"},
            movie(),
            "not a viewing",
            movie("Outro Filme", external_id="901", kind=["movie"]),
            movie("Outro Filme", external_id="901", cookie="x"),
            movie({"a": 1}),
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["refused"], [0, 2, 3, 4, 5])
        self.assertEqual(response.json()["new"], 1)
        self.assertEqual(SyncBatch.objects.get().invalid, 5)
        self.assertEqual(StreamingTitle.objects.get().name, "Filme Raro")

    def test_what_cannot_be_kept_does_not_stop_the_part(self):
        key = self.connect()

        response = self.send(
            key,
            movie("Meio emoji \ud83d"),
            movie("Nulo \0"),
            movie("Outro Filme", external_id="9\ud83d"),
            movie("Outro Filme", watched_at="0001-01-01T00:00:00+14:00"),
            movie("Outro Filme", watched_at="9999-12-31T23:59:59-14:00"),
            movie("Emoji inteiro 😀"),
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["refused"], [0, 1, 2, 3, 4])
        self.assertEqual(StreamingTitle.objects.get().name, "Emoji inteiro 😀")

    def test_a_part_with_a_field_of_its_own_unknown_is_refused(self):
        key = self.connect()

        response = self.send(key, movie(), password="x")  # noqa: S106

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {"detail": "unknown_field"})
        self.assertFalse(SyncBatch.objects.exists())

    def test_a_format_no_longer_accepted_is_said_so(self):
        key = self.connect()

        response = self.send(key, movie(), format=2, something_new=True)

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {"detail": "unsupported_format"})

    def test_what_a_part_may_not_be(self):
        key = self.connect()
        for wrong in (
            {"viewings": [movie()] * 201},
            {"sync_id": "no spaces allowed"},
            {"service": "Netflix!"},
        ):
            with self.subTest(wrong=list(wrong)):
                part = {
                    "format": 1,
                    "sync_id": "s1",
                    "service": "netflix",
                    "viewings": [],
                    **wrong,
                }
                answer = self.call("post", "viewings/batch/", key, part)
                self.assertEqual(answer.status_code, 400)
        self.assertFalse(SyncBatch.objects.exists())

    def test_a_sync_never_ended_is_taken_after_ten_quiet_minutes(self):
        key = self.connect()
        self.send(key, movie(), last=False)

        self.quiet(minutes=6)
        self.assertEqual(SyncBatch.objects.get().state, BATCH.RECEIVING)
        self.quiet(minutes=11)

        self.assertEqual(SyncBatch.objects.get().state, BATCH.PREVIEW)

    def test_a_part_after_the_quiet_joins_the_same_import(self):
        key = self.connect()
        self.send(key, movie(), last=False)
        self.quiet()

        self.send(key, episode(1))

        batch = SyncBatch.objects.get()
        self.assertEqual((batch.state, batch.viewings.count()), (BATCH.PREVIEW, 2))

    def test_a_sync_with_nothing_new_leaves_no_import(self):
        key = self.connect()
        self.send(key, movie())
        self.confirm(SyncBatch.objects.get())

        answer = self.send(key, movie(), sync_id="s2")
        self.send(key, sync_id="s3")

        self.assertEqual(answer.json(), {"new": 0, "repeated": 1, "refused": []})
        self.assertEqual(SyncBatch.objects.count(), 1)

    def test_after_the_first_import_the_next_ones_are_recorded_at_once(self):
        key = self.connect()
        self.send(key, movie())
        self.confirm(SyncBatch.objects.get())

        self.send(key, movie("Outro Filme", days=1, external_id="901"), sync_id="s2")

        later = SyncBatch.objects.get(sync_id="s2")
        self.assertEqual(later.state, BATCH.DONE)
        self.assertEqual(Movie.objects.filter(user=self.user).count(), 2)


class StoppedTests(LinkTestCase):
    def test_nothing_was_sent_yet(self):
        self.assertIsNone(self.stopped(self.connect()))

    def test_the_latest_viewing_of_the_syncs_that_ended(self):
        key = self.connect()
        self.send(key, movie(days=3), last=False)
        self.assertIsNone(self.stopped(key))

        self.send(key, movie("Outro Filme", days=20, external_id="901"))

        self.assertEqual(self.stopped(key), parse_datetime(ago(3)))
        self.assertIsNone(self.stopped(key, profile="p2"))

    def test_an_older_sync_does_not_move_it_back(self):
        key = self.connect()
        self.send(key, movie(days=3))

        self.send(key, movie("Outro Filme", days=20, external_id="901"), sync_id="s2")

        self.assertEqual(self.stopped(key), parse_datetime(ago(3)))

    def test_a_sync_cut_in_the_middle_is_read_again(self):
        key = self.connect()
        self.send(key, movie(), last=False)

        self.quiet()

        self.assertIsNone(self.stopped(key))

    def test_viewings_of_a_file_do_not_count(self):
        batch = SyncBatch.objects.create(
            user=self.user,
            service="netflix",
            origin="file",
        )
        title = StreamingTitle.objects.create(
            user=self.user,
            service="netflix",
            name="Filme Raro",
            key="filme raro",
            kind="movie",
        )
        StreamingViewing.objects.create(
            batch=batch,
            title=title,
            watched_at=timezone.now(),
            day=timezone.localdate(),
        )

        self.assertIsNone(self.stopped(self.connect()))


class UndoneTests(LinkTestCase):
    def imported(self, key, *viewings, sync_id="s1"):
        """Send a first sync and confirm it."""
        self.send(key, *viewings, sync_id=sync_id)
        batch = SyncBatch.objects.get(sync_id=sync_id)
        self.confirm(batch)
        return batch

    def test_what_was_undone_does_not_come_back_with_the_next_sync(self):
        key = self.connect()
        batch = self.imported(key, movie(), episode(1))
        self.undo(batch)
        self.assertFalse(Movie.objects.exists())

        answer = self.send(key, movie(), episode(1), sync_id="s2")

        self.assertEqual(answer.json(), {"new": 0, "repeated": 2, "refused": []})
        self.assertFalse(Movie.objects.exists())
        shown = self.browser.get(f"{API}/batches/{batch.pk}/").json()
        self.assertEqual((shown["counts"]["total"], shown["titles"]), (0, []))

    def test_an_undone_first_import_makes_the_next_one_wait_again(self):
        key = self.connect()
        self.undo(self.imported(key, movie()))

        self.send(key, movie("Outro Filme", external_id="901"), sync_id="s2")

        self.assertEqual(SyncBatch.objects.get(sync_id="s2").state, BATCH.PREVIEW)
        self.assertFalse(Movie.objects.exists())

    def test_what_was_unfinished_may_still_be_finished(self):
        key = self.connect()
        batch = self.imported(key, movie(progress=20))
        self.undo(batch)

        self.send(key, movie(progress=95), sync_id="s2")

        self.assertEqual(
            list(StreamingViewing.objects.values_list("state", flat=True)),
            [STATE.READY],
        )

    def test_parts_that_arrive_after_the_undo_are_undone_too(self):
        key = self.connect()
        self.send(key, movie(), last=False)
        self.undo(SyncBatch.objects.get())

        self.send(key, episode(1))

        batch = SyncBatch.objects.get()
        self.assertEqual(batch.state, BATCH.UNDONE)
        self.assertEqual(self.states(batch), [STATE.UNDONE, STATE.UNDONE])
        self.assertEqual(self.stopped(key), parse_datetime(ago(10)))

    def test_an_undone_sync_leaves_nothing_pending(self):
        key = self.connect()
        self.imported(key, movie(progress=20))
        self.send(key, last=False, sync_id="s2")
        SyncBatch.objects.create(
            user=self.user,
            service="netflix",
            origin="extension",
            state=BATCH.UNDONE,
            link=ExtensionLink.objects.get(),
            sync_id="s3",
        )

        self.send(key, movie(progress=95), sync_id="s3")

        self.assertEqual(
            list(StreamingViewing.objects.values_list("state", flat=True)),
            [STATE.UNDONE],
        )

    def test_answering_about_the_title_does_not_bring_them_back(self):
        key = self.connect()
        batch = self.imported(key, movie())
        self.undo(batch)
        title = StreamingTitle.objects.get()

        for action in ("ignore", "restore"):
            with self.captureOnCommitCallbacks(execute=True):
                self.browser.post(
                    f"{API}/titles/{title.pk}/",
                    {"action": action},
                    content_type="application/json",
                )
        with self.captureOnCommitCallbacks(execute=True):
            self.browser.post(
                f"{API}/titles/{title.pk}/",
                {"action": "choose", "media_type": "movie", "media_id": "2"},
                content_type="application/json",
            )

        self.assertEqual(self.states(batch), [STATE.UNDONE])
        self.assertFalse(Movie.objects.exists())

    def test_the_file_brings_back_what_was_undone(self):
        key = self.connect()
        self.undo(self.imported(key, movie()))
        day = timezone.localdate() - timedelta(days=10)
        sent = f'Title,Date\n"Filme Raro","{day.strftime("%d/%m/%Y")}"\n'

        with self.captureOnCommitCallbacks(execute=True):
            answer = self.browser.post(
                f"{API}/files/netflix/",
                {"file": SimpleUploadedFile("history.csv", sent.encode())},
            )

        batch = answer.json()["batch"]
        self.assertEqual(batch["repeated"], 0)
        self.confirm(SyncBatch.objects.get(pk=batch["id"]))
        self.assertEqual(Movie.objects.filter(user=self.user).count(), 1)

    def test_the_first_sync_waits_even_after_a_file_was_imported(self):
        SyncBatch.objects.create(
            user=self.user,
            service="netflix",
            origin="file",
            state=BATCH.DONE,
            confirmed_at=timezone.now(),
        )

        self.send(self.connect(), movie())

        self.assertEqual(SyncBatch.objects.get(sync_id="s1").state, BATCH.PREVIEW)


class StateTests(LinkTestCase):
    def listed(self):
        return self.browser.get(f"{API}/links/").json()["results"][0]

    def report(self, key, state, profile="p1"):
        return self.call(
            "put",
            "services/netflix/",
            key,
            {"state": state, "profile": profile},
        )

    def test_what_the_extension_says_shows_in_the_list(self):
        key = self.connect()

        self.assertEqual(self.report(key, "needs_login").status_code, 204)

        link = self.listed()
        self.assertIsNotNone(link["last_used_at"])
        one = link["services"][0]
        self.assertEqual(
            (one["service"], one["profile"], one["state"], one["last_viewing_at"]),
            ("netflix", "p1", "needs_login", None),
        )

    def test_a_sync_that_ends_is_up_to_date(self):
        key = self.connect()
        self.report(key, "needs_login")

        self.send(key, movie())

        self.assertEqual(self.listed()["services"][0]["state"], "ok")
        self.assertEqual(ServiceState.objects.count(), 1)

    def test_only_the_known_states(self):
        key = self.connect()

        self.assertEqual(self.report(key, "asleep").status_code, 400)
        self.assertEqual(
            self.call("put", "services/no way/", key, {"state": "ok"}).status_code,
            404,
        )
