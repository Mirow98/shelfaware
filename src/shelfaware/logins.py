"""Trakt, SIMKL and AniList logins started from the app come back to it (spec 0018).

The addresses registered at each service are Yamtrack's, and its views still do
the work. What changes is where the browser ends up: a login started on
Yamtrack's page is left as it was.
"""

import logging
from dataclasses import dataclass
from types import SimpleNamespace
from urllib.parse import parse_qs, urlencode, urlsplit

from django.conf import settings
from django.contrib import messages
from django.shortcuts import redirect
from django.urls import reverse
from django.views.decorators.http import require_GET

from app import helpers as app_helpers
from integrations import views

logger = logging.getLogger(__name__)

# The logins started here and not yet back: state sent to the service -> what
# was asked.
SESSION_KEY = "shelfaware_logins"
# More than this in one session is someone pressing the button again and again.
MOST_PENDING = 5


@dataclass(frozen=True)
class Login:
    """One service that is entered by logging in on it."""

    name: str
    # Yamtrack's view that sends the browser there, and the one it comes back to.
    start: str
    finish: str
    # The settings that hold the application registered at the service.
    credentials: tuple[str, str]


LOGINS = {
    "trakt": Login(
        "Trakt",
        "trakt_oauth",
        "import_trakt_private",
        ("TRAKT_API", "TRAKT_API_SECRET"),
    ),
    "simkl": Login(
        "SIMKL",
        "simkl_oauth",
        "import_simkl_private",
        ("SIMKL_ID", "SIMKL_SECRET"),
    ),
    "anilist": Login(
        "AniList",
        "anilist_oauth",
        "import_anilist_private",
        ("ANILIST_ID", "ANILIST_SECRET"),
    ),
}


class Heard:
    """Stands for Django's messages, and keeps the errors instead of showing."""

    def __init__(self):
        self.problems = []

    def add(self, level, message, extra_tags=""):  # noqa: ARG002
        """Take what `django.contrib.messages` writes."""
        if level >= messages.ERROR:
            self.problems.append(str(message))


def asker(user):
    """Stand for the request of a Yamtrack function that only writes messages.

    Return it and what it will have heard.
    """
    heard = Heard()
    return SimpleNamespace(user=user, _messages=heard), heard


def ready(service):
    """Say whether the instance has an application registered for the service."""
    return all(getattr(settings, name) for name in LOGINS[service].credentials)


def callback_url(request, service):
    """Return the address to register at the service."""
    path = reverse(LOGINS[service].finish)
    return app_helpers.build_absolute_app_url(request, path)


def start(request, service):
    """Return where to send the browser, from a POST with what to import."""
    response = getattr(views, LOGINS[service].start)(request)
    [state] = parse_qs(urlsplit(response.url).query)["state"]
    pending = request.session.get(SESSION_KEY, {})
    pending[state] = {"service": service, "frequency": request.POST["frequency"]}
    request.session[SESSION_KEY] = dict(list(pending.items())[-MOST_PENDING:])
    return response.url


def _outcome(request, service, frequency):
    """Run Yamtrack's view and tell how it went."""
    if not request.GET.get("code"):
        return "failed"  # refused on the service's page

    heard = Heard()
    kept, request._messages = request._messages, heard
    try:
        getattr(views, LOGINS[service].finish)(request)
    except Exception as error:  # noqa: BLE001 - any failure goes back to the app
        # Only the kind: the text of a request error can carry the code.
        logger.warning(
            "The %s login did not finish: %s",
            service,
            type(error).__name__,
        )
        return "failed"
    finally:
        request._messages = kept

    if heard.problems:
        scheduled = any("already scheduled" in problem for problem in heard.problems)
        return "duplicate" if scheduled else "failed"
    return "queued" if frequency == "once" else "scheduled"


def finish(service):
    """Make the view the service sends the browser back to."""

    @require_GET
    def view(request):
        pending = request.session.get(SESSION_KEY, {})
        asked = pending.pop(request.GET.get("state", ""), None)
        if not asked or asked["service"] != service:
            return getattr(views, LOGINS[service].finish)(request)

        request.session[SESSION_KEY] = pending
        outcome = _outcome(request, service, asked["frequency"])
        query = urlencode({"login": outcome, "from": service})
        return redirect(f"{reverse('shelfaware_app')}/sincronizacao?{query}")

    return view
