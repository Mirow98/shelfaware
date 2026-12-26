"""The achievements of the Steam games of the library (spec 0015, part B).

Only a game whose hours grew since it was last asked is asked again, and the
page of a title reads what is stored: it never waits for Steam. What a game has
is the same for everyone and kept once; what each person unlocked is theirs.
"""

import re
import time
from datetime import UTC, datetime

import requests
from django.db import transaction
from django.utils import timezone
from django.views.decorators.debug import sensitive_variables

from shelfaware import gallery, steam_web
from shelfaware.models import (
    SteamAchievement,
    SteamAchievementCheck,
    SteamGame,
    SteamUnlock,
)
from shelfaware.steam_web import Problem, SteamError

# The languages of the interface, as Steam calls them.
LANGUAGES = (("pt", "brazilian"), ("en", "english"))
# This many games in a row without an answer: the rest waits.
MOST_FAILURES = 3
# Only pictures of Steam's own servers, in the formats covers are opened in.
ICON = re.compile(
    r"https://(?:(?:[a-z0-9-]+\.)+steamstatic\.com|steamcdn-a\.akamaihd\.net|"
    rf"media\.steampowered\.com)/(?:[A-Za-z0-9_-]+/)*{gallery.FILE}",
)


# --- Asking -----------------------------------------------------------------


@sensitive_variables("key")
def _unlocked(key, steam_id, app_id, language):
    """Return every achievement of a game and whether this account has it."""
    response = steam_web.request(
        "ISteamUserStats/GetPlayerAchievements/v1/",
        key,
        {"steamid": steam_id, "appid": app_id, "l": language},
    )
    # A game without achievements answers with a bad request.
    if response.status_code == requests.codes.bad_request:
        return []
    if response.status_code == requests.codes.unauthorized:
        raise SteamError(Problem.KEY)
    if response.status_code == requests.codes.forbidden:
        raise SteamError(Problem.HIDDEN)
    found = steam_web.body(response, "playerstats")
    return [
        row
        for row in gallery.rows(found.get("achievements"))
        if isinstance(row.get("apiname"), str)
    ]


@sensitive_variables("key")
def _described(key, app_id, language):
    """Return what the game's own list says of each achievement, by its name."""
    response = steam_web.request(
        "ISteamUserStats/GetSchemaForGame/v2/",
        key,
        {"appid": app_id, "l": language},
    )
    stats = steam_web.body(response, "game").get("availableGameStats")
    listed = stats.get("achievements") if isinstance(stats, dict) else None
    return {row.get("name"): row for row in gallery.rows(listed)}


@sensitive_variables("key")
def _rarity(key, app_id):
    """Return the share of players with each achievement; none when not told."""
    try:
        response = steam_web.request(
            "ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/",
            key,
            {"gameid": app_id},
        )
        found = steam_web.body(response, "achievementpercentages")
    except SteamError:
        return {}
    shares = {}
    for row in gallery.rows(found.get("achievements")):
        try:
            share = float(row.get("percent"))
        except (TypeError, ValueError):
            continue
        if 0 <= share <= 100:  # noqa: PLR2004
            shares[row.get("name")] = share
    return shares


def _text(value):
    return value if isinstance(value, str) else ""


def _icon(value):
    return value if gallery.matches(ICON, value) and len(value) <= 300 else ""  # noqa: PLR2004


# --- Updating ---------------------------------------------------------------


def _due(user):
    """Return the games to ask about, the ones never asked and most played first."""
    games = SteamGame.objects.filter(
        user=user,
        owned=True,
        item__isnull=False,
        applied__isnull=False,
        total__gt=0,
    )
    checks = {
        check.app_id: check for check in SteamAchievementCheck.objects.filter(user=user)
    }
    before = timezone.now() - steam_web.RETRY
    due = []
    for game in games:
        check = checks.get(game.app_id)
        if check is None:
            due.append(game)
            continue
        # One Steam did not answer about waits a little; an answered one does not.
        failed = check.updated_at is None or check.tried_at > check.updated_at
        grown = check.minutes is None or game.total > check.minutes
        if grown and not (failed and check.tried_at >= before):
            due.append(game)
    return sorted(
        due,
        key=lambda game: (game.app_id in checks, -game.total, game.app_id),
    )


@sensitive_variables("key")
def update(account, key, deadline):
    """Ask about the games played since last time; tell whether none is left."""
    failures = 0
    for game in _due(account.user):
        if deadline and time.monotonic() >= deadline:
            return False
        try:
            _check(account, key, game)
        except SteamError as error:
            _tried(account, game)
            failures += 1
            if error.reason == Problem.BUSY or failures == MOST_FAILURES:
                return False
        else:
            failures = 0
    return True


def _tried(account, game):
    """Note a game Steam did not answer about, so others go first."""
    with transaction.atomic():
        if steam_web.connected(account):
            SteamAchievementCheck.objects.update_or_create(
                user=account.user,
                app_id=game.app_id,
                defaults={"tried_at": timezone.now()},
            )


@sensitive_variables("key")
def _check(account, key, game):
    """Ask about one game and keep what Steam said."""
    app_id = game.app_id
    mine = _unlocked(key, account.steam_id, app_id, LANGUAGES[0][1])
    names = [row["apiname"][:200] for row in mine]
    known = set(
        SteamAchievement.objects.filter(app_id=app_id).values_list(
            "api_name",
            flat=True,
        ),
    )
    listed = {}
    if set(names) - known:
        listed = {code: _described(key, app_id, name) for code, name in LANGUAGES}
        # The list leaves the secret ones without a description.
        if any(
            row.get("hidden") and not row.get("description")
            for row in listed["en"].values()
        ):
            for row in _unlocked(key, account.steam_id, app_id, LANGUAGES[1][1]):
                entry = listed["en"].get(row["apiname"])
                if entry and not entry.get("description"):
                    entry["description"] = row.get("description")
    shares = _rarity(key, app_id) if names else {}
    with transaction.atomic():
        if not steam_web.connected(account):
            return
        _keep_list(app_id, mine, listed, shares)
        _keep_unlocked(account.user, app_id, mine)
        now = timezone.now()
        SteamAchievementCheck.objects.update_or_create(
            user=account.user,
            app_id=app_id,
            defaults={"minutes": game.total, "tried_at": now, "updated_at": now},
        )


def _keep_list(app_id, mine, listed, shares):
    """Keep what the game has: the same for everyone."""
    stored = {
        one.api_name: one for one in SteamAchievement.objects.filter(app_id=app_id)
    }
    for row in mine:
        name = row["apiname"][:200]
        one = stored.pop(name, None) or SteamAchievement(app_id=app_id, api_name=name)
        if listed:
            pt = listed["pt"].get(name) or {}
            en = listed["en"].get(name) or {}
            one.name_pt = _text(pt.get("displayName") or row.get("name"))[:200]
            one.name_en = _text(en.get("displayName"))[:200]
            one.description_pt = _text(
                pt.get("description") or row.get("description"),
            )
            one.description_en = _text(en.get("description"))
            one.hidden = bool(pt.get("hidden") or en.get("hidden"))
            one.icon = _icon(pt.get("icon") or en.get("icon"))
            one.icon_locked = _icon(pt.get("icongray") or en.get("icongray"))
        elif not one.description_pt:
            # A secret one says what it is once unlocked.
            one.description_pt = _text(row.get("description"))
        one.rarity = shares.get(name, one.rarity)
        one.save()
    # Taken out of the game.
    if mine:
        SteamAchievement.objects.filter(
            pk__in=[one.pk for one in stored.values()],
        ).delete()


def _keep_unlocked(user, app_id, mine):
    have = {
        row["apiname"][:200]: row.get("unlocktime")
        for row in mine
        if row.get("achieved")
    }
    SteamUnlock.objects.filter(user=user, achievement__app_id=app_id).delete()
    found = SteamAchievement.objects.filter(app_id=app_id, api_name__in=have)
    SteamUnlock.objects.bulk_create(
        [
            SteamUnlock(
                user=user,
                achievement=one,
                unlocked_at=_when(have[one.api_name]),
            )
            for one in found
        ],
    )


def _when(timestamp):
    try:
        return datetime.fromtimestamp(timestamp, tz=UTC) if timestamp else None
    except (TypeError, ValueError, OverflowError, OSError):
        return None


def forget(user):
    """Delete what is the user's; the lists of the games stay."""
    SteamUnlock.objects.filter(user=user).delete()
    SteamAchievementCheck.objects.filter(user=user).delete()


# --- What the page of a title says ------------------------------------------


def of(user, item_id):
    """Return the achievements of a title as stored, or None without any."""
    apps = SteamGame.objects.filter(user=user, item_id=item_id, owned=True)
    checked = dict(
        SteamAchievementCheck.objects.filter(
            user=user,
            app_id__in=apps.values("app_id"),
            updated_at__isnull=False,
        ).values_list("app_id", "updated_at"),
    )
    listed = list(SteamAchievement.objects.filter(app_id__in=checked))
    if not listed:
        return None
    unlocked = dict(
        SteamUnlock.objects.filter(
            user=user,
            achievement__app_id__in=checked,
        ).values_list("achievement_id", "unlocked_at"),
    )

    def order(one):
        # Unlocked first, the latest first; then the others, the commonest first.
        if one.pk in unlocked:
            when = unlocked[one.pk]
            return (0, -when.timestamp() if when else 0, one.pk)
        return (1, -(one.rarity or 0), one.pk)

    return {
        "unlocked": len(unlocked),
        "total": len(listed),
        "updated_at": max(checked.values()),
        "items": [
            {
                "name_pt": one.name_pt or one.name_en or one.api_name,
                "name_en": one.name_en or one.name_pt or one.api_name,
                "description_pt": one.description_pt or one.description_en,
                "description_en": one.description_en or one.description_pt,
                "hidden": one.hidden,
                "unlocked": one.pk in unlocked,
                "unlocked_at": unlocked.get(one.pk),
                "icon": (one.icon if one.pk in unlocked else one.icon_locked) or None,
                "rarity": one.rarity,
            }
            for one in sorted(listed, key=order)
        ],
    }
