"""Games kept up to date by the Steam account each user connects (spec 0015).

The key of a user goes to Steam in a header, so it is in no address: the errors
of `requests` and of the logs carry addresses. Nothing here raises or logs what
Steam was asked, only why it did not work.

Every game of the account is in the library: what is there is topped up, never
lowered, and what is missing comes in once. Hours that grow count on the day
Steam says the game was last played; of the ones from before, only those of the
last two weeks do, as Steam places no others in time.
"""

import logging
import time
from datetime import UTC, datetime, timedelta

import requests
from cryptography.fernet import InvalidToken
from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.views.decorators.debug import sensitive_variables
from simple_history.utils import bulk_create_with_history

from app.models import Game, Item, MediaTypes, Sources, Status
from app.providers import services
from app.providers.igdb import ExternalGameSource, external_game
from integrations.imports.helpers import decrypt, encrypt
from shelfaware import states
from shelfaware.activity import seen_on
from shelfaware.models import PlayedPlatform, SteamAccount, SteamGame

logger = logging.getLogger(__name__)

BASE_URL = "https://api.steampowered.com"
# The name IGDB gives it, which the platforms of a game use.
PC = "PC (Microsoft Windows)"
DAY = timedelta(days=1)
RETRY = timedelta(hours=1)
# Played this lately, a game that comes in is being played; before, paused.
RECENT = timedelta(days=14)
# A game IGDB did not know may have been added there since.
MATCH_AGAIN = timedelta(days=7)
LOCK_SECONDS = 600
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
def _ask(path, key, params):
    """Return Steam's answer to one request."""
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
    if response.status_code in (401, 403):
        raise SteamError(Problem.KEY)
    if response.status_code == requests.codes.too_many_requests:
        raise SteamError(Problem.BUSY)
    if response.status_code != requests.codes.ok:
        raise SteamError(Problem.DOWN)
    try:
        return response.json()["response"]
    except (ValueError, KeyError, TypeError):
        raise SteamError(Problem.DOWN) from None


def _profile_name(key, steam_id):
    answer = _ask("ISteamUser/GetPlayerSummaries/v2/", key, {"steamids": steam_id})
    players = answer.get("players") or []
    if not players:
        reason = "id"
        raise SteamError(reason)
    return str(players[0].get("personaname") or "")[:100]


def _owned_games(key, steam_id):
    answer = _ask(
        "IPlayerService/GetOwnedGames/v1/",
        key,
        {
            "steamid": steam_id,
            "include_appinfo": 1,
            "include_played_free_games": 1,
            "format": "json",
        },
    )
    # A hidden library answers with nothing at all, an empty one with a count.
    if "games" not in answer and answer.get("game_count") != 0:
        raise SteamError(Problem.HIDDEN)
    return answer.get("games") or []


# --- Connecting -------------------------------------------------------------


@sensitive_variables("key")
def connect(user, key, steam_id):
    """Try the key and the account on Steam, then keep them.

    Raise SteamError, and change nothing, when either does not work.
    """
    name = _profile_name(key, steam_id)
    _owned_games(key, steam_id)
    with transaction.atomic():
        before = SteamAccount.objects.filter(user=user).first()
        if before and before.steam_id != steam_id:
            disconnect(user)
        account, _ = SteamAccount.objects.update_or_create(
            user=user,
            defaults={
                "key": encrypt(key),
                "steam_id": steam_id,
                "profile_name": name,
                "asked_at": timezone.now(),
                "problem": Problem.NONE,
                "pending": True,
            },
        )
    return account


@transaction.atomic
def disconnect(user):
    """Forget the key, the account and what Steam said. The library stays."""
    SteamGame.objects.filter(user=user).delete()
    SteamAccount.objects.filter(user=user).delete()


# --- Updating ---------------------------------------------------------------


def due():
    """Return the accounts to update now."""
    now = timezone.now()
    return SteamAccount.objects.filter(
        Q(asked_at__isnull=False)
        | Q(tried_at__isnull=True)
        | Q(tried_at__lt=now - DAY)
        | Q(problem=Problem.NONE, pending=True)
        | Q(problem__in=[Problem.BUSY, Problem.DOWN], tried_at__lt=now - RETRY),
    ).order_by("tried_at")


def update(account, seconds=None):
    """Read the games of an account and bring the library up to date.

    Recognising many games takes more than one run: `seconds` limits it.
    """
    lock = f"shelfaware_steam_{account.pk}"
    if not cache.add(lock, 1, LOCK_SECONDS):
        return
    try:
        _update(account, time.monotonic() + seconds if seconds else None)
    finally:
        cache.delete(lock)


@sensitive_variables("key")
def _update(account, deadline):
    mine = SteamAccount.objects.filter(pk=account.pk)
    try:
        key = decrypt(account.key)
        games = _owned_games(key, account.steam_id)
    except InvalidToken:
        # The instance's secret changed.
        mine.update(problem=Problem.KEY, tried_at=timezone.now(), asked_at=None)
        return
    except SteamError as error:
        mine.update(problem=error.reason, tried_at=timezone.now(), asked_at=None)
        return
    if not _record(account, games):
        return
    recognised_all = _match(account.user, deadline)
    _apply(account)
    now = timezone.now()
    mine.update(
        problem=Problem.NONE,
        tried_at=now,
        updated_at=now,
        asked_at=None,
        pending=not recognised_all,
    )


def _connected(account):
    """Tell whether it was not disconnected while Steam was being asked."""
    return SteamAccount.objects.filter(
        pk=account.pk,
        steam_id=account.steam_id,
    ).exists()


def _when(timestamp):
    return datetime.fromtimestamp(timestamp, tz=UTC) if timestamp else None


@transaction.atomic
def _record(account, games):
    """Store what Steam said of each game."""
    if not _connected(account):
        return False
    # Nothing was bought the first time: it is what the account already had.
    first = account.updated_at is None
    rows = {row.app_id: row for row in SteamGame.objects.filter(user=account.user)}
    added, changed = [], []
    for app_id, game in {one["appid"]: one for one in games}.items():
        row = rows.pop(app_id, None)
        if row is None:
            row = SteamGame(user=account.user, app_id=app_id, bought=not first)
            added.append(row)
        else:
            changed.append(row)
        row.name = str(game.get("name") or row.name or app_id)[:200]
        row.owned = True
        row.total = game.get("playtime_forever") or 0
        row.last_played = _when(game.get("rtime_last_played")) or row.last_played
        row.recent = game.get("playtime_2weeks") or 0
    # A list cut short would be taken for games given back.
    if games:
        for row in rows.values():
            row.owned = False
            changed.append(row)
    SteamGame.objects.bulk_create(added)
    SteamGame.objects.bulk_update(
        changed,
        ["name", "owned", "total", "last_played", "recent"],
    )
    return True


def _match(user, deadline):
    """Recognise games on IGDB, the most played first; tell whether all were."""
    waiting = SteamGame.objects.filter(
        Q(matched_at__isnull=True) | Q(matched_at__lt=timezone.now() - MATCH_AGAIN),
        user=user,
        item__isnull=True,
        owned=True,
    ).order_by("-total", "app_id")
    for row in list(waiting):
        if deadline and time.monotonic() >= deadline:
            return False
        try:
            item = _item(row)
        except (services.ProviderAPIError, requests.RequestException):
            logger.warning("IGDB did not answer while recognising Steam games")
            return False
        SteamGame.objects.filter(pk=row.pk).update(
            item=item,
            matched_at=timezone.now(),
        )
    return True


def _item(row):
    """Return the title of a Steam game, by its number, or None."""
    found = external_game(str(row.app_id), ExternalGameSource.STEAM)
    if not found:
        return None
    ours = {
        "media_id": str(found),
        "source": Sources.IGDB.value,
        "media_type": MediaTypes.GAME.value,
    }
    item = Item.objects.filter(**ours).first()
    if item:
        return item
    details = services.get_media_metadata(
        MediaTypes.GAME.value,
        str(found),
        Sources.IGDB.value,
    )
    return Item.objects.get_or_create(
        **ours,
        defaults={
            "title": details.get("title") or row.name,
            "image": details.get("image") or settings.IMG_NONE,
        },
    )[0]


def _apply(account):
    """Carry what Steam said to the library, one title at a time."""
    rows = SteamGame.objects.filter(user=account.user, item__isnull=False, owned=True)
    by_item = {}
    for row in rows.select_related("item"):
        by_item.setdefault(row.item_id, []).append(row)
    for item_rows in by_item.values():
        try:
            with transaction.atomic():
                if not _connected(account):
                    return
                _apply_title(account.user, item_rows)
        except (services.ProviderAPIError, requests.RequestException):
            # Yamtrack asks the provider while saving: it is tried next time.
            logger.warning("A game could not be saved while updating from Steam")


def _entries(user, item):
    return list(
        Game.objects.filter(user=user, item=item).order_by("created_at", "id"),
    )


def _apply_title(user, rows):
    """Apply the games of one title: two editions add up."""
    item = rows[0].item
    entries = _entries(user, item)
    if not entries:
        if not any(row.to_bring for row in rows):
            # Removed here: it stays out, and starts over if added again.
            _save_rows(rows, applied=None, pc_marked=False, bought=False)
            return
        _create(user, item, rows)
        entries = _entries(user, item)

    _carry(entries[-1], rows, sum(entry.progress for entry in entries))
    mark = any(row.total for row in rows) and not any(row.pc_marked for row in rows)
    if mark:
        PlayedPlatform.objects.get_or_create(user=user, item=item, name=PC)
    for row in rows:
        row.applied = row.total
        row.to_bring = row.bought = False
        row.pc_marked = row.pc_marked or mark
    SteamGame.objects.bulk_update(
        rows,
        ["applied", "to_bring", "bought", "pc_marked"],
    )


def _carry(latest, rows, have):
    """Add to the latest entry the hours of Steam it does not have yet."""
    # Played since the last update.
    for row in rows:
        if row.applied is not None and row.total > row.applied:
            grown = row.total - row.applied
            have += _add(latest, grown, row.last_played, played=True)
    _top_up(latest, [row for row in rows if not row.bought], have)
    # Bought since connecting: all of it was played since.
    for row in rows:
        if row.applied is None and row.bought and row.total:
            _add(latest, row.total, row.last_played, played=True)


def _top_up(latest, rows, have):
    """Bring the hours up to Steam's, for what is seen for the first time."""
    first = [row for row in rows if row.applied is None]
    if not first:
        return
    missing = sum(row.total for row in rows) - have
    for row in first:
        lately = min(row.recent, missing) if row.last_played else 0
        if lately > 0:
            missing -= _add(latest, lately, row.last_played)
    if missing > 0:
        _add(latest, missing, None)


def _save_rows(rows, **values):
    changed = [
        row
        for row in rows
        if any(getattr(row, name) != value for name, value in values.items())
    ]
    for row in changed:
        for name, value in values.items():
            setattr(row, name, value)
    if changed:
        SteamGame.objects.bulk_update(changed, list(values))


def _create(user, item, rows):
    """Put a missing game in the library, with no hours yet.

    Never played: owned. Played lately, or bought and played: in progress.
    Played before that: paused.
    """
    played = any(row.total for row in rows)
    last = max((row.last_played for row in rows if row.last_played), default=None)
    bought = any(row.bought for row in rows)
    if not played:
        status = Status.PLANNING
    elif not bought and last and timezone.now() - last > RECENT:
        status = Status.PAUSED
    else:
        status = Status.IN_PROGRESS
    entry = Game(
        item=item,
        user=user,
        status=status.value,
        progress=0,
        # When an older game was started is not known.
        start_date=last if bought and played else None,
    )
    # As the imports do: nothing is asked of the providers.
    bulk_create_with_history([entry], Game, default_user=user)
    states.put(user, item, None if played else states.OWNED)


def _add(entry, minutes, when, *, played=False):
    """Add minutes to an entry, on the day given; return them.

    With `played` they are a session since the last update: the status moves,
    and without a day they count today. Else they are hours of before, which
    count on no day when there is none.
    """
    # A fresh instance each time: the reason given to one save stays on it.
    media = Game.objects.select_related("item", "user").get(pk=entry.pk)
    media.progress += minutes
    if when or not played:
        media._change_reason = seen_on(when)
    if played and media.status in (Status.PLANNING.value, Status.PAUSED.value):
        media.status = Status.IN_PROGRESS.value
        media.start_date = media.start_date or when or timezone.now()
    media.save()
    return minutes


# --- What the card and the library say --------------------------------------


def unrecognised(user):
    """Return the names of the owned games IGDB did not know."""
    rows = SteamGame.objects.filter(
        user=user,
        owned=True,
        item__isnull=True,
        matched_at__isnull=False,
    )
    return list(rows.values_list("name", flat=True))
