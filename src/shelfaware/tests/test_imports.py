"""Spec 0018, part B: Yamtrack's imports asked from the app.

No service is called: the task is replaced, and what it would receive is checked.
"""

import importlib
import inspect
import json
import pickle
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import patch

from django.apps import apps
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.utils import timezone
from django_celery_beat.models import CrontabSchedule, PeriodicTask
from django_celery_results.models import TaskResult
from kombu.exceptions import OperationalError

from app.signals import create_task_result_on_publish
from integrations import tasks
from shelfaware import import_history
from shelfaware.api import imports
from shelfaware.models import ImportRecord
from shelfaware.tests.base import LibraryTestCase

URL = "/api/shelfaware/v1/sync/imports/"

# The names Yamtrack gives its tasks: a new version that changes one fails here.
TASKS = {
    "trakt": "Import from Trakt",
    "myanimelist": "Import from MyAnimeList",
    "anilist": "Import from AniList",
    "kitsu": "Import from Kitsu",
    "yamtrack": "Import from Yamtrack",
    "hltb": "Import from HowLongToBeat",
    "imdb": "Import from IMDB",
    "goodreads": "Import from GoodReads",
}


def upload(name="export.csv", content=b"a,b\n1,2\n"):
    """Make a file as a browser sends it."""
    return SimpleUploadedFile(name, content, content_type="text/csv")


class ImportTestCase(LibraryTestCase):
    """A logged-in user and tasks that only keep what they were given."""

    def setUp(self):
        super().setUp()
        self.client.force_login(self.user)

    def ask(self, service, **fields):
        data = {"service": service, "mode": "new", **fields}
        # Celery writes the arguments down while the request is still open.
        self.sent = []
        with patch.object(
            imports.SERVICES[service][0],
            "delay",
            side_effect=lambda **kwargs: self.sent.append(pickle.dumps(kwargs)),
        ) as delay:
            response = self.client.post(URL, data)
        return response, delay

    def schedule(self, **fields):
        data = {
            "service": "kitsu",
            "user": "nobody",
            "mode": "new",
            "frequency": "daily",
            "time": "03:30",
            **fields,
        }
        return self.client.post(URL, data)


class OnceTests(ImportTestCase):
    """What goes to the queue."""

    def test_the_tasks_are_yamtracks(self):
        names = {service: task.name for service, (task, _) in imports.SERVICES.items()}

        self.assertEqual(names, TASKS)

    def test_by_user_name(self):
        for service in sorted(imports.BY_USER):
            with self.subTest(service=service):
                response, delay = self.ask(service, user=" nobody ")

                self.assertEqual(response.status_code, 202)
                self.assertEqual(response.json(), {"outcome": "queued"})
                kwargs = delay.call_args.kwargs
                self.assertEqual(
                    kwargs,
                    {"username": "nobody", "user_id": self.user.id, "mode": "new"},
                )
                inspect.signature(imports.SERVICES[service][0].run).bind(**kwargs)

    def test_by_file(self):
        for service in sorted(imports.BY_FILE):
            with self.subTest(service=service):
                response, delay = self.ask(service, file=upload(), mode="overwrite")

                self.assertEqual(response.status_code, 202)
                kwargs = delay.call_args.kwargs
                self.assertEqual(sorted(kwargs), ["file", "mode", "user_id"])
                self.assertEqual(kwargs["mode"], "overwrite")
                inspect.signature(imports.SERVICES[service][0].run).bind(**kwargs)
                # The queue carries the file itself.
                [sent] = self.sent
                file = pickle.loads(sent)["file"]  # noqa: S301
                self.assertEqual(file.read(), b"a,b\n1,2\n")

    def test_each_one_shows_in_the_history(self):
        for service, (task, _) in imports.SERVICES.items():
            fields = {"user": "nobody"}
            if service not in imports.BY_USER:
                fields = {"file": upload()}
            _, delay = self.ask(service, **fields)
            # What Celery does when the task is published.
            create_task_result_on_publish(
                headers={
                    "id": service,
                    "task": task.name,
                    "kwargsrepr": repr(delay.call_args.kwargs),
                },
            )

        results = self.client.get(URL).json()["results"]

        self.assertEqual({one["source"] for one in results}, set(TASKS))
        self.assertEqual({one["state"] for one in results}, {"waiting"})

    def test_what_is_refused(self):
        cases = [
            ("kitsu", {"user": "  "}, "user"),
            ("kitsu", {"file": upload()}, "user"),
            ("imdb", {}, "file"),
            ("imdb", {"user": "nobody"}, "file"),
            ("trakt", {}, "user"),
            ("imdb", {"file": upload(), "frequency": "daily"}, "frequency"),
            ("kitsu", {"user": "nobody", "frequency": "weekly"}, "frequency"),
            ("kitsu", {"user": "nobody", "time": "25:00"}, "time"),
            ("kitsu", {"user": "nobody", "frequency": "daily"}, "time"),
        ]
        for service, fields, reason in cases:
            with self.subTest(service=service, fields=fields):
                response, delay = self.ask(service, **fields)

                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json(), {"reason": reason})
                delay.assert_not_called()
        self.assertFalse(PeriodicTask.objects.filter(task__in=TASKS.values()))

    def test_a_file_too_large(self):
        with patch.object(imports, "MOST_BYTES", 3):
            response, delay = self.ask("imdb", file=upload())

        self.assertEqual(response.json(), {"reason": "too_large"})
        delay.assert_not_called()

    def test_the_queue_is_away(self):
        with patch.object(tasks.import_kitsu, "delay", side_effect=OperationalError):
            response = self.client.post(
                URL,
                {"service": "kitsu", "user": "nobody", "mode": "new"},
            )

        self.assertEqual(response.status_code, 503)

    def test_only_a_logged_in_user(self):
        self.client.logout()

        self.assertEqual(self.client.get(URL).status_code, 403)
        response, delay = self.ask("kitsu", user="nobody")
        self.assertEqual(response.status_code, 403)
        delay.assert_not_called()


class ScheduleTests(ImportTestCase):
    """What runs by itself."""

    def test_scheduled_like_yamtrack(self):
        response = self.schedule(frequency="2days", mode="overwrite")

        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.json(), {"outcome": "scheduled"})
        periodic = PeriodicTask.objects.get(task="Import from Kitsu")
        self.assertEqual(
            json.loads(periodic.kwargs),
            {"username": "nobody", "user_id": self.user.id, "mode": "overwrite"},
        )
        self.assertEqual(periodic.crontab.day_of_week, "*/2")
        [listed] = self.client.get(URL).json()["schedules"]
        next_run = listed.pop("next_run")
        self.assertTrue(next_run)
        self.assertEqual(
            listed,
            {
                "id": periodic.id,
                "source": "kitsu",
                "user": "nobody",
                "mode": "overwrite",
                "frequency": "2days",
            },
        )

    def test_the_same_one_twice(self):
        self.schedule()

        response = self.schedule()

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {"reason": "duplicate"})
        found = PeriodicTask.objects.filter(task="Import from Kitsu")
        self.assertEqual(found.count(), 1)

    def test_only_the_owner_removes_it(self):
        self.schedule()
        periodic = PeriodicTask.objects.get(task="Import from Kitsu")
        url = f"{URL}schedules/{periodic.id}/"
        self.client.force_login(self.other)

        self.assertEqual(self.client.get(URL).json()["schedules"], [])
        self.assertEqual(self.client.delete(url).status_code, 404)

        self.client.force_login(self.user)
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertFalse(PeriodicTask.objects.filter(id=periodic.id))

    def test_other_periodic_tasks_stay(self):
        crontab = CrontabSchedule.objects.create()
        periodic = PeriodicTask.objects.create(
            name="Something else",
            task="Something else",
            crontab=crontab,
            kwargs=json.dumps({"user_id": self.user.id}),
        )

        response = self.client.delete(f"{URL}schedules/{periodic.id}/")

        self.assertEqual(response.status_code, 404)
        self.assertTrue(PeriodicTask.objects.filter(id=periodic.id))


class HistoryTests(ImportTestCase):
    """What came of the past ones."""

    def result(self, task_id, status, result=None, user=None):
        kwargs = {"username": "x", "user_id": (user or self.user).id, "mode": "new"}
        TaskResult.objects.create(
            task_id=task_id,
            task_name="Import from Kitsu",
            task_kwargs=repr(kwargs),
            status=status,
            result=json.dumps(result),
            traceback="Traceback: secret path" if status == "FAILURE" else None,
        )

    def test_how_each_one_ended(self):
        self.result(
            "a",
            "SUCCESS",
            f"Imported 2 Anime. {tasks.ERROR_TITLE} Unknown: not found",
        )
        self.result(
            "b",
            "FAILURE",
            {"exc_type": "MediaImportError", "exc_message": ["User not found."]},
        )
        self.result("c", "STARTED")
        self.result("d", "SUCCESS", "Imported 1 Manga.", user=self.other)

        response = self.client.get(URL + "history/")

        found = {
            (one["state"], one["summary"], one["warnings"])
            for one in response.json()["results"]
        }
        self.assertEqual(
            found,
            {
                ("done", "Imported 2 Anime.", "Unknown: not found"),
                ("failed", "User not found.", ""),
                ("running", "", ""),
            },
        )
        self.assertNotIn("secret path", response.content.decode())


class RecordTests(ImportTestCase):
    """The history Celery forgets after a week (spec 0025)."""

    URL_HISTORY = URL + "history/"

    def arrive(self, task_id, name="Import from Kitsu", user=None, **fields):
        """Publish a task, as the web process does, and end it as the worker does."""
        kwargs = {"username": "x", "user_id": (user or self.user).id, "mode": "new"}
        create_task_result_on_publish(
            headers={"id": task_id, "task": name, "kwargsrepr": repr(kwargs)},
        )
        if fields:
            task = TaskResult.objects.get(task_id=task_id)
            for key, value in fields.items():
                setattr(task, key, value)
            task.save()

    def history(self, query=""):
        return self.client.get(self.URL_HISTORY + query).json()

    def test_it_stays_after_celery_forgets(self):
        self.arrive("a", status="SUCCESS", result=json.dumps("Imported 2 Anime."))
        TaskResult.objects.all().delete()

        [found] = self.history()["results"]

        self.assertEqual(
            (found["source"], found["state"], found["summary"]),
            ("kitsu", "done", "Imported 2 Anime."),
        )
        # The card of the source says the same.
        [card] = self.client.get(URL).json()["results"]
        self.assertEqual(card["id"], found["id"])

    def test_the_arguments_are_not_kept(self):
        self.arrive("a")

        record = ImportRecord.objects.get()

        kept = " ".join(str(value) for value in vars(record).values())
        self.assertNotIn("username", kept)
        self.assertEqual(record.state, "waiting")

    def test_a_later_save_without_name_and_arguments(self):
        self.arrive("a")
        self.arrive_again("a", "STARTED")

        self.assertEqual(ImportRecord.objects.get().state, "running")

    def arrive_again(self, task_id, status):
        task = TaskResult.objects.get(task_id=task_id)
        task.task_name = task.task_kwargs = None
        task.status = status
        task.save()

    def test_every_source_of_yamtrack_is_known(self):
        for number, name in enumerate(import_history.SOURCES):
            self.arrive(str(number), name)

        sources = [one["source"] for one in self.user.get_import_tasks()["results"]]

        self.assertEqual(sorted(sources), sorted(import_history.SOURCES.values()))
        self.assertEqual(ImportRecord.objects.count(), len(import_history.SOURCES))

    def test_only_mine_and_only_imports(self):
        self.arrive("a", user=self.other)
        self.arrive("b", "Reload calendar")

        self.assertEqual(self.history(), {"results": [], "more": False})

    def test_pages_and_the_latest_of_each_source(self):
        for number in range(3):
            self.arrive(f"k{number}", status="SUCCESS", result=json.dumps(str(number)))
        self.arrive(
            "i",
            "Import from IMDB",
            status="SUCCESS",
            result=json.dumps("imdb"),
        )

        first = self.history("?limit=2")
        everything = self.history("?limit=nothing")
        cards = self.client.get(URL).json()["results"]

        self.assertEqual([one["summary"] for one in first["results"]], ["imdb", "2"])
        self.assertTrue(first["more"])
        self.assertEqual(len(everything["results"]), 4)
        self.assertEqual([one["summary"] for one in cards], ["imdb", "2"])

    def test_one_that_never_ended(self):
        self.arrive("a")
        ImportRecord.objects.update(date=timezone.now() - timedelta(days=2))

        [found] = self.history()["results"]

        self.assertEqual(found["state"], "failed")

    def test_the_first_copy_brings_what_celery_holds(self):
        migration = importlib.import_module(
            "shelfaware.migrations.0031_import_record",
        )
        self.arrive("a", status="SUCCESS", result=json.dumps("Imported 1 Manga."))
        ImportRecord.objects.all().delete()

        migration.first_copy(apps, SimpleNamespace(connection=connection))

        self.assertEqual(ImportRecord.objects.get().summary, "Imported 1 Manga.")
