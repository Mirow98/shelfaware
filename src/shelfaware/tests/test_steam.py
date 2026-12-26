"""Spec 0015, part A: connecting Steam, the hours, the games bought and the mark.

Steam and IGDB are stand-ins: every name, number and key here is made up.
"""

import json
from datetime import UTC, datetime, timedelta
from unittest.mock import patch

import requests
from django.core.cache import cache
from django.utils import timezone
from django_celery_beat.models import CrontabSchedule, PeriodicTask
from simple_history.utils import bulk_create_with_history

from app.models import Game, Item, MediaTypes, Sources, Status
from app.providers import services
from integrations.imports.helpers import decrypt
from shelfaware import actions, activity, steam
from shelfaware.models import PlayedPlatform, SteamAccount, SteamGame, TitleState
from shelfaware.tasks import update_steam
from shelfaware.tests.base import IMAGE, LIBRARY_URL, LibraryTestCase

URL = "/api/shelfaware/v1/sync/steam/"
KEY = "0123456789ABCDEF0123456789ABCDEF"
OTHER_KEY = "FEDCBA9876543210FEDCBA9876543210"
STEAM_ID = "76561190000000001"
OTHER_ID = "76561190000000002"
PLAYED = datetime(2026, 3, 10, 22, 0, tzinfo=UTC)


class Answer:
    """One answer of the stand-in Steam."""

    def __init__(self, status, body=None):
        self.status_code = status
        self.body = body

    def json(self):
        if self.body is None:
            msg = "not json"
            raise ValueError(msg)
        return {"response": self.body}


class FakeSteam:
    """The accounts Steam knows, and what it is asked."""

    def __init__(self):
        self.keys = {KEY: STEAM_ID, OTHER_KEY: OTHER_ID}
        self.games = {STEAM_ID: {}, OTHER_ID: {}}
        self.hidden = False
        self.status = None
        self.asked = []

    def own(
        self,
        app_id,
        minutes=0,
        *,
        name=None,
        played=None,
        recent=0,
        steam_id=STEAM_ID,
    ):
        game = {"appid": app_id, "name": name or f"Game {app_id}"}
        game["playtime_forever"] = minutes
        if recent:
            game["playtime_2weeks"] = recent
        if played:
            game["rtime_last_played"] = int(played.timestamp())
        self.games[steam_id][app_id] = game

    def get(self, url, *, params, headers, **kwargs):
        key = headers["x-webapi-key"]
        self.asked.append((url, params, key))
        if self.status:
            return Answer(self.status)
        if key not in self.keys:
            return Answer(403)
        # No achievements and no wishlist, unless a test gives them.
        if "GetPlayerAchievements" in url:
            return Answer(400)
        if "GetWishlist" in url:
            return Answer(200, {})
        if "GetPlayerSummaries" in url:
            known = params["steamids"] in self.games
            return Answer(200, {"players": [{"personaname": "Ana"}] if known else []})
        if self.hidden:
            return Answer(200, {})
        games = list(self.games[params["steamid"]].values())
        return Answer(200, {"game_count": len(games), "games": games})


class SteamTestCase(LibraryTestCase):
    """A stand-in Steam, and IGDB knowing each game by its number."""

    def setUp(self):
        super().setUp()
        cache.clear()
        self.steam = FakeSteam()
        # Steam number to IGDB number; a game not here is not known there.
        self.igdb = {10: 110, 20: 120, 30: 130, 40: 140}
        self.patch("shelfaware.steam.requests.get", self.steam.get)
        self.patch("shelfaware.steam.external_game", self.external_game)
        self.patch("app.providers.services.get_media_metadata", self.metadata)
        self.patch("app.models.Item.fetch_releases", lambda *a, **k: None)
        self.queued = self.patch("shelfaware.tasks.update_steam.delay")

    def patch(self, target, new=None):
        patcher = patch(target, new) if new else patch(target)
        started = patcher.start()
        self.addCleanup(patcher.stop)
        return started

    def external_game(self, app_id, source):
        return self.igdb.get(int(app_id))

    def metadata(self, media_type, media_id, source, *args, **kwargs):
        return {"title": f"IGDB {media_id}", "image": IMAGE, "max_progress": None}

    def have(self, igdb_id, minutes=0, status=Status.PLANNING, *, user=None):
        """Put a game in a library, as an import does."""
        item, _ = Item.objects.get_or_create(
            media_id=str(igdb_id),
            source=Sources.IGDB.value,
            media_type=MediaTypes.GAME.value,
            defaults={"title": f"IGDB {igdb_id}", "image": IMAGE},
        )
        entry = Game(
            item=item,
            user=user or self.user,
            progress=minutes,
            status=status.value,
        )
        bulk_create_with_history([entry], Game)
        return Game.objects.get(user=user or self.user, item=item)

    def game(self, igdb_id, user=None):
        return Game.objects.filter(
            user=user or self.user,
            item__media_id=str(igdb_id),
        ).first()

    def connect(self, key=KEY, steam_id=STEAM_ID, client=None):
        return (client or self.client).put(
            URL,
            {"key": key, "steam_id": steam_id},
            content_type="application/json",
        )

    def update(self, user=None):
        steam.update(SteamAccount.objects.get(user=user or self.user))

    def connected(self):
        """Connect and read the games a first time."""
        self.assertEqual(self.connect().status_code, 200)
        self.update()

    def dated(self):
        """Return (day, title, minutes) of what counts as played."""
        found = activity.done(
            self.user,
            PLAYED.date() - timedelta(days=400),
            timezone.localdate() + timedelta(days=1),
            [MediaTypes.GAME.value],
        )
        return [(one.day, one.item_id, one.amount) for one in found]


class ConnectTests(SteamTestCase):
    def test_key_is_tried_kept_encrypted_and_never_told(self):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.connect()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["account"]["profile_name"], "Ana")
        account = SteamAccount.objects.get(user=self.user)
        self.assertNotIn(KEY, account.key)
        self.assertEqual(decrypt(account.key), KEY)
        self.queued.assert_called_once_with()
        self.assertNotIn(KEY, response.content.decode())
        self.assertNotIn(KEY, self.client.get(URL).content.decode())
        # In a header: the address is what errors and logs carry.
        for url, params, _ in self.steam.asked:
            self.assertNotIn(KEY, url + json.dumps(params))

    def test_what_does_not_work_says_why_and_stores_nothing(self):
        cases = [
            ({"key": "A" * 32}, "key"),
            ({"key": "short"}, "key"),
            ({"steam_id": "123"}, "id"),
            ({"steam_id": "76561190000000009"}, "id"),
        ]
        for changed, reason in cases:
            with self.subTest(changed=changed):
                response = self.connect(**changed)

                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json(), {"reason": reason})
        self.steam.hidden = True
        self.assertEqual(self.connect().json(), {"reason": "hidden"})
        for status, reason in ((429, "busy"), (500, "down"), (302, "down")):
            self.steam.status = status
            self.assertEqual(self.connect().json(), {"reason": reason})
        self.assertFalse(SteamAccount.objects.exists())

    def test_the_key_of_a_failed_request_is_not_logged(self):
        def fail(url, **kwargs):
            raise requests.ConnectionError(f"{url} {kwargs['headers']}")

        with patch("shelfaware.steam.requests.get", fail), self.assertLogs() as logs:
            response = self.connect()
            # So there is something to look at.
            steam.logger.warning("end")

        self.assertEqual(response.json(), {"reason": "down"})
        self.assertNotIn(KEY, "\n".join(logs.output))
        with patch("shelfaware.steam.requests.get", fail):
            try:
                steam.connect(self.user, KEY, STEAM_ID)
            except steam.SteamError as error:
                self.assertIsNone(error.__cause__)
                self.assertTrue(error.__suppress_context__)

    def test_a_refused_key_erases_nothing(self):
        self.connected()
        before = SteamAccount.objects.get().key

        self.assertEqual(self.connect(key="A" * 32).status_code, 400)
        del self.steam.keys[KEY]
        self.update()

        account = SteamAccount.objects.get()
        self.assertEqual(account.problem, "key")
        self.assertEqual(account.key, before)

    def test_a_changed_secret_asks_for_the_key_again(self):
        self.connected()

        with self.settings(SECRET_KEY="another"):
            self.update()

        self.assertEqual(SteamAccount.objects.get().problem, "key")

    def test_each_account_has_its_own(self):
        self.steam.own(10, 60)
        self.steam.own(20, 30, steam_id=OTHER_ID)
        self.have(110)
        self.have(120, user=self.other)
        self.connected()
        self.client.force_login(self.other)

        self.assertIsNone(self.client.get(URL).json()["account"])
        self.assertEqual(self.client.post(f"{URL}update/").status_code, 404)
        self.assertEqual(self.connect(OTHER_KEY, OTHER_ID).status_code, 200)
        self.steam.asked.clear()
        self.update(self.other)

        self.assertEqual({key for _, _, key in self.steam.asked}, {OTHER_KEY})
        self.assertEqual(self.game(120, self.other).progress, 30)
        self.assertEqual(self.game(110).progress, 60)
        self.client.delete(URL)
        self.assertTrue(SteamAccount.objects.filter(user=self.user).exists())
        self.assertTrue(SteamGame.objects.filter(user=self.user).exists())

    def test_disconnecting_keeps_the_library(self):
        self.steam.own(10, 60)
        self.have(110)
        self.connected()

        self.assertEqual(self.client.delete(URL).status_code, 204)

        self.assertFalse(SteamAccount.objects.exists())
        self.assertFalse(SteamGame.objects.exists())
        self.assertEqual(self.game(110).progress, 60)
        title = self.client.get(LIBRARY_URL).json()["results"][0]
        self.assertFalse(title["on_steam"])

    def test_disconnected_while_reading_nothing_comes_back(self):
        self.steam.own(10, 60)
        self.have(110)
        self.connect()
        account = SteamAccount.objects.get()
        steam.disconnect(self.user)

        steam.update(account)

        self.assertFalse(SteamAccount.objects.exists())
        self.assertFalse(SteamGame.objects.exists())
        self.assertEqual(self.game(110).progress, 0)

    def test_scheduled_import_of_yamtrack_is_told(self):
        self.connected()
        self.assertFalse(self.client.get(URL).json()["scheduled_import"])
        PeriodicTask.objects.create(
            name="steam",
            task="Import from Steam",
            crontab=CrontabSchedule.objects.create(),
            kwargs=json.dumps({"user_id": self.user.id}),
        )

        self.assertTrue(self.client.get(URL).json()["scheduled_import"])


class FirstUpdateTests(SteamTestCase):
    def test_what_is_there_is_topped_up_on_no_day_and_not_repeated(self):
        self.steam.own(10, 600, played=PLAYED)
        self.steam.own(20, 100, played=PLAYED)
        self.steam.own(30, 50)
        self.steam.own(99, 5, name="Nobody Knows It")
        self.have(110, 0, Status.PAUSED)
        # More than Steam has: hours from another device.
        self.have(120, 900, Status.COMPLETED)
        self.have(140, 7)

        self.connected()

        self.assertEqual(self.game(110).progress, 600)
        self.assertEqual(self.game(110).status, Status.PAUSED.value)
        self.assertEqual(self.game(120).progress, 900)
        # Missing from the library: it comes in, once.
        self.assertEqual(self.game(130).progress, 50)
        self.assertEqual(self.game(130).status, Status.IN_PROGRESS.value)
        # Not on Steam: left as it was.
        self.assertEqual(self.game(140).progress, 7)
        self.assertEqual(Game.objects.count(), 4)
        self.assertEqual(Item.objects.filter(media_type="game").count(), 4)
        self.assertEqual(self.dated(), [])
        card = self.client.get(URL).json()["account"]
        self.assertEqual(card["unrecognised"], ["Nobody Knows It"])
        self.assertEqual((card["games"], card["in_library"]), (4, 3))
        SteamAccount.objects.update(asked_at=timezone.now())
        self.update()
        self.assertEqual(Game.objects.count(), 4)
        self.assertFalse(card["working"])

    def test_what_comes_in_gets_the_status_its_last_day_says(self):
        long_ago = timezone.now() - timedelta(days=200)
        lately = timezone.now() - timedelta(days=2)
        self.steam.own(10, 0)
        self.steam.own(20, 300, played=long_ago)
        self.steam.own(30, 300, played=lately)

        self.connected()

        self.assertEqual(
            [
                (self.game(number).status, self.game(number).progress)
                for number in (110, 120, 130)
            ],
            [("Planning", 0), ("Paused", 300), ("In progress", 300)],
        )
        self.assertEqual(TitleState.objects.get().item, self.game(110).item)
        self.assertIsNone(self.game(130).start_date)
        self.assertEqual(self.dated(), [])

    def test_only_the_hours_of_the_last_two_weeks_have_a_day(self):
        lately = timezone.now() - timedelta(days=2)
        self.steam.own(10, 600, played=lately, recent=90)
        self.steam.own(20, 600, played=lately, recent=90)
        self.have(110, 560, Status.COMPLETED)

        self.connected()

        day = timezone.localtime(lately).date()
        # Only what the library did not have can be dated.
        self.assertEqual(
            sorted(self.dated()),
            sorted(
                [
                    (day, self.game(110).item_id, 40),
                    (day, self.game(120).item_id, 90),
                ],
            ),
        )
        self.assertEqual(self.game(110).status, Status.COMPLETED.value)
        self.assertEqual((self.game(110).progress, self.game(120).progress), (600, 600))

    def test_pc_is_marked_once(self):
        self.steam.own(10, 60)
        self.steam.own(20, 0)
        self.have(110)
        self.have(120)
        self.connected()
        marks = PlayedPlatform.objects.values_list("item__media_id", "name")
        self.assertEqual(list(marks), [("110", "PC (Microsoft Windows)")])

        PlayedPlatform.objects.all().delete()
        self.steam.own(10, 120, played=PLAYED)
        self.update()

        self.assertFalse(PlayedPlatform.objects.exists())

    def test_many_games_take_more_than_one_run(self):
        self.steam.own(10, 60)
        self.steam.own(20, 600)
        self.have(110)
        self.have(120)
        self.connect()

        # One game, then the time is over.
        with patch("shelfaware.steam.time") as clock:
            clock.monotonic.side_effect = [0, 0, 100]
            steam.update(SteamAccount.objects.get(), seconds=1)

        # The most played first.
        self.assertEqual((self.game(110).progress, self.game(120).progress), (0, 600))
        self.assertTrue(self.client.get(URL).json()["account"]["working"])
        self.assertEqual(steam.due().count(), 1)

        update_steam()

        self.assertEqual(self.game(110).progress, 60)
        self.assertEqual(steam.due().count(), 0)

    def test_igdb_down_is_tried_again(self):
        self.steam.own(10, 60)
        self.have(110)
        self.connect()

        def fail(*args):
            raise requests.ConnectionError

        with patch("shelfaware.steam.external_game", fail):
            self.update()

        account = SteamAccount.objects.get()
        self.assertEqual((account.pending, account.problem), (True, ""))
        self.update()
        self.assertEqual(self.game(110).progress, 60)


class LaterUpdateTests(SteamTestCase):
    def test_what_was_played_counts_on_its_day(self):
        self.steam.own(10, 600)
        entry = self.have(110, 600, Status.PAUSED)
        self.connected()

        self.steam.own(10, 690, played=PLAYED)
        self.update()

        game = self.game(110)
        self.assertEqual((game.progress, game.status), (690, "In progress"))
        day = timezone.localtime(PLAYED).date()
        self.assertEqual(self.dated(), [(day, entry.item_id, 90)])
        self.update()
        self.assertEqual(self.game(110).progress, 690)

    def test_without_a_last_time_it_counts_today(self):
        self.steam.own(10, 0)
        entry = self.have(110)
        self.connected()

        self.steam.own(10, 30)
        self.update()

        self.assertEqual(self.dated(), [(timezone.localdate(), entry.item_id, 30)])

    def test_status_of_what_was_played(self):
        self.igdb |= {50: 150}
        cases = [
            (10, 110, Status.PLANNING, None, Status.IN_PROGRESS),
            (20, 120, Status.PLANNING, "Owned", Status.IN_PROGRESS),
            (30, 130, Status.COMPLETED, None, Status.COMPLETED),
            (40, 140, Status.DROPPED, None, Status.DROPPED),
            (50, 150, Status.IN_PROGRESS, None, Status.IN_PROGRESS),
        ]
        for app_id, igdb_id, status, ours, _ in cases:
            self.steam.own(app_id, 10)
            entry = self.have(igdb_id, 10, status)
            if ours:
                TitleState.objects.create(user=self.user, item=entry.item, state=ours)
        self.connected()

        for app_id, *_ in cases:
            self.steam.own(app_id, 70, played=PLAYED)
        self.update()

        for _, igdb_id, _, _, after in cases:
            with self.subTest(game=igdb_id):
                self.assertEqual(self.game(igdb_id).status, after.value)
                self.assertEqual(self.game(igdb_id).progress, 70)
        self.assertFalse(TitleState.objects.exists())

    def test_hours_that_go_down_take_nothing(self):
        self.steam.own(10, 600)
        self.have(110)
        self.connected()

        self.steam.own(10, 100)
        self.update()
        self.assertEqual(self.game(110).progress, 600)

        self.steam.own(10, 130, played=PLAYED)
        self.update()
        self.assertEqual(self.game(110).progress, 630)

    def test_hours_added_by_hand_stay(self):
        self.steam.own(10, 600)
        self.have(110, 600)
        self.connected()
        game = self.game(110)
        game.progress = 700
        game.save()

        self.steam.own(10, 660, played=PLAYED)
        self.update()

        self.assertEqual(self.game(110).progress, 760)

    def test_removed_before_the_first_update_of_a_new_key_stays_out(self):
        self.steam.own(10, 60)
        self.connected()
        actions.remove_title(self.user, self.game(110).item_id)

        self.assertEqual(self.connect().status_code, 200)
        self.update()

        self.assertIsNone(self.game(110))

    def test_bought_and_never_played_is_owned(self):
        self.connected()

        self.steam.own(10, 0)
        self.update()

        game = self.game(110)
        self.assertEqual((game.status, game.progress), ("Planning", 0))
        self.assertEqual(TitleState.objects.get(item=game.item).state, "Owned")
        self.assertEqual(game.item.title, "IGDB 110")
        self.assertFalse(PlayedPlatform.objects.exists())

    def test_bought_and_played_is_in_progress(self):
        self.connected()

        self.steam.own(10, 45, played=PLAYED)
        self.update()

        game = self.game(110)
        self.assertEqual((game.status, game.progress), ("In progress", 45))
        day = timezone.localtime(PLAYED).date()
        self.assertEqual(self.dated(), [(day, game.item_id, 45)])
        self.update()
        self.assertEqual(Game.objects.count(), 1)

    def test_removed_from_the_library_it_stays_out(self):
        self.steam.own(10, 60)
        self.have(110)
        self.connected()
        self.steam.own(20, 0)
        self.update()
        for igdb_id in (110, 120):
            actions.remove_title(self.user, self.game(igdb_id).item_id)

        self.steam.own(10, 90, played=PLAYED)
        self.steam.own(20, 30, played=PLAYED)
        self.update()
        self.update()

        self.assertFalse(Game.objects.exists())

    def test_added_back_by_hand_it_is_topped_up(self):
        self.steam.own(10, 60)
        item = self.have(110).item
        self.connected()
        actions.remove_title(self.user, item.id)
        self.update()
        self.have(110)

        self.update()

        self.assertEqual(self.game(110).progress, 60)
        self.assertEqual(self.dated(), [])

    def test_two_editions_of_a_game_add_up(self):
        self.igdb |= {20: 110}
        self.steam.own(10, 60)
        self.steam.own(20, 40)
        self.have(110)
        self.connected()
        self.assertEqual(self.game(110).progress, 100)

        self.steam.own(10, 70, played=PLAYED)
        self.steam.own(20, 45, played=PLAYED)
        self.update()

        self.assertEqual(self.game(110).progress, 115)
        self.assertEqual(Game.objects.count(), 1)

    def test_replayed_the_hours_go_to_the_latest(self):
        self.steam.own(10, 60)
        self.have(110, 60, Status.COMPLETED)
        item = self.game(110).item
        bulk_create_with_history(
            [Game(item=item, user=self.user, progress=0, status="Planning")],
            Game,
        )
        self.connected()

        self.steam.own(10, 90, played=PLAYED)
        self.update()

        entries = Game.objects.filter(item=item).order_by("id")
        self.assertEqual([one.progress for one in entries], [60, 30])

    def test_a_save_that_fails_is_tried_again(self):
        self.steam.own(10, 60)
        self.have(110, 60, Status.IN_PROGRESS)
        self.connected()
        self.steam.own(10, 90, played=PLAYED)

        def fail(*args, **kwargs):
            raise services.ProviderAPIError("igdb", requests.ConnectionError())

        with patch("app.providers.services.get_media_metadata", fail):
            self.update()
        self.assertEqual(self.game(110).progress, 60)

        self.update()
        self.assertEqual(self.game(110).progress, 90)

    def test_an_update_is_due_once_a_day_or_when_asked(self):
        self.connected()
        self.assertEqual(steam.due().count(), 0)

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(f"{URL}update/")
        self.assertEqual(response.status_code, 202)
        self.assertTrue(response.json()["account"]["working"])
        self.assertEqual(steam.due().count(), 1)
        self.update()

        hour = timezone.now() - timedelta(hours=2)
        SteamAccount.objects.update(tried_at=hour)
        self.assertEqual(steam.due().count(), 0)
        SteamAccount.objects.update(problem="busy")
        self.assertEqual(steam.due().count(), 1)
        SteamAccount.objects.update(problem="", tried_at=hour - timedelta(days=1))
        self.assertEqual(steam.due().count(), 1)


class MarkTests(SteamTestCase):
    def test_on_steam_shows_and_filters(self):
        self.steam.own(10, 60, played=PLAYED)
        self.steam.own(20, 0)
        self.have(110, 60, Status.COMPLETED)
        self.have(130)
        self.assertFalse(self.client.get(f"{LIBRARY_URL}facets/").json()["steam"])
        self.connected()

        titles = self.client.get(LIBRARY_URL).json()["results"]
        self.assertEqual(
            {title["title"]: title["on_steam"] for title in titles},
            {"IGDB 110": True, "IGDB 120": True, "IGDB 130": False},
        )
        asked = self.client.get(LIBRARY_URL, {"steam": "true"}).json()
        self.assertEqual(
            sorted(title["title"] for title in asked["results"]),
            ["IGDB 110", "IGDB 120"],
        )
        self.assertEqual((asked["total"], asked["library_total"]), (2, 3))
        last = {
            title["title"]: title["steam_last_played"] for title in asked["results"]
        }
        self.assertEqual(datetime.fromisoformat(last["IGDB 110"]), PLAYED)
        self.assertIsNone(last["IGDB 120"])
        self.assertTrue(self.client.get(f"{LIBRARY_URL}facets/").json()["steam"])

        # Given back to the store.
        del self.steam.games[STEAM_ID][10]
        self.update()
        self.assertEqual(
            self.client.get(LIBRARY_URL, {"steam": "true"}).json()["total"],
            1,
        )
