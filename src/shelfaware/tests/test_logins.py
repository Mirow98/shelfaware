"""Spec 0018, part C: the logins of Trakt, SIMKL and AniList, back to the app.

No service is called: the exchange of the code for a token is replaced, and the
credentials are made up.
"""

from contextlib import contextmanager
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from django.test import override_settings
from django.urls import resolve, reverse
from django_celery_beat.models import PeriodicTask

from integrations import tasks
from integrations.imports.helpers import decrypt
from shelfaware import logins
from shelfaware.tests.base import LibraryTestCase

URL = "/api/shelfaware/v1/sync/imports/"
LOGIN_URL = f"{URL}login/"
CREDENTIALS = {
    "TRAKT_API": "trakt-id",
    "TRAKT_API_SECRET": "trakt-secret",
    "SIMKL_ID": "simkl-id",
    "SIMKL_SECRET": "simkl-secret",
    "ANILIST_ID": "anilist-id",
    "ANILIST_SECRET": "anilist-secret",
}
# Each service: the page of the login, the exchange that is replaced, what it
# answers, the task and the name of the token in that answer.
SERVICES = {
    "trakt": (
        "https://trakt.tv/oauth/authorize",
        "integrations.imports.trakt.handle_oauth_callback",
        {"refresh_token": "made-up-token", "username": "nobody"},
        tasks.import_trakt,
    ),
    "simkl": (
        "https://simkl.com/oauth/authorize",
        "integrations.imports.simkl.get_token",
        {"access_token": "made-up-token", "username": "nobody"},
        tasks.import_simkl,
    ),
    "anilist": (
        "https://anilist.co/api/v2/oauth/authorize",
        "integrations.imports.anilist.get_token",
        {"access_token": "made-up-token", "username": "nobody"},
        tasks.import_anilist,
    ),
}


@override_settings(**CREDENTIALS)
class LoginTestCase(LibraryTestCase):
    """A logged-in user on an instance with the three applications."""

    def setUp(self):
        super().setUp()
        self.client.force_login(self.user)

    def start(self, service, **fields):
        data = {
            "service": service,
            "mode": "new",
            "frequency": "once",
            "time": "03:30",
            **fields,
        }
        return self.client.post(LOGIN_URL, data)

    def state(self, response):
        [state] = parse_qs(urlsplit(response.json()["url"]).query)["state"]
        return state

    @contextmanager
    def faked(self, service, **exchange):
        """Replace the exchange of the code and the task of the service."""
        _, target, answer, task = SERVICES[service]
        exchange.setdefault("return_value", answer)
        with (
            patch(target, **exchange) as token,
            patch.object(task, "delay") as delay,
        ):
            yield token, delay

    def back(self, service, query):
        path = reverse(logins.LOGINS[service].finish)
        return self.client.get(path, query)

    def assert_returns(self, response, service, outcome):
        self.assertRedirects(
            response,
            f"/app/sincronizacao?login={outcome}&from={service}",
            fetch_redirect_response=False,
        )


class StartTests(LoginTestCase):
    """Where the browser is sent."""

    def test_to_the_service_with_the_registered_address(self):
        for service, (page, *_) in SERVICES.items():
            with self.subTest(service=service):
                response = self.start(service)

                self.assertEqual(response.status_code, 200)
                url = response.json()["url"]
                self.assertTrue(url.startswith(f"{page}?"))
                query = parse_qs(urlsplit(url).query)
                self.assertEqual(query["client_id"], [f"{service}-id"])
                self.assertEqual(
                    query["redirect_uri"],
                    [f"http://testserver{reverse(logins.LOGINS[service].finish)}"],
                )

    def test_the_instance_says_what_it_can(self):
        with override_settings(TRAKT_API_SECRET="", ANILIST_ID=""):
            listed = self.client.get(URL).json()["logins"]
            refused = self.start("trakt")

        self.assertEqual(
            {one["service"]: one["ready"] for one in listed},
            {"trakt": False, "simkl": True, "anilist": False},
        )
        self.assertEqual(
            listed[0]["callback"],
            "http://testserver/import/trakt/private",
        )
        self.assertEqual(refused.status_code, 400)
        self.assertEqual(refused.json(), {"reason": "not_set_up"})

    def test_what_is_missing(self):
        self.assertEqual(self.start("trakt", time="").json(), {"reason": "time"})
        self.assertEqual(self.start("kitsu").json(), {"reason": "other"})

    def test_only_a_logged_in_user(self):
        self.client.logout()

        self.assertEqual(self.start("trakt").status_code, 403)


class ReturnTests(LoginTestCase):
    """Where the browser comes back to."""

    def test_the_addresses_are_still_yamtracks_and_answer_here(self):
        for service, login in logins.LOGINS.items():
            found = resolve(reverse(login.finish))
            self.assertEqual(found.func.__module__, "shelfaware.logins", service)

    def test_once_queues_the_import_and_returns_to_the_app(self):
        for service in SERVICES:
            with self.subTest(service=service):
                state = self.state(self.start(service, mode="overwrite"))
                with self.faked(service) as (_, delay):
                    response = self.back(service, {"code": "c", "state": state})

                self.assert_returns(response, service, "queued")
                kwargs = delay.call_args.kwargs
                self.assertEqual(kwargs["mode"], "overwrite")
                self.assertEqual(kwargs["user_id"], self.user.id)
                self.assertEqual(decrypt(kwargs["token"]), "made-up-token")

    def test_scheduled_listed_and_removed(self):
        for service in SERVICES:
            with self.subTest(service=service):
                state = self.state(self.start(service, frequency="daily"))
                with self.faked(service):
                    response = self.back(service, {"code": "c", "state": state})

                self.assert_returns(response, service, "scheduled")
                listed = self.client.get(URL).content.decode()
                [found] = self.client.get(URL).json()["schedules"]
                self.assertEqual(found["source"], service)
                self.assertEqual(found["user"], "nobody")
                # The token stays in the server, encrypted or not.
                self.assertNotIn("token", listed)
                url = f"{URL}schedules/{found['id']}/"
                self.assertEqual(self.client.delete(url).status_code, 204)

    def test_the_same_schedule_again(self):
        for outcome in ("scheduled", "duplicate"):
            state = self.state(self.start("simkl", frequency="daily"))
            with self.faked("simkl"):
                response = self.back("simkl", {"code": "c", "state": state})

            self.assert_returns(response, "simkl", outcome)
        found = PeriodicTask.objects.filter(task=tasks.import_simkl.name)
        self.assertEqual(found.count(), 1)

    def test_refused_on_the_service(self):
        state = self.state(self.start("anilist"))
        with self.faked("anilist") as (token, delay):
            response = self.back(
                "anilist",
                {"error": "access_denied", "state": state},
            )

        self.assert_returns(response, "anilist", "failed")
        token.assert_not_called()
        delay.assert_not_called()

    def test_the_exchange_fails_and_the_code_is_not_written_down(self):
        state = self.state(self.start("trakt"))
        error = RuntimeError("POST with code=secret-code failed")
        with (
            self.faked("trakt", side_effect=error),
            self.assertLogs("shelfaware.logins", "WARNING") as written,
        ):
            response = self.back("trakt", {"code": "secret-code", "state": state})

        self.assert_returns(response, "trakt", "failed")
        self.assertNotIn("secret-code", "".join(written.output))

    def test_a_login_started_on_yamtracks_page_stays_there(self):
        response = self.client.post(
            reverse("simkl_oauth"),
            {"mode": "new", "frequency": "once", "time": "03:30"},
        )
        [state] = parse_qs(urlsplit(response.url).query)["state"]

        with self.faked("simkl") as (_, delay):
            back = self.back("simkl", {"code": "c", "state": state})

        self.assertRedirects(
            back,
            reverse("import_data"),
            fetch_redirect_response=False,
        )
        delay.assert_called_once()
