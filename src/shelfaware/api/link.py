"""The endpoints of the extension, and of the connections in "Sincronização".

`links/` is for the logged-in browser. The rest is for the extension, with its
own key, except the exchange of a code for that key.
"""

import re

from django.contrib.auth.decorators import login_not_required
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.urls import path
from django.utils.decorators import method_decorator
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_field
from rest_framework import serializers
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from shelfaware.api.link_auth import LinkAuthentication, PairThrottle
from shelfaware.models import ExtensionLink, ServiceState
from shelfaware.streaming import intake, link

# The version of what the extension sends; a newer one needs a newer server.
FORMAT = 1
PART_SIZE = 200
SERVICE = r"^[a-z0-9_-]{1,20}\Z"
PROFILE_LENGTH = 64
# Named in SPECTACULAR_SETTINGS: fields called "state" and "kind" exist already.
SERVICE_STATES = [(value, value) for value in ServiceState.State.values]
VIEWING_KINDS = [(value, value) for value in intake.KINDS]


class CodeSerializer(serializers.Serializer):
    """A code to connect a browser."""

    code = serializers.CharField()
    expires_at = serializers.DateTimeField()


class ServiceStateSerializer(serializers.Serializer):
    """How one service is for a connected browser."""

    service = serializers.CharField()
    profile = serializers.CharField(allow_blank=True)
    state = serializers.ChoiceField(choices=SERVICE_STATES)
    checked_at = serializers.DateTimeField()
    last_viewing_at = serializers.DateTimeField(allow_null=True)
    synced_at = serializers.DateTimeField(
        allow_null=True,
        help_text="When the last sync ended; the three below are of it.",
    )
    new = serializers.IntegerField()
    undone = serializers.IntegerField(help_text="Sent again, but undone before.")
    batch_id = serializers.IntegerField(allow_null=True)


class ConnectionSerializer(serializers.Serializer):
    """A connected browser."""

    id = serializers.IntegerField()
    name = serializers.CharField(allow_blank=True)
    created_at = serializers.DateTimeField()
    last_used_at = serializers.DateTimeField(allow_null=True)
    services = serializers.SerializerMethodField()

    @extend_schema_field(ServiceStateSerializer(many=True))
    def get_services(self, obj):
        """Return the services it told about."""
        return ServiceStateSerializer(obj.services.all(), many=True).data


class ConnectionListSerializer(serializers.Serializer):
    """The connected browsers."""

    results = ConnectionSerializer(many=True)


class PairSerializer(serializers.Serializer):
    """A code typed or passed to the extension."""

    code = serializers.CharField(max_length=40)
    name = serializers.CharField(
        max_length=100,
        required=False,
        allow_blank=True,
        default="",
        help_text="How the browser is shown in the list.",
    )


class KeySerializer(serializers.Serializer):
    """The key, shown this once."""

    key = serializers.CharField()


class StoppedSerializer(serializers.Serializer):
    """Where the syncs of this browser stopped."""

    last_viewing_at = serializers.DateTimeField(
        allow_null=True,
        help_text="Empty means: send everything.",
    )


class ReportSerializer(serializers.Serializer):
    """What the extension says of a service."""

    profile = serializers.CharField(
        max_length=PROFILE_LENGTH,
        required=False,
        allow_blank=True,
        default="",
    )
    state = serializers.ChoiceField(choices=SERVICE_STATES)


class PartSerializer(serializers.Serializer):
    """One part of a sync. Its viewings are checked one by one."""

    format = serializers.IntegerField()
    sync_id = serializers.RegexField(r"^[A-Za-z0-9._-]{1,64}\Z")
    service = serializers.RegexField(SERVICE)
    profile = serializers.CharField(
        max_length=PROFILE_LENGTH,
        required=False,
        allow_blank=True,
        default="",
    )
    language = serializers.CharField(
        max_length=10,
        required=False,
        allow_blank=True,
        default="",
    )
    last = serializers.BooleanField(required=False, default=False)
    viewings = serializers.ListField(
        child=serializers.JSONField(),
        max_length=PART_SIZE,
    )


class PartViewingSerializer(serializers.Serializer):
    """A viewing as spec 0005 describes it. Only in the schema, for the types."""

    kind = serializers.ChoiceField(choices=VIEWING_KINDS)
    title = serializers.CharField(help_text="The series, for an episode.")
    watched_at = serializers.CharField(help_text="A moment, or only a day.")
    external_id = serializers.CharField(required=False)
    external_series_id = serializers.CharField(required=False)
    year = serializers.IntegerField(required=False)
    season = serializers.IntegerField(required=False)
    episode = serializers.IntegerField(required=False)
    season_size = serializers.IntegerField(
        required=False,
        help_text="How many episodes the service says the season has.",
    )
    season_name = serializers.CharField(required=False)
    episode_name = serializers.CharField(required=False)
    air_date = serializers.CharField(
        required=False,
        help_text="The day the episode first aired.",
    )
    progress = serializers.IntegerField(required=False, help_text="Percentage.")
    seconds_watched = serializers.IntegerField(required=False)


class PartDocSerializer(PartSerializer):
    """The part as the schema shows it."""

    viewings = PartViewingSerializer(many=True)


class ReceivedSerializer(serializers.Serializer):
    """What became of a part."""

    new = serializers.IntegerField()
    repeated = serializers.IntegerField()
    refused = serializers.ListField(
        child=serializers.IntegerField(),
        help_text="Positions in the part, from 0.",
    )


def _service(name):
    """Refuse a name that would not fit."""
    if not re.fullmatch(SERVICE, name):
        raise Http404
    return name


def _links(user):
    """Return the connected browsers of a user; unused codes are not ones."""
    return ExtensionLink.objects.filter(user=user).exclude(key_digest="")


@method_decorator(login_not_required, name="dispatch")
class LinksView(APIView):
    """The connected browsers, and the code to connect one."""

    @extend_schema(
        operation_id="shelfaware_sync_links_list",
        responses=ConnectionListSerializer,
    )
    def get(self, request):
        """Return the browsers and what each one said."""
        found = _links(request.user).prefetch_related("services")
        return Response(ConnectionListSerializer({"results": found}).data)

    @extend_schema(request=None, responses={201: CodeSerializer})
    def post(self, request):
        """Create a code, shown this once."""
        code, expires_at = link.new_code(request.user)
        data = {"code": code, "expires_at": expires_at}
        return Response(CodeSerializer(data).data, status=201)


@method_decorator(login_not_required, name="dispatch")
class LinkView(APIView):
    """One connected browser."""

    @extend_schema(responses={204: None})
    def delete(self, request, link_id):
        """Disconnect it: its key stops working, what it sent stays."""
        get_object_or_404(ExtensionLink, pk=link_id, user=request.user).delete()
        return Response(status=204)


@method_decorator(login_not_required, name="dispatch")
class PairView(APIView):
    """The exchange of a code for a key, and its end."""

    authentication_classes = (LinkAuthentication,)

    def get_permissions(self):
        """Ask for the key only to disconnect: anyone with a code may connect."""
        return [IsAuthenticated() if self.request.method == "DELETE" else AllowAny()]

    def get_throttles(self):
        """Limit the codes tried."""
        return [PairThrottle()] if self.request.method == "POST" else []

    @extend_schema(request=PairSerializer, responses={201: KeySerializer})
    def post(self, request):
        """Exchange a code for the key of a new connection."""
        body = PairSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        key = link.pair(body.validated_data["code"], body.validated_data["name"])
        if not key:
            # The same whether wrong, used or expired.
            return Response({"detail": "invalid_code"}, status=400)
        return Response(KeySerializer({"key": key}).data, status=201)

    @extend_schema(responses={204: None})
    def delete(self, request):
        """Disconnect the browser that asks."""
        request.auth.delete()
        return Response(status=204)


class ExtensionView(APIView):
    """What only the key of a connected browser opens."""

    authentication_classes = (LinkAuthentication,)
    permission_classes = (IsAuthenticated,)


@method_decorator(login_not_required, name="dispatch")
class ServiceView(ExtensionView):
    """One service of a connected browser."""

    @extend_schema(
        parameters=[OpenApiParameter("profile", str)],
        responses=StoppedSerializer,
    )
    def get(self, request, service):
        """Return where the syncs stopped."""
        profile = request.query_params.get("profile", "")
        found = link.stopped_at(request.auth, _service(service), profile)
        return Response(StoppedSerializer({"last_viewing_at": found}).data)

    @extend_schema(request=ReportSerializer, responses={204: None})
    def put(self, request, service):
        """Keep the state of the service."""
        body = ReportSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        link.report(request.auth, _service(service), **body.validated_data)
        return Response(status=204)


@method_decorator(login_not_required, name="dispatch")
class PartView(ExtensionView):
    """The viewings, in parts."""

    @extend_schema(request=PartDocSerializer, responses=ReceivedSerializer)
    def post(self, request):
        """Store one part; recognising and recording go on in the job."""
        sent = request.data if isinstance(request.data, dict) else {}
        # Before anything else: a newer format may have other fields.
        if "format" in sent and sent["format"] != FORMAT:
            return Response({"detail": "unsupported_format"}, status=400)
        if set(sent) - set(PartSerializer().fields):
            return Response({"detail": "unknown_field"}, status=400)
        body = PartSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        received = link.receive_part(request.auth, body.validated_data)
        return Response(ReceivedSerializer(received._asdict()).data)


urlpatterns = [
    path("links/", LinksView.as_view(), name="shelfaware_api_sync_links"),
    path(
        "links/<int:link_id>/",
        LinkView.as_view(),
        name="shelfaware_api_sync_link",
    ),
    path("pair/", PairView.as_view(), name="shelfaware_api_sync_pair"),
    path(
        "services/<str:service>/",
        ServiceView.as_view(),
        name="shelfaware_api_sync_service",
    ),
    path("viewings/batch/", PartView.as_view(), name="shelfaware_api_sync_part"),
]
