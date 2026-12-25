"""The Steam card of "Sincronização" (spec 0015): connect, update, disconnect.

The key comes in once and never goes out.
"""

import json
import logging

from django.db import transaction
from django.urls import path
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.debug import sensitive_post_parameters
from django_celery_beat.models import PeriodicTask
from drf_spectacular.utils import extend_schema
from kombu.exceptions import OperationalError
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from shelfaware import steam, tasks
from shelfaware.models import SteamAccount, SteamGame
from shelfaware.signals import STEAM_IMPORT

logger = logging.getLogger(__name__)

# Why an update failed, and why a connection was not accepted.
PROBLEMS = [(value, value) for value in SteamAccount.Problem.values if value]
REFUSALS = [*PROBLEMS, ("id", "id")]
# More than this only says how many.
MOST_NAMES = 100


class SteamAccountSerializer(serializers.Serializer):
    """A connected account, without its key."""

    profile_name = serializers.CharField(allow_blank=True)
    connected_at = serializers.DateTimeField()
    updated_at = serializers.DateTimeField(allow_null=True)
    problem = serializers.ChoiceField(choices=PROBLEMS, allow_blank=True)
    working = serializers.BooleanField(help_text="An update is waiting or running.")
    games = serializers.IntegerField(help_text="Games on this Steam.")
    in_library = serializers.IntegerField(help_text="Titles of the library on it.")
    unrecognised = serializers.ListField(child=serializers.CharField())
    unrecognised_total = serializers.IntegerField()


class SteamSerializer(serializers.Serializer):
    """The Steam card."""

    account = SteamAccountSerializer(allow_null=True)
    scheduled_import = serializers.BooleanField(
        help_text="Yamtrack also imports from Steam by itself: hours twice.",
    )


class SteamConnectSerializer(serializers.Serializer):
    """What the user gives to connect."""

    key = serializers.RegexField(
        r"^[0-9A-Fa-f]{32}\Z",
        style={"input_type": "password"},
        write_only=True,
    )
    steam_id = serializers.RegexField(r"^7656119[0-9]{10}\Z")


class SteamRefusedSerializer(serializers.Serializer):
    """Why it was not connected."""

    reason = serializers.ChoiceField(choices=REFUSALS)


def _scheduled_import(user):
    found = PeriodicTask.objects.filter(task=STEAM_IMPORT, enabled=True)
    return any(
        json.loads(kwargs or "{}").get("user_id") == user.id
        for kwargs in found.values_list("kwargs", flat=True)
    )


def _account(user):
    account = SteamAccount.objects.filter(user=user).first()
    if not account:
        return None
    games = SteamGame.objects.filter(user=user, owned=True)
    names = steam.unrecognised(user)
    in_library = {
        item_id
        for item_id, applied in games.values_list("item_id", "applied")
        if item_id and applied is not None
    }
    return {
        "profile_name": account.profile_name,
        "connected_at": account.connected_at,
        "updated_at": account.updated_at,
        "problem": account.problem,
        "working": account.asked_at is not None
        or (account.pending and not account.problem),
        "games": games.count(),
        "in_library": len(in_library),
        "unrecognised": names[:MOST_NAMES],
        "unrecognised_total": len(names),
    }


def _card(user):
    data = {"account": _account(user), "scheduled_import": _scheduled_import(user)}
    return SteamSerializer(data).data


def _start():
    """Run the update now; the schedule takes it if the queue is away."""
    try:
        tasks.update_steam.delay()
    except OperationalError:
        logger.warning("Could not queue the Steam update; the schedule will")


# The key is in the body: it is left out of what Django reports of an error.
@method_decorator(sensitive_post_parameters(), name="dispatch")
class SteamView(APIView):
    """The connection of the logged-in user."""

    @extend_schema(responses=SteamSerializer)
    def get(self, request):
        """Return the account and how it is."""
        return Response(_card(request.user))

    @extend_schema(
        request=SteamConnectSerializer,
        responses={200: SteamSerializer, 400: SteamRefusedSerializer},
    )
    def put(self, request):
        """Try the key and the account on Steam, and keep them."""
        body = SteamConnectSerializer(data=request.data)
        if not body.is_valid():
            reason = "key" if "key" in body.errors else "id"
            return Response({"reason": reason}, status=400)
        try:
            steam.connect(request.user, **body.validated_data)
        except steam.SteamError as error:
            return Response({"reason": error.reason}, status=400)
        transaction.on_commit(_start)
        return Response(_card(request.user))

    @extend_schema(responses={204: None})
    def delete(self, request):
        """Disconnect: the key and what Steam said are forgotten."""
        steam.disconnect(request.user)
        return Response(status=204)


class SteamUpdateView(APIView):
    """What "Sync now" asks."""

    @extend_schema(request=None, responses=SteamSerializer)
    def post(self, request):
        """Ask for an update of the user's account."""
        asked = SteamAccount.objects.filter(user=request.user).update(
            asked_at=timezone.now(),
        )
        if asked:
            transaction.on_commit(_start)
        return Response(_card(request.user), status=202 if asked else 404)


urlpatterns = [
    path("steam/", SteamView.as_view(), name="shelfaware_api_steam"),
    path(
        "steam/update/",
        SteamUpdateView.as_view(),
        name="shelfaware_api_steam_update",
    ),
]
