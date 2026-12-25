"""Yamtrack's imports by user name and by file, from "Sincronização" (spec 0018).

The same background tasks and schedules as Yamtrack's page: only the way of
asking is ours, because its views answer with a page and messages of its own.
"""

import json
import logging

from django.contrib import messages
from django.urls import path
from django_celery_beat.models import PeriodicTask
from drf_spectacular.utils import extend_schema
from kombu.exceptions import OperationalError
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from integrations import tasks
from integrations.imports.helpers import create_import_schedule

logger = logging.getLogger(__name__)

# The service as `User.get_import_tasks` calls it: its task, and the name
# Yamtrack writes in the schedule.
SERVICES = {
    "trakt": (tasks.import_trakt, "Trakt"),
    "myanimelist": (tasks.import_mal, "MyAnimeList"),
    "anilist": (tasks.import_anilist, "AniList"),
    "kitsu": (tasks.import_kitsu, "Kitsu"),
    "yamtrack": (tasks.import_yamtrack, "Yamtrack"),
    "hltb": (tasks.import_hltb, "HowLongToBeat"),
    "imdb": (tasks.import_imdb, "IMDB"),
    "goodreads": (tasks.import_goodreads, "GoodReads"),
}
BY_USER = frozenset({"trakt", "myanimelist", "anilist", "kitsu"})
BY_FILE = frozenset({"trakt", "yamtrack", "hltb", "imdb", "goodreads"})
# Yamtrack's Steam import has no card, but what was scheduled there is listed.
TASK_NAMES = frozenset(
    {task.name for task, _ in SERVICES.values()} | {tasks.import_steam.name},
)
# The proxy of the image accepts 20 MB for the whole request.
MOST_BYTES = 19 * 1024 * 1024

FREQUENCIES = {"*": "daily", "*/2": "2days"}
MODES = [("new", "new"), ("overwrite", "overwrite")]
REFUSALS = [
    (value, value)
    for value in ("user", "file", "too_large", "time", "frequency", "duplicate")
]


class ImportRequestSerializer(serializers.Serializer):
    """What one import asks."""

    service = serializers.ChoiceField(choices=sorted(SERVICES))
    user = serializers.CharField(required=False, allow_blank=True, max_length=100)
    file = serializers.FileField(required=False)
    mode = serializers.ChoiceField(choices=MODES)
    frequency = serializers.ChoiceField(
        choices=["once", "daily", "2days"],
        default="once",
    )
    time = serializers.RegexField(
        r"^([01][0-9]|2[0-3]):[0-5][0-9]\Z",
        required=False,
        allow_blank=True,
    )


class ImportRefusedSerializer(serializers.Serializer):
    """Why nothing was queued."""

    reason = serializers.ChoiceField(choices=REFUSALS)


class ImportStartedSerializer(serializers.Serializer):
    """What became of the request."""

    outcome = serializers.ChoiceField(choices=["queued", "scheduled"])


class ImportScheduleSerializer(serializers.Serializer):
    """An import that runs by itself."""

    id = serializers.IntegerField()
    source = serializers.CharField()
    user = serializers.CharField(allow_blank=True)
    mode = serializers.ChoiceField(choices=MODES)
    frequency = serializers.ChoiceField(choices=["daily", "2days", "other"])
    next_run = serializers.DateTimeField()


class ImportResultSerializer(serializers.Serializer):
    """An import asked in the last days. The texts are Yamtrack's, in English."""

    id = serializers.IntegerField()
    source = serializers.CharField()
    date = serializers.DateTimeField()
    state = serializers.ChoiceField(choices=["waiting", "running", "done", "failed"])
    summary = serializers.CharField(allow_blank=True)
    warnings = serializers.CharField(allow_blank=True)


class ImportsSerializer(serializers.Serializer):
    """The scheduled imports and the past ones of the user."""

    schedules = ImportScheduleSerializer(many=True)
    results = ImportResultSerializer(many=True)


STATES = {"SUCCESS": "done", "FAILURE": "failed", "STARTED": "running"}


def _result(found):
    state = STATES.get(found["status"], "waiting")
    done = state == "done"
    return {
        "id": found["task"].id,
        "source": found["source"],
        "date": found["date"],
        "state": state,
        "summary": found["summary"] if state in ("done", "failed") else "",
        # A failure keeps its traceback in the server.
        "warnings": (found["errors"] or "") if done else "",
    }


def _schedule(found):
    periodic = found["task"]
    kwargs = json.loads(periodic.kwargs or "{}")
    return {
        "id": periodic.id,
        "source": found["source"],
        "user": kwargs.get("username") or "",
        "mode": kwargs.get("mode", "new"),
        "frequency": FREQUENCIES.get(periodic.crontab.day_of_week, "other"),
        "next_run": found["next_run"],
    }


class _Asker:
    """Stands for the request of Yamtrack's view, and keeps what it would say."""

    def __init__(self, user):
        self.user = user
        self.problems = []
        # Where Django's messages are written.
        self._messages = self

    def add(self, level, message, extra_tags=""):  # noqa: ARG002
        if level >= messages.ERROR:
            self.problems.append(message)


def _refused(reason):
    return Response({"reason": reason}, status=400)


def _queue(task, name, **kwargs):
    try:
        task.delay(**kwargs)
    except OperationalError:
        logger.warning("Could not queue the import from %s", name)
        return Response(status=503)
    return Response({"outcome": "queued"}, status=202)


def _plan(user, name, source, data):
    """Schedule it with Yamtrack's own helper, and hear what it says."""
    if not data.get("time"):
        return _refused("time")
    asker = _Asker(user)
    create_import_schedule(
        source,
        asker,
        data["mode"],
        data["frequency"],
        data["time"],
        name,
    )
    # The time is already known to be good: what is left is the same schedule.
    if asker.problems:
        return _refused("duplicate")
    return Response({"outcome": "scheduled"}, status=202)


def _source(data):
    """Return how the task takes the source, and it, or why it is refused."""
    service = data["service"]
    file = data.get("file")
    user = data.get("user", "").strip()

    if file and service in BY_FILE:
        if file.size > MOST_BYTES:
            return None, None, "too_large"
        if data["frequency"] != "once":
            return None, None, "frequency"
        return "file", file, None
    if service in BY_USER and user:
        return "username", user, None
    return None, None, "user" if service in BY_USER else "file"


class ImportsView(APIView):
    """The imports of the logged-in user."""

    @extend_schema(responses=ImportsSerializer)
    def get(self, request):
        """Return what is scheduled and what was asked lately."""
        found = request.user.get_import_tasks()
        data = {
            "schedules": [_schedule(one) for one in found["schedules"]],
            "results": [_result(one) for one in found["results"]],
        }
        return Response(ImportsSerializer(data).data)

    @extend_schema(
        request={"multipart/form-data": ImportRequestSerializer},
        responses={202: ImportStartedSerializer, 400: ImportRefusedSerializer},
    )
    def post(self, request):
        """Queue an import now, or schedule it."""
        body = ImportRequestSerializer(data=request.data)
        if not body.is_valid():
            wrong = next(iter(body.errors))
            return _refused(wrong if wrong in ("user", "file", "time") else "frequency")
        data = body.validated_data
        kind, source, reason = _source(data)
        if reason:
            return _refused(reason)

        task, name = SERVICES[data["service"]]
        if data["frequency"] != "once":
            return _plan(request.user, name, source, data)
        # `user_id` must not be the last argument: the history of Yamtrack looks
        # for it followed by a comma.
        return _queue(
            task,
            name,
            **{kind: source},
            user_id=request.user.id,
            mode=data["mode"],
        )


class ImportScheduleView(APIView):
    """One scheduled import."""

    @extend_schema(responses={204: None, 404: None})
    def delete(self, request, schedule_id):
        """Stop it from running again."""
        periodic = PeriodicTask.objects.filter(
            pk=schedule_id,
            task__in=TASK_NAMES,
        ).first()
        kwargs = json.loads(periodic.kwargs or "{}") if periodic else {}
        if kwargs.get("user_id") != request.user.id:
            return Response(status=404)
        periodic.delete()
        return Response(status=204)


urlpatterns = [
    path("imports/", ImportsView.as_view(), name="shelfaware_api_imports"),
    path(
        "imports/schedules/<int:schedule_id>/",
        ImportScheduleView.as_view(),
        name="shelfaware_api_import_schedule",
    ),
]
