"""The key of a connected browser, and the limit on trying codes.

Declared only in the views of api/link.py: in the default list, the key would
open the whole API.
"""

from django.utils import timezone
from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.throttling import SimpleRateThrottle

from shelfaware.models import ExtensionLink
from shelfaware.streaming import link


class LinkAuthentication(BaseAuthentication):
    """`Authorization: Bearer <key>`; `request.auth` is the connection."""

    def authenticate(self, request):
        """Return the user of the key and the connection."""
        words = get_authorization_header(request).split()
        if not words or words[0].lower() != b"bearer":
            return None
        found = None
        if len(words) == 2:  # noqa: PLR2004
            found = (
                ExtensionLink.objects.select_related("user")
                .filter(
                    key_digest=link.digest(words[1].decode("latin-1")),
                    user__is_active=True,
                )
                .first()
            )
        if not found:
            raise AuthenticationFailed
        ExtensionLink.objects.filter(pk=found.pk).update(last_used_at=timezone.now())
        return found.user, found

    def authenticate_header(self, request):  # noqa: ARG002
        """Make a refusal a 401."""
        return "Bearer"


class LinkScheme(OpenApiAuthenticationExtension):
    """How the schema describes the key."""

    target_class = LinkAuthentication
    name = "extensionKey"

    def get_security_definition(self, auto_schema):  # noqa: ARG002
        """Say it is a bearer token."""
        return {"type": "http", "scheme": "bearer"}


class PairThrottle(SimpleRateThrottle):
    """Limit the codes tried from one address."""

    rate = "10/hour"

    def get_cache_key(self, request, view):  # noqa: ARG002
        """Count by address."""
        # The proxy of the image appends the real address at the end.
        forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
        address = forwarded.split(",")[-1].strip() or request.META.get("REMOTE_ADDR")
        return f"throttle_pair_{address}"
