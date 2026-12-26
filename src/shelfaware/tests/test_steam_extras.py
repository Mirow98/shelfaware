"""Spec 0015, part B: achievements and the wishlist.

Steam and IGDB are stand-ins: every name, number and key here is made up.
"""

from datetime import timedelta
from unittest.mock import patch

import requests
from django.utils import timezone

from app.models import Game, Status
from lists.models import CustomList, CustomListItem
from shelfaware import actions, steam
from shelfaware.models import (
    Favorite,
    PlayedPlatform,
    SteamAccount,
    SteamAchievement,
    SteamAchievementCheck,
    SteamGame,
    SteamUnlock,
    SteamWish,
    Tag,
    TaggedItem,
    TitleState,
)
from shelfaware.tests.test_steam import (
    KEY,
    OTHER_ID,
    OTHER_KEY,
    PLAYED,
    STEAM_ID,
    URL,
    Answer,
    FakeSteam,
    SteamTestCase,
)

WISHLIST_URL = f"{URL}wishlist/"
ICON = "https://shared.akamai.steamstatic.com/community_assets/images/apps/10/{}.jpg"


class Raw(Answer):
    """An answer that is not wrapped in "response"."""

    def json(self):
        if self.body is None:
            msg = "not json"
            raise ValueError(msg)
        return self.body


class FakeExtras(FakeSteam):
    """A Steam with achievements and wishlists too."""

    def __init__(self):
        super().__init__()
        # App number to {name: (percent, hidden)}.
        self.achievements = {}
        # (SteamID, app number) to {name: when unlocked}.
        self.unlocked = {}
        self.wishlists = {STEAM_ID: [], OTHER_ID: []}
        # Part of an address to the status it answers.
        self.broken = {}

    def get(self, url, *, params, headers, **kwargs):
        for part, status in self.broken.items():
            if part in url:
                self.asked.append((url, params, headers["x-webapi-key"]))
                return Raw(status)
        for name, answer in (
            ("GetWishlist", self._wishlist),
            ("GetPlayerAchievements", self._mine),
            ("GetSchemaForGame", self._schema),
            ("GetGlobalAchievementPercentages", self._shares),
        ):
            if name in url:
                self.asked.append((url, params, headers["x-webapi-key"]))
                return answer(params)
        return super().get(url, params=params, headers=headers, **kwargs)

    def _wishlist(self, params):
        items = [{"appid": one} for one in self.wishlists[params["steamid"]]]
        return Raw(200, {"response": {"items": items} if items else {}})

    def _mine(self, params):
        listed = self.achievements.get(params["appid"])
        if listed is None:
            return Raw(400, {"playerstats": {"success": False}})
        mine = self.unlocked.get((params["steamid"], params["appid"]), {})
        rows = [
            {
                "apiname": name,
                "achieved": int(name in mine),
                "unlocktime": int(mine[name].timestamp()) if name in mine else 0,
                "name": f"{name} {params['l']}",
                "description": "" if hidden else f"about {name} {params['l']}",
            }
            for name, (_, hidden) in listed.items()
        ]
        return Raw(200, {"playerstats": {"success": True, "achievements": rows}})

    def _schema(self, params):
        rows = [
            {
                "name": name,
                "displayName": f"{name} {params['l']}",
                "hidden": int(hidden),
                "icon": ICON.format(name),
                "icongray": "https://elsewhere.example/locked.jpg"
                if name == "BAD"
                else ICON.format(f"{name}_gray"),
                **({} if hidden else {"description": f"about {name} {params['l']}"}),
            }
            for name, (_, hidden) in self.achievements[params["appid"]].items()
        ]
        return Raw(200, {"game": {"availableGameStats": {"achievements": rows}}})

    def _shares(self, params):
        rows = [
            {"name": name, "percent": str(percent)}
            for name, (percent, _) in self.achievements[params["gameid"]].items()
        ]
        return Raw(200, {"achievementpercentages": {"achievements": rows}})


class ExtrasTestCase(SteamTestCase):
    """The stand-ins of part A, with the rest of Steam."""

    def setUp(self):
        super().setUp()
        self.steam = FakeExtras()
        self.patch("shelfaware.steam.requests.get", self.steam.get)

    def asked(self, part):
        return [params for url, params, _ in self.steam.asked if part in url]

    def card(self):
        return self.client.get(URL).json()["account"]

    def again(self):
        """Read Steam once more, as the day after."""
        SteamAchievementCheck.objects.update(
            tried_at=timezone.now() - timedelta(days=1),
        )
        self.steam.asked.clear()
        self.update()

    def page(self, igdb_id):
        url = f"/api/shelfaware/v1/titles/game/igdb/{igdb_id}/"
        return self.client.get(url).json()["achievements"]


class WishlistTests(ExtrasTestCase):
    def wished(self, *app_ids, steam_id=STEAM_ID):
        self.steam.wishlists[steam_id] = list(app_ids)

    def test_empty_or_missing_removes_nothing(self):
        self.wished(10, 20)
        self.connected()
        self.assertEqual(Game.objects.count(), 2)

        self.wished()
        self.update()

        self.assertEqual(Game.objects.count(), 2)
        card = self.card()["wishlist"]
        self.assertEqual((card["state"], card["removable"]), ("empty", 2))
        for status in (403, 500, 429):
            self.wished(10)
            self.steam.broken = {"GetWishlist": status}
            self.update()
            self.assertEqual(Game.objects.count(), 2)
            self.assertEqual(self.card()["wishlist"]["state"], "missing")
            # The games were read all the same.
            self.assertEqual(self.card()["problem"], "")

    def test_what_is_wished_comes_in_once_as_want_to_play(self):
        self.wished(10, 20, 99)

        self.connected()
        self.update()

        self.assertEqual(Game.objects.count(), 2)
        for number in (110, 120):
            game = self.game(number)
            self.assertEqual((game.status, game.progress), ("Planning", 0))
        self.assertFalse(TitleState.objects.exists())
        self.assertFalse(PlayedPlatform.objects.exists())
        card = self.card()["wishlist"]
        self.assertEqual((card["count"], card["unrecognised"]), (3, [99]))
        self.assertEqual(card["left"], [])

    def test_taken_off_it_leaves_and_is_told(self):
        self.wished(10, 20)
        self.connected()

        self.wished(20)
        self.update()

        self.assertIsNone(self.game(110))
        self.assertIsNotNone(self.game(120))
        card = self.card()["wishlist"]
        self.assertEqual(card["left"], ["IGDB 110"])
        self.assertIsNotNone(card["left_at"])
        # Back on the list, it comes back.
        self.wished(10, 20)
        self.update()
        self.assertIsNotNone(self.game(110))

    def test_bought_it_stays_as_want_to_play(self):
        self.wished(10, 20)
        self.connected()

        self.steam.own(10, 0)
        self.wished(20)
        self.update()

        game = self.game(110)
        self.assertEqual((game.status, game.progress), ("Planning", 0))
        self.assertFalse(TitleState.objects.exists())
        self.assertTrue(SteamGame.objects.get(app_id=10).owned)
        self.assertEqual(self.card()["wishlist"]["left"], [])

    def test_bought_and_played_it_is_in_progress(self):
        self.wished(10)
        self.connected()

        self.steam.own(10, 45, played=PLAYED)
        self.wished()
        self.update()
        self.update()

        game = self.game(110)
        self.assertEqual((game.status, game.progress), ("In progress", 45))
        self.assertEqual(Game.objects.count(), 1)

    def test_touched_in_the_library_it_never_leaves(self):
        numbers = range(1, 9)
        self.igdb = {number: 100 + number for number in numbers}
        self.wished(*numbers)
        self.connected()
        items = {number: self.game(100 + number).item for number in numbers}

        def save(number, **values):
            game = self.game(100 + number)
            for name, value in values.items():
                setattr(game, name, value)
            game.save()

        save(1, score=8)
        save(2, notes="soon")
        save(3, status=Status.DROPPED.value)
        # Given another status and taken back.
        save(3, status=Status.PLANNING.value)
        Favorite.objects.create(user=self.user, item=items[4])
        tag = Tag.objects.create(user=self.user, name="co-op", key="co-op")
        TaggedItem.objects.create(tag=tag, item=items[5])
        mine = CustomList.objects.create(name="x", owner=self.user)
        CustomListItem.objects.create(custom_list=mine, item=items[6])
        TitleState.objects.create(user=self.user, item=items[7], state="Owned")

        self.wished(99)
        self.update()

        self.assertEqual(
            sorted(Game.objects.values_list("item__media_id", flat=True)),
            [str(100 + number) for number in range(1, 8)],
        )
        self.assertEqual(self.card()["wishlist"]["left"], ["IGDB 108"])

    def test_already_there_nothing_changes(self):
        self.have(110, 0, Status.COMPLETED)
        self.have(120)
        self.wished(10, 20)
        self.connected()
        self.assertEqual(self.game(110).status, Status.COMPLETED.value)

        self.wished(99)
        self.update()

        self.assertEqual(Game.objects.count(), 2)

    def test_removed_here_it_does_not_come_back(self):
        self.wished(10)
        self.connected()
        actions.remove_title(self.user, self.game(110).item_id)

        self.update()
        self.update()

        self.assertFalse(Game.objects.exists())

    def test_two_editions_leave_only_with_the_last(self):
        self.igdb |= {20: 110}
        self.wished(10, 20)
        self.connected()
        self.assertEqual(Game.objects.count(), 1)

        self.wished(20)
        self.update()
        self.assertEqual(Game.objects.count(), 1)

        self.wished(99)
        self.update()
        self.assertFalse(Game.objects.exists())

    def test_an_empty_list_is_confirmed_by_hand(self):
        self.wished(10, 20)
        self.connected()
        game = self.game(120)
        game.notes = "mine"
        game.save()
        # Nothing to confirm while the list has games.
        self.assertEqual(self.client.delete(WISHLIST_URL).status_code, 200)
        self.assertEqual(Game.objects.count(), 2)
        self.wished()
        self.update()

        response = self.client.delete(WISHLIST_URL)

        self.assertIsNone(self.game(110))
        self.assertIsNotNone(self.game(120))
        card = response.json()["account"]["wishlist"]
        self.assertEqual((card["left"], card["removable"]), (["IGDB 110"], 0))

    def test_each_account_has_its_own_and_disconnecting_keeps_the_games(self):
        self.wished(10)
        self.wished(20, steam_id=OTHER_ID)
        self.connected()
        self.client.force_login(self.other)
        self.assertEqual(self.client.delete(WISHLIST_URL).status_code, 404)
        self.connect(OTHER_KEY, OTHER_ID)
        self.update(self.other)
        self.assertIsNone(self.game(110, self.other))
        self.assertIsNotNone(self.game(120, self.other))
        self.assertIsNone(self.game(120))

        self.client.delete(URL)

        self.assertIsNotNone(self.game(120, self.other))
        self.assertFalse(SteamWish.objects.filter(user=self.other).exists())
        self.assertTrue(SteamWish.objects.filter(user=self.user).exists())

    def test_one_igdb_cannot_give_does_not_hold_the_rest(self):
        self.wished(10, 20)
        self.steam.achievements[30] = {"ONE": (1, False)}
        self.steam.own(30, 60)
        self.have(130)

        def find(app_id, source):
            if app_id == "10":
                raise requests.ConnectionError
            return self.igdb.get(int(app_id))

        with patch("shelfaware.steam.external_game", find):
            self.connected()

        self.assertIsNotNone(self.game(120))
        self.assertEqual(self.page(130)["total"], 1)
        self.assertFalse(self.card()["working"])
        self.update()
        self.assertIsNotNone(self.game(110))

    def test_a_status_of_ours_from_before_does_not_return(self):
        item = self.have(110).item
        Game.objects.all().delete()
        TitleState.objects.create(user=self.user, item=item, state="Owned")
        self.wished(10)

        self.connected()

        self.assertFalse(TitleState.objects.exists())

    def test_many_take_more_than_one_run(self):
        self.wished(10, 20)
        self.connect()

        with patch("shelfaware.steam_wishlist.time") as clock:
            clock.monotonic.side_effect = [0, 2000000000]
            steam.update(SteamAccount.objects.get(), seconds=10**9)

        self.assertEqual(Game.objects.count(), 1)
        self.assertTrue(self.card()["working"])
        self.update()
        self.assertEqual(Game.objects.count(), 2)
        self.assertFalse(self.card()["working"])


class AchievementTests(ExtrasTestCase):
    def setUp(self):
        super().setUp()
        self.steam.achievements[10] = {
            "COMMON": (80.5, False),
            "RARE": (2.1, False),
            "SECRET": (10, True),
            "BAD": (50, False),
        }
        self.steam.unlocked[STEAM_ID, 10] = {
            "COMMON": PLAYED - timedelta(days=5),
            "RARE": PLAYED,
        }
        self.steam.own(10, 60, played=PLAYED)
        self.have(110)

    def test_what_was_unlocked_shows_latest_first(self):
        self.connected()

        found = self.page(110)

        self.assertEqual((found["unlocked"], found["total"]), (2, 4))
        names = [one["name_en"] for one in found["items"]]
        self.assertEqual(
            names,
            ["RARE english", "COMMON english", "BAD english", "SECRET english"],
        )
        rare, _, bad, secret = found["items"]
        self.assertEqual(rare["name_pt"], "RARE brazilian")
        self.assertEqual(rare["rarity"], 2.1)
        self.assertEqual(rare["icon"], ICON.format("RARE"))
        self.assertIsNotNone(rare["unlocked_at"])
        # Only pictures of Steam's own servers.
        self.assertIsNone(bad["icon"])
        self.assertEqual((secret["hidden"], secret["unlocked"]), (True, False))
        self.assertEqual(secret["icon"], ICON.format("SECRET_gray"))
        # They finish nothing.
        self.assertEqual(self.game(110).status, Status.PLANNING.value)

    def test_asked_again_only_when_the_hours_grow(self):
        self.connected()
        self.again()
        self.assertEqual(self.asked("Achievements"), [])

        self.steam.unlocked[STEAM_ID, 10]["SECRET"] = PLAYED + timedelta(days=1)
        self.steam.own(10, 90, played=PLAYED)
        self.again()

        self.assertEqual(len(self.asked("GetPlayerAchievements")), 1)
        self.assertEqual(self.asked("GetSchemaForGame"), [])
        found = self.page(110)
        self.assertEqual((found["unlocked"], found["total"]), (3, 4))
        secret = found["items"][0]
        # Steam never says what a secret one is.
        self.assertEqual((secret["hidden"], secret["description_pt"]), (True, ""))

    def test_played_again_right_away_it_is_asked_right_away(self):
        self.connected()
        self.steam.own(10, 61)
        self.steam.asked.clear()

        self.update()

        self.assertEqual(len(self.asked("GetPlayerAchievements")), 1)

    def test_a_game_without_any_is_asked_once(self):
        self.steam.own(20, 30)
        self.have(120)
        self.connected()
        self.assertIsNone(self.page(120))
        self.steam.asked.clear()

        self.update()

        self.assertEqual(self.asked("Achievements"), [])

    def test_never_played_and_out_of_the_library_are_not_asked(self):
        self.steam.achievements[20] = {"ONE": (1, False)}
        self.steam.own(20, 0)
        self.have(120)
        self.connected()

        self.assertEqual(
            {one["appid"] for one in self.asked("GetPlayerAchievements")},
            {10},
        )

    def test_steam_down_leaves_what_is_stored(self):
        self.connected()
        before = self.page(110)
        self.steam.own(10, 90)
        self.steam.broken = {"GetPlayerAchievements": 500}

        self.again()

        self.assertEqual(self.page(110), before)
        self.assertEqual(self.card()["problem"], "")

    def test_one_that_fails_does_not_hold_the_others(self):
        self.igdb = {number: 100 + number for number in range(1, 6)}
        self.steam.games[STEAM_ID] = {}
        for number in self.igdb:
            self.steam.achievements[number] = {"ONE": (1, False)}
            self.steam.own(number, 100 - number)
        self.steam.broken = {"GetPlayerAchievements": 403}

        self.connected()

        # Three in a row and the run stops; the next takes the others.
        self.assertEqual(len(self.asked("GetPlayerAchievements")), 3)
        self.assertTrue(self.card()["working"])
        self.steam.broken = {}
        self.steam.asked.clear()
        self.update()
        self.assertEqual(len(self.asked("GetPlayerAchievements")), 2)
        self.assertFalse(self.card()["working"])

    def test_the_key_stays_in_the_header(self):
        self.connected()

        for url, params, _ in self.steam.asked:
            self.assertNotIn(KEY, f"{url} {params}")
        self.assertTrue(self.asked("GetSchemaForGame"))

    def test_each_account_has_its_own_and_disconnecting_forgets(self):
        self.connected()
        self.steam.own(10, 5, steam_id=OTHER_ID)
        self.have(110, user=self.other)
        self.client.force_login(self.other)
        self.connect(OTHER_KEY, OTHER_ID)
        self.assertIsNone(self.page(110))
        self.update(self.other)
        self.assertEqual(self.page(110)["unlocked"], 0)

        self.client.delete(URL)

        self.assertIsNone(self.page(110))
        self.assertFalse(SteamUnlock.objects.filter(user=self.other).exists())
        self.assertEqual(SteamUnlock.objects.filter(user=self.user).count(), 2)
        self.assertEqual(SteamAchievement.objects.count(), 4)
