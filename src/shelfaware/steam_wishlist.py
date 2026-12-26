"""The Steam wishlist as "Quero jogar", both ways (spec 0015, part B).

A game put on the wishlist comes into the library once. Taken off it, the game
leaves only if the wishlist is all that put it there: not bought, and nothing of
the user's on it. A list that comes empty, or does not come, removes nothing:
Steam answers the same for an empty list and for a hidden one.
"""

import logging
import time

import requests
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.views.decorators.debug import sensitive_variables
from simple_history.utils import bulk_create_with_history

from app.models import Game, Status
from app.providers import services
from lists.models import CustomListItem
from shelfaware import actions, states, steam_web
from shelfaware.models import (
    Favorite,
    PlayedPlatform,
    SteamGame,
    SteamWish,
    SteamWishlist,
    TaggedItem,
    TitleState,
)
from shelfaware.steam_web import SteamError

logger = logging.getLogger(__name__)

State = SteamWishlist.State
# This many games in a row without an answer: the rest waits.
MOST_FAILURES = 3


@sensitive_variables("key")
def _listed(key, steam_id):
    """Return the Steam numbers on the wishlist."""
    answer = steam_web.ask(
        "IWishlistService/GetWishlist/v1/",
        key,
        {"steamid": steam_id},
    )
    rows = answer.get("items")
    return {
        row["appid"]
        for row in (rows if isinstance(rows, list) else [])
        if isinstance(row, dict) and isinstance(row.get("appid"), int)
        if row["appid"] > 0
    }


def _say(account, state):
    with transaction.atomic():
        if steam_web.connected(account):
            SteamWishlist.objects.update_or_create(
                account=account,
                defaults={"state": state},
            )


@sensitive_variables("key")
def update(account, key, find_item, deadline):
    """Bring the library in line with the wishlist; tell whether all was done.

    `find_item` returns the title of a Steam game, or None.
    """
    try:
        listed = _listed(key, account.steam_id)
    except SteamError:
        _say(account, State.MISSING)
        return True
    if not listed:
        _say(account, State.EMPTY)
        return True
    _record(account, listed)
    return _bring(account, find_item, deadline)


@transaction.atomic
def _record(account, listed):
    """Note what is on the list now, and undo what was taken off it."""
    if not steam_web.connected(account):
        return
    user = account.user
    wishes = {wish.app_id: wish for wish in SteamWish.objects.filter(user=user)}
    SteamWish.objects.bulk_create(
        [SteamWish(user=user, app_id=app_id) for app_id in listed - set(wishes)],
    )
    staying = [wish for app_id, wish in wishes.items() if app_id in listed]
    gone = [wish for app_id, wish in wishes.items() if app_id not in listed]
    left = []
    for wish in gone:
        if wish.item_id and wish.entry_id:
            # Another edition of the same game is still wished for.
            other = next((one for one in staying if one.item_id == wish.item_id), None)
            if other:
                other.entry_id = wish.entry_id
                other.save(update_fields=["entry_id"])
            elif _leaves(user, wish):
                left.append(_remove(user, wish))
        wish.delete()
    _tell(account, left)


def _tell(account, left):
    """Keep what the card has to say about the list."""
    values = {"state": State.OK}
    if left:
        values |= {"left": left, "left_at": timezone.now()}
    SteamWishlist.objects.update_or_create(account=account, defaults=values)


def _bring(account, find_item, deadline):
    """Put in the library what is on the list and not there yet, once."""
    stale = timezone.now() - steam_web.MATCH_AGAIN
    waiting = SteamWish.objects.filter(
        Q(matched_at__isnull=True) | Q(matched_at__lt=stale),
        user=account.user,
        handled=False,
    ).order_by("app_id")
    failures = 0
    for wish in list(waiting):
        if deadline and time.monotonic() >= deadline:
            return False
        try:
            item = find_item(wish)
        except (services.ProviderAPIError, requests.RequestException):
            logger.warning("IGDB did not answer while recognising a wishlist")
            failures += 1
            # One game alone waits for the next day; several mean IGDB is down.
            if failures == MOST_FAILURES:
                return False
        else:
            failures = 0
            _put(account, wish, item)
    return True


@transaction.atomic
def _put(account, wish, item):
    if not steam_web.connected(account):
        return
    wish.item = item
    wish.matched_at = timezone.now()
    if item:
        # Already in the library: nothing changes, now or when it leaves the list.
        if not Game.objects.filter(user=account.user, item=item).exists():
            entry = Game(
                item=item,
                user=account.user,
                status=Status.PLANNING.value,
                progress=0,
            )
            # As the imports do: nothing is asked of the providers.
            bulk_create_with_history([entry], Game, default_user=account.user)
            # A status of ours from before it left the library does not return.
            states.put(account.user, item, None)
            wish.entry_id = Game.objects.get(user=account.user, item=item).pk
        wish.handled = True
    wish.save(update_fields=["item", "matched_at", "handled", "entry_id"])


def _bought(user, wish):
    return (
        SteamGame.objects.filter(user=user, owned=True)
        .filter(Q(app_id=wish.app_id) | Q(item_id=wish.item_id))
        .exists()
    )


def _untouched(user, item_id, entry_id):
    """Tell whether the entry the list created is still all there is."""
    entries = list(Game.objects.filter(user=user, item_id=item_id))
    if len(entries) != 1 or entries[0].pk != entry_id:
        return False
    entry = entries[0]
    if (
        entry.status != Status.PLANNING.value
        or entry.progress
        or entry.score is not None
        or entry.notes
        or entry.start_date
        or entry.end_date
        # Saved again since: a status given and taken back counts too.
        or entry.history.count() > 1
    ):
        return False
    marks = (
        TitleState.objects.filter(user=user),
        Favorite.objects.filter(user=user),
        PlayedPlatform.objects.filter(user=user),
        TaggedItem.objects.filter(tag__user=user),
        CustomListItem.objects.filter(
            Q(custom_list__owner=user) | Q(custom_list__collaborators=user),
        ),
    )
    return not any(found.filter(item_id=item_id).exists() for found in marks)


def _leaves(user, wish):
    return not _bought(user, wish) and _untouched(user, wish.item_id, wish.entry_id)


def _remove(user, wish):
    """Take the title out of the library; return its name."""
    title = wish.item.title
    actions.remove_title(user, wish.item_id)
    return title


def _brought(user):
    return SteamWish.objects.filter(
        user=user,
        item__isnull=False,
        entry_id__isnull=False,
    ).select_related("item")


def removable(user):
    """Count the games the list brought that could leave with it."""
    return sum(_leaves(user, wish) for wish in _brought(user))


@transaction.atomic
def remove_brought(account):
    """Do what an empty list alone does not: the user confirmed it is empty."""
    user = account.user
    if not SteamWishlist.objects.filter(account=account, state=State.EMPTY).exists():
        return
    left = []
    for wish in _brought(user):
        if _leaves(user, wish):
            left.append(_remove(user, wish))
            wish.delete()
    if left:
        SteamWishlist.objects.filter(account=account).update(
            left=left,
            left_at=timezone.now(),
        )


def forget(user):
    """Delete what is known of the user's wishlist; the library stays."""
    SteamWish.objects.filter(user=user).delete()
