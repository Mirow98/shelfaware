"""Yamtrack's imports, asked from "Sincronização" (spec 0018).

The same background tasks and schedules as Yamtrack's page: only the way of
asking is ours, because its views answer with a page and messages of its own.
"""

import json
import logging
from datetime import timedelta

from django.db.models import OuterRef, Q, Subquery
from django.urls import path
from django.utils import timezone
from django_celery_beat.models import PeriodicTask
from drf_spectacular.utils import OpenApiParameter, extend_schema
from kombu.exceptions import OperationalError
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from integrations import tasks
from integrations.imports.helpers import create_import_schedule
from shelfaware import logins
from shelfaware.api.paging import limit_of
from shelfaware.models import ImportRecord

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
# SIMKL is only entered by login, and Yamtrack's Steam import has no card: what
# was scheduled for them is listed and can be removed all the same.
TASK_NAMES = frozenset(
    {task.name for task, _ in SERVICES.values()}
    | {tasks.import_simkl.name, tasks.import_steam.name},
)
# The proxy of the image accepts 20 MB for the whole request.
MOST_BYTES = 19 * 1024 * 1024

FREQUENCIES = {"*": "daily", "*/2": "2days"}
MODES = [("new", "new"), ("overwrite", "overwrite")]
WHEN = [("once", "once"), ("daily", "daily"), ("2days", "2days")]
IMPORT_SERVICES = [(value, value) for value in sorted(SERVICES)]
LOGIN_SERVICES = [(value, value) for value in sorted(logins.LOGINS)]
REFUSALS = [
    (value, value)
    for value in ("user", "file", "too_large", "time", "frequency", "duplicate")
]


class ImportRequestSerializer(serializers.Serializer):
    """What one import asks."""

    service = serializers.ChoiceField(choices=IMPORT_SERVICES)
    user = serializers.CharField(required=False, allow_blank=True, max_length=100)
    file = serializers.FileField(required=False)
    mode = serializers.ChoiceField(choices=MODES)
    frequency = serializers.ChoiceField(choices=WHEN, default="once")
    time = serializers.RegexField(
        r"^([01][0-9]|2[0-3]):[0-5][0-9]\Z",
        required=False,
        allow_blank=True,
    )


class LoginRequestSerializer(serializers.Serializer):
    """An import that starts by logging in on the service."""

    service = serializers.ChoiceField(choices=LOGIN_SERVICES)
    mode = serializers.ChoiceField(choices=MODES)
    frequency = serializers.ChoiceField(choices=WHEN)
    time = serializers.RegexField(r"^([01][0-9]|2[0-3]):[0-5][0-9]\Z")


class LoginStartedSerializer(serializers.Serializer):
    """Where the browser goes to log in."""

    url = serializers.URLField()


class LoginRefusedSerializer(serializers.Serializer):
    """Why the login was not started."""

    reason = serializers.ChoiceField(choices=["not_set_up", "time", "other"])


class LoginSerializer(serializers.Serializer):
    """A service that is entered by login, and whether the instance can."""

    service = serializers.ChoiceField(choices=LOGIN_SERVICES)
    ready = serializers.BooleanField()
    callback = serializers.CharField(help_text="The address to register there.")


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
    """An import that was asked. The texts are Yamtrack's, in English."""

    id = serializers.IntegerField()
    source = serializers.CharField()
    date = serializers.DateTimeField()
    state = serializers.ChoiceField(choices=["waiting", "running", "done", "failed"])
    summary = serializers.CharField(allow_blank=True)
    warnings = serializers.CharField(allow_blank=True)


class ImportsSerializer(serializers.Serializer):
    """The schedules, the latest import of each source and the logins."""

    logins = LoginSerializer(many=True)
    schedules = ImportScheduleSerializer(many=True)
    results = ImportResultSerializer(many=True)


class ImportHistorySerializer(serializers.Serializer):
    """The imports, newest first, and whether there are older ones."""

    results = ImportResultSerializer(many=True)
    more = serializers.BooleanField()


PENDING = (ImportRecord.State.WAITING, ImportRecord.State.RUNNING)
# Longer than any task may take: one still waiting after it will never end.
GIVEN_UP = timedelta(days=1)
LOST = "This import stopped without saying how it ended."


def _result(record):
    state, summary = record.state, record.summary
    if state in PENDING and record.date < timezone.now() - GIVEN_UP:
        state, summary = ImportRecord.State.FAILED, LOST
    return {
        "id": record.pk,
        "source": record.source,
        "date": record.date,
        "state": state,
        "summary": summary,
        "warnings": record.warnings,
    }


def _latest(user):
    """Return what says how each source is: its newest, and what is under way."""
    mine = ImportRecord.objects.filter(user=user)
    newest = mine.filter(source=OuterRef("source")).values("pk")[:1]
    return mine.filter(Q(pk=Subquery(newest)) | Q(state__in=PENDING))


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
    asked, heard = logins.asker(user)
    create_import_schedule(
        source,
        asked,
        data["mode"],
        data["frequency"],
        data["time"],
        name,
    )
    # The time is already known to be good: what is left is the same schedule.
    if heard.problems:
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
        """Return what is scheduled and how the imports of each source are."""
        found = request.user.get_import_tasks()
        data = {
            "logins": [
                {
                    "service": service,
                    "ready": logins.ready(service),
                    "callback": logins.callback_url(request, service),
                }
                for service in logins.LOGINS
            ],
            "schedules": [_schedule(one) for one in found["schedules"]],
            "results": [_result(one) for one in _latest(request.user)],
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


class ImportHistoryView(APIView):
    """Every import of Yamtrack the user asked, newest first."""

    @extend_schema(
        parameters=[OpenApiParameter("limit", int)],
        responses=ImportHistorySerializer,
    )
    def get(self, request):
        """Return as many of the latest as asked for."""
        limit = limit_of(request)
        records = ImportRecord.objects.filter(user=request.user)[: limit + 1]
        found = list(records)
        data = {
            "results": [_result(one) for one in found[:limit]],
            "more": len(found) > limit,
        }
        return Response(ImportHistorySerializer(data).data)


class LoginView(APIView):
    """The start of an import that needs a login on the service."""

    @extend_schema(
        request={"multipart/form-data": LoginRequestSerializer},
        responses={200: LoginStartedSerializer, 400: LoginRefusedSerializer},
    )
    def post(self, request):
        """Return the page of the service where the user logs in."""
        body = LoginRequestSerializer(data=request.data)
        if not body.is_valid():
            return _refused("time" if "time" in body.errors else "other")
        service = body.validated_data["service"]
        if not logins.ready(service):
            return _refused("not_set_up")
        # Yamtrack's view reads the same fields from the form.
        return Response({"url": logins.start(request._request, service)})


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
        "imports/history/",
        ImportHistoryView.as_view(),
        name="shelfaware_api_import_history",
    ),
    path("imports/login/", LoginView.as_view(), name="shelfaware_api_import_login"),
    path(
        "imports/schedules/<int:schedule_id>/",
        ImportScheduleView.as_view(),
        name="shelfaware_api_import_schedule",
    ),
]
