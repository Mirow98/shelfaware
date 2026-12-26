"""How Steam is asked, and what every part of spec 0015 shares.

The key of a user goes to Steam in a header, so it is in no address: the errors
of `requests` and of the logs carry addresses. Nothing here raises or logs what
Steam was asked, only why it did not work.
"""

from datetime import timedelta

import requests
from django.views.decorators.debug import sensitive_variables

from shelfaware.models import SteamAccount

BASE_URL = "https://api.steampowered.com"
# A game IGDB did not know may have been added there since.
MATCH_AGAIN = timedelta(days=7)
RETRY = timedelta(hours=1)
# Connecting waits for Steam with the page open.
TIMEOUT = 20

Problem = SteamAccount.Problem


class SteamError(Exception):
    """Steam did not give what was asked; `reason` is a short code."""

    def __init__(self, reason):
        """Keep only the reason: never the request."""
        super().__init__(reason)
        self.reason = reason


@sensitive_variables("key")
def request(path, key, params):
    """Make one request; its status is for the caller to read."""
    try:
        response = requests.get(
            f"{BASE_URL}/{path}",
            params=params,
            headers={"x-webapi-key": key},
            timeout=TIMEOUT,
            allow_redirects=False,
        )
    except requests.RequestException:
        raise SteamError(Problem.DOWN) from None
    if response.status_code == requests.codes.too_many_requests:
        raise SteamError(Problem.BUSY)
    return response


def body(response, name):
    """Return the object of that name in an answer that worked."""
    if response.status_code != requests.codes.ok:
        raise SteamError(Problem.DOWN)
    try:
        found = response.json()[name]
    except (ValueError, KeyError, TypeError):
        raise SteamError(Problem.DOWN) from None
    if not isinstance(found, dict):
        raise SteamError(Problem.DOWN)
    return found


@sensitive_variables("key")
def ask(path, key, params):
    """Return Steam's answer to one request."""
    response = request(path, key, params)
    if response.status_code in (401, 403):
        raise SteamError(Problem.KEY)
    return body(response, "response")


def connected(account):
    """Tell whether it was not disconnected while Steam was being asked."""
    return SteamAccount.objects.filter(
        pk=account.pk,
        steam_id=account.steam_id,
    ).exists()
