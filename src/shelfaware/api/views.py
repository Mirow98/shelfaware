from django.contrib.auth.decorators import login_not_required
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from shelfaware.api.serializers import (
    LibraryQuerySerializer,
    LibrarySerializer,
    MeSerializer,
)
from shelfaware.library import library_titles, types_with_titles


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
        """Return titles for a shelf."""
        query = LibraryQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        titles = library_titles(
            request.user,
            media_type=query.validated_data.get("media"),
            limit=query.validated_data["limit"],
        )
        data = {"results": titles, "media_types": types_with_titles(request.user)}
        return Response(LibrarySerializer(data).data)


@method_decorator([login_not_required, ensure_csrf_cookie], name="dispatch")
class CsrfView(APIView):
    """Set the CSRF cookie the front needs before its first POST."""

    permission_classes = [AllowAny]

    @extend_schema(responses={204: None})
    def get(self, request):  # noqa: ARG002
        """Return no content; the cookie is the point."""
        return Response(status=204)
