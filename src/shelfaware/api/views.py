import requests
from django.contrib.auth.decorators import login_not_required
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from app.providers.services import ProviderAPIError
from shelfaware import actions
from shelfaware.api.serializers import (
    LibraryQuerySerializer,
    LibrarySerializer,
    ListMembershipSerializer,
    MeSerializer,
    ProgressSerializer,
    RecordedSerializer,
    TagListSerializer,
    TitleChangeSerializer,
    TitleSerializer,
    UndoSerializer,
)
from shelfaware.library import describe, library, types_with_titles

PROVIDER_ERRORS = (ProviderAPIError, requests.RequestException)


def _provider_down():
    # Nothing was saved: every change is one transaction.
    return Response({"detail": "provider_unavailable"}, status=503)


def _title(user, item_id):
    """Return the title as the library shows it now."""
    return describe(user, [actions.entry_for(user, item_id)])[0]


# Yamtrack's LoginRequiredMiddleware would redirect API calls to the login
# page; API views opt out and let DRF answer 401/403 instead.
@method_decorator(login_not_required, name="dispatch")
class MeView(APIView):
    """Who is logged in."""

    @extend_schema(responses=MeSerializer)
    def get(self, request):
        """Return the authenticated user."""
        return Response(MeSerializer(request.user).data)


@method_decorator(login_not_required, name="dispatch")
class LibraryView(APIView):
    """Titles of the logged user's library."""

    @extend_schema(parameters=[LibraryQuerySerializer], responses=LibrarySerializer)
    def get(self, request):
        """Return a page of titles, filtered and sorted."""
        query = LibraryQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        asked = dict(query.validated_data)
        asked["tags"] = asked.pop("tag", None)
        data = library(request.user, **asked)
        data["media_types"] = types_with_titles(request.user)
        return Response(LibrarySerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class TitleView(APIView):
    """One title of the logged user's library."""

    @extend_schema(request=TitleChangeSerializer, responses=TitleSerializer)
    def patch(self, request, item_id):
        """Change the status, score, mark or tags of a title."""
        entry = actions.entry_for(request.user, item_id)
        change = TitleChangeSerializer(data=request.data)
        change.is_valid(raise_exception=True)
        try:
            actions.change(request.user, entry, change.validated_data)
        except PROVIDER_ERRORS:
            return _provider_down()
        return Response(TitleSerializer(_title(request.user, item_id)).data)


@method_decorator(login_not_required, name="dispatch")
class ProgressView(APIView):
    """The quick action of a title."""

    @extend_schema(request=ProgressSerializer, responses=RecordedSerializer)
    def post(self, request, item_id):
        """Record the next step: an episode, hours, pages..."""
        entry = actions.entry_for(request.user, item_id)
        body = ProgressSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            done = actions.record(request.user, entry, **body.validated_data)
        except actions.QuickActionError as error:
            return Response({"detail": error.reason}, status=409)
        except PROVIDER_ERRORS:
            return _provider_down()
        done["title"] = _title(request.user, item_id)
        return Response(RecordedSerializer(done).data)


@method_decorator(login_not_required, name="dispatch")
class UndoView(APIView):
    """Reverse a quick action."""

    @extend_schema(request=UndoSerializer, responses=TitleSerializer)
    def post(self, request, item_id):
        """Put progress, status and dates back."""
        entry = actions.entry_for(request.user, item_id)
        body = UndoSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            actions.undo(request.user, entry, body.validated_data["token"])
        except actions.QuickActionError as error:
            return Response({"detail": error.reason}, status=409)
        except PROVIDER_ERRORS:
            return _provider_down()
        return Response(TitleSerializer(_title(request.user, item_id)).data)


@method_decorator(login_not_required, name="dispatch")
class TitleListsView(APIView):
    """Which of the user's lists have a title."""

    @extend_schema(responses=ListMembershipSerializer)
    def get(self, request, item_id):
        """Return every list the user may edit."""
        entry = actions.entry_for(request.user, item_id)
        data = {"results": actions.lists_of(request.user, entry.item)}
        return Response(ListMembershipSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class TitleListView(APIView):
    """A title in one list."""

    @extend_schema(request=None, responses={204: None})
    def put(self, request, item_id, list_id):
        """Add the title to the list."""
        return self._set(request, item_id, list_id, member=True)

    @extend_schema(responses={204: None})
    def delete(self, request, item_id, list_id):
        """Take the title out of the list."""
        return self._set(request, item_id, list_id, member=False)

    def _set(self, request, item_id, list_id, *, member):
        entry = actions.entry_for(request.user, item_id)
        actions.set_list_membership(request.user, entry.item, list_id, member=member)
        return Response(status=204)


@method_decorator(login_not_required, name="dispatch")
class TagListView(APIView):
    """Tags of the logged user."""

    @extend_schema(responses=TagListSerializer)
    def get(self, request):
        """Return the tags in use."""
        data = {"results": actions.tag_names(request.user)}
        return Response(TagListSerializer(data).data)


@method_decorator([login_not_required, ensure_csrf_cookie], name="dispatch")
class CsrfView(APIView):
    """Set the CSRF cookie the front needs before its first POST."""

    permission_classes = [AllowAny]

    @extend_schema(responses={204: None})
    def get(self, request):  # noqa: ARG002
        """Return no content; the cookie is the point."""
        return Response(status=204)
