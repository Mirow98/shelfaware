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
    TagListSerializer,
    TitleChangeSerializer,
    TitleSerializer,
)
from shelfaware.library import describe, library, types_with_titles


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
        except (ProviderAPIError, requests.RequestException):
            # Nothing was saved: the change is one transaction.
            return Response({"detail": "provider unavailable"}, status=503)
        title = describe(request.user, [actions.entry_for(request.user, item_id)])[0]
        return Response(TitleSerializer(title).data)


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
