from datetime import timedelta
from unittest.mock import patch

import requests
from django.core.cache import cache
from django.utils import timezone

from app.models import (
    TV,
    Anime,
    Episode,
    Game,
    Item,
    MediaTypes,
    Movie,
    Season,
    Sources,
    Status,
)
from app.providers.services import ProviderAPIError
from shelfaware import actions
from shelfaware.tests.base import LibraryTestCase

METADATA = "app.providers.services.get_media_metadata"
BASE = "/api/shelfaware/v1/titles"
AIRED = "2001-02-03"


def card(media_type, source, media_id, title="x"):
    return {
        "media_type": media_type,
        "source": source,
        "media_id": media_id,
        "title": title,
        "image": "none",
    }


def movie(media_id, **extra):
    return {
        "title": f"Film {media_id}",
        "image": "https://image.tmdb.org/t/p/w500/a.jpg",
        "max_progress": 1,
        "synopsis": "A story.",
        "genres": ["Drama"],
        "score": 7.9,
        "score_count": 10,
        "details": {
            "release_date": f"20{int(media_id):02d}-05-04",
            "runtime": "1h 58m",
        },
        "cast": [{"name": "A", "character": "B", "image": "none"}],
        "related": {
            "Saga": [
                card("movie", "tmdb", 1, "Film 1"),
                card("movie", "tmdb", 2, "Film 2"),
            ],
            "recommendations": [card("movie", "tmdb", 3)],
        },
        "providers": {
            "BR": {
                "flatrate": [
                    {"provider_id": 1, "provider_name": "Lumen", "display_priority": 2},
                ],
                "rent": [
                    {
                        "provider_id": 2,
                        "provider_name": "Vitrine",
                        "display_priority": 1,
                    },
                ],
                "buy": [
                    {
                        "provider_id": 2,
                        "provider_name": "Vitrine",
                        "display_priority": 1,
                    },
                ],
            },
        },
    } | extra


def movies(media_type, media_id, source, *args):
    return movie(str(media_id))


def episodes(season, count, aired):
    return [
        {
            "episode_number": number,
            "name": f"S{season}E{number}",
            "air_date": AIRED if number <= aired else "2999-01-01",
            "still_path": None,
        }
        for number in range(1, count + 1)
    ]


def series(*seasons, **extra):
    """Fake TMDB series: each season is (episodes, how many aired)."""

    def fetch(media_type, media_id, source, season_numbers=None, *args):
        numbered = {
            number: {
                "episodes": episodes(number, count, aired),
                "max_progress": count,
                "image": "none",
                "title": "Show",
                "season_number": number,
                "details": {"runtime": "48m"},
            }
            for number, (count, aired) in enumerate(seasons, start=1)
        }
        if media_type == MediaTypes.SEASON.value:
            return numbered[season_numbers[0]]
        show = {
            "title": "Show",
            "image": "none",
            "max_progress": sum(count for count, _ in seasons),
            "synopsis": "No synopsis available.",
            "details": {"seasons": len(seasons), "runtime": None},
            "related": {
                "seasons": [
                    {
                        "season_number": number,
                        "season_title": f"Season {number}",
                        "max_progress": count,
                        "image": "none",
                        "first_air_date": AIRED if aired else "2999-01-01",
                    }
                    for number, (count, aired) in enumerate(seasons, start=1)
                ],
            },
        }
        if media_type == "tv_with_seasons":
            return show | {
                f"season/{number}": numbered[number] for number in season_numbers
            }
        return show | extra

    return fetch


def game(media_id, title, kind=0, date=946684800, **extra):
    return {
        "id": media_id,
        "name": title,
        "game_type": kind,
        "first_release_date": date,
    } | extra


class DetailsTestCase(LibraryTestCase):
    """Helpers to put a title of a provider in the library."""

    def setUp(self):
        """No test asks IGDB for a series unless it says what comes back."""
        super().setUp()
        cache.clear()
        patcher = patch("shelfaware.igdb_series._query", return_value=[])
        self.series = patcher.start()
        self.addCleanup(patcher.stop)
        # Nor do the other providers send videos or pictures.
        for name, empty in (("_from_tmdb", ([], [], 0)), ("_from_mal", ([], [], 0))):
            patcher = patch(f"shelfaware.gallery.{name}", return_value=empty)
            patcher.start()
            self.addCleanup(patcher.stop)
        # Nor the characters of an anime.
        patcher = patch(
            "shelfaware.cast.of",
            return_value={"cast": [], "cast_source": None},
        )
        self.cast = patcher.start()
        self.addCleanup(patcher.stop)
        # Nor who made the title.
        for name in ("_from_tmdb", "_from_igdb"):
            patcher = patch(f"shelfaware.companies.{name}", return_value={})
            setattr(self, f"made{name}", patcher.start())
            self.addCleanup(patcher.stop)

    def title(self, model, media_type, media_id, *, user=None, **fields):
        source = {"game": Sources.IGDB, "anime": Sources.MAL}.get(
            media_type,
            Sources.TMDB,
        )
        item, _ = Item.objects.get_or_create(
            media_id=media_id,
            source=source.value,
            media_type=media_type,
            season_number=None,
            defaults={"title": f"T{media_id}", "image": "none"},
        )
        entry = model(item=item, user=user or self.user, **fields)
        model.save_base(entry)
        return entry

    def get(self, path):
        return self.client.get(f"{BASE}/{path}")


class UserDataTests(DetailsTestCase):
    def test_not_in_library_is_empty(self):
        data = self.get("movie/tmdb/5/").json()

        self.assertIsNone(data["title"])
        self.assertEqual(data["viewings"], [])
        self.assertIsNone(data["numbers"])

    def test_two_viewings_latest_first(self):
        long_ago = timezone.now() - timedelta(days=400)
        self.title(Movie, "movie", "5", status="Completed", end_date=long_ago, score=8)
        self.title(
            Movie,
            "movie",
            "5",
            status="Completed",
            end_date=timezone.now(),
            notes="again",
        )

        data = self.get("movie/tmdb/5/").json()

        self.assertEqual([one["notes"] for one in data["viewings"]], ["again", ""])
        self.assertEqual(data["numbers"]["times"], 2)
        self.assertLess(data["numbers"]["first"], data["numbers"]["last"])
        self.assertEqual(data["title"]["media_id"], "5")
        self.assertEqual(data["title"]["source"], "tmdb")

    def test_another_users_records_stay_theirs(self):
        self.title(
            Movie, "movie", "5", user=self.other, status="Completed", notes="secret"
        )

        data = self.get("movie/tmdb/5/").json()

        self.assertIsNone(data["title"])
        self.assertNotIn("secret", str(data))

    def test_identity_is_checked(self):
        for path in (
            "manga/mal/5/",
            "movie/mal/5/",
            "game/igdb/5%3Bfields%20name/",
            "movie/tmdb/abc/",
            "movie/manual/5/",
        ):
            self.assertEqual(self.get(path).status_code, 404, path)

    def test_a_manual_title_opens_only_for_who_has_it(self):
        item = Item.objects.create(
            media_id="abc-1",
            source="manual",
            media_type="movie",
            title="Home video",
            image="none",
        )
        Movie.save_base(Movie(item=item, user=self.other, status="Planning"))
        self.assertEqual(self.get("movie/manual/abc-1/").status_code, 404)

        Movie.save_base(Movie(item=item, user=self.user, status="Planning"))
        self.assertEqual(self.get("movie/manual/abc-1/").status_code, 200)

    def test_game_sessions_skip_creation_and_undone_presses(self):
        item = Item.objects.create(
            media_id="7",
            source="igdb",
            media_type="game",
            title="Game",
            image="none",
        )
        with patch(METADATA, return_value={"max_progress": None, "details": {}}):
            game = Game.objects.create(
                item=item,
                user=self.user,
                status="In progress",
                progress=600,
            )
            for minutes in (660, 780, 660):
                game.progress = minutes
                game.save()

        numbers = self.get("game/igdb/7/").json()["numbers"]

        # 600 came with the entry; the 120 of the second press were taken back.
        self.assertEqual(numbers["watched"], 660)
        self.assertEqual(numbers["this_week"], 60)
        self.assertEqual(numbers["last_session"]["minutes"], 60)


@patch(METADATA, side_effect=movies)
class MovieInfoTests(DetailsTestCase):
    def test_facts_collection_and_next_part(self, _):
        data = self.get("movie/tmdb/1/info/").json()

        self.assertEqual(data["runtime_minutes"], 118)
        self.assertEqual(data["release_date"], "2001-05-04")
        self.assertEqual(data["sequence"]["name"], "Saga")
        self.assertEqual(data["next_part"]["media_id"], "2")
        self.assertEqual(data["next_part"]["release_date"], "2002-05-04")
        self.assertEqual(data["cast"][0]["character"], "B")

    def test_related_titles_say_what_the_user_has(self, _):
        self.title(Movie, "movie", "2", status="Planning")
        self.title(Movie, "movie", "3", user=self.other, status="Completed")

        data = self.get("movie/tmdb/1/info/").json()

        self.assertEqual(data["sequence"]["items"][1]["status"], "Planning")
        self.assertIsNone(data["similar"][0]["status"])

    def test_completed_recommendations_can_be_hidden(self, _):
        self.title(Movie, "movie", "3", status="Completed")
        self.user.hide_completed_recommendations = True
        self.user.save()

        self.assertEqual(self.get("movie/tmdb/1/info/").json()["similar"], [])

    def test_where_to_watch_needs_a_region(self, _):
        data = self.get("movie/tmdb/1/info/").json()
        self.assertEqual(data["providers"], {"region": None, "services": []})

        self.user.watch_provider_region = "BR"
        self.user.save()
        found = self.get("movie/tmdb/1/info/").json()["providers"]["services"]

        self.assertEqual([one["name"] for one in found], ["Vitrine", "Lumen"])
        self.assertEqual(found[0]["kinds"], ["rent", "buy"])

    def test_provider_down_and_unknown_title(self, fetch):
        class Failure:
            response = None

        fetch.side_effect = ProviderAPIError("tmdb", Failure())
        response = self.get("movie/tmdb/1/info/")
        self.assertEqual(response.status_code, 503)
        self.assertIn("Movie Database", response.json()["provider"])
        self.assertEqual(self.get("movie/tmdb/1/").status_code, 200)

        missing = ProviderAPIError("tmdb", Failure())
        missing.status_code = 404
        fetch.side_effect = missing
        self.assertEqual(self.get("movie/tmdb/1/info/").status_code, 404)


class OtherInfoTests(DetailsTestCase):
    @patch(METADATA)
    def test_game(self, fetch):
        fetch.return_value = {
            "title": "Game",
            "image": "none",
            "details": {"companies": ["Studio"], "platforms": ["PC"]},
            "related": {
                "parent_game": [card("game", "igdb", 1)],
                "expansions": [card("game", "igdb", 2)],
                "dlcs": [],
                "recommendations": [card("game", "igdb", 3)],
            },
            "time_to_beat": {"hastily": 75600, "normally": 115200},
        }

        data = self.get("game/igdb/9/info/").json()

        self.assertEqual(
            [one["kind"] for one in data["extras"]], ["parent", "expansion"]
        )
        self.assertEqual(
            data["time_to_beat"],
            {"story": 1260, "normal": 1920, "complete": None},
        )
        # Without knowing who did what, none is said to have made it.
        self.assertEqual((data["studios"], data["developers"]), ([], []))
        self.assertIsNone(data["providers"])

    @patch(METADATA)
    def test_who_made_a_game_and_who_published_it(self, fetch):
        fetch.return_value = {"title": "Game", "image": "none", "details": {}}
        self.made_from_igdb.return_value = {"developers": ["A"], "publishers": ["B"]}

        for _ in range(2):
            data = self.get("game/igdb/9/info/").json()

            self.assertEqual((data["developers"], data["publishers"]), (["A"], ["B"]))
        self.assertEqual(self.made_from_igdb.call_count, 1)

    @patch(METADATA)
    def test_the_studios_yamtrack_knows_show_when_nobody_answers(self, fetch):
        details = {"studios": ["A", "B", "C"]}
        fetch.return_value = {"title": "Film", "image": "none", "details": details}
        self.made_from_tmdb.side_effect = requests.ConnectionError

        data = self.get("movie/tmdb/9/info/").json()

        self.assertEqual(data["studios"], ["A", "B", "C"])

    @patch(METADATA)
    def test_anime(self, fetch):
        fetch.return_value = {
            "title": "Anime",
            "image": "none",
            "details": {"episodes": 12, "runtime": "24 min"},
            "related": {
                "related_anime": [card("anime", "mal", 4)],
                "recommendations": [],
            },
        }
        self.title(Anime, "anime", "4", status="Completed", progress=13)

        data = self.get("anime/mal/9/info/").json()

        self.assertEqual(data["runtime_minutes"], 24)
        self.assertEqual(data["related"][0]["progress"], 13)


@patch(METADATA, return_value={"title": "G", "image": "none", "details": {}})
class GameSeriesTests(DetailsTestCase):
    def sequence(self, media_id=2):
        return self.get(f"game/igdb/{media_id}/info/").json()

    def test_main_games_in_release_order_and_this_one(self, _):
        self.series.return_value = [
            {
                "collections": [
                    {
                        "name": "Abyss",
                        "games": [
                            game(3, "Abyss II", date=32503680000),
                            game(2, "Abyss", kind=8, date=1000000000),
                            game(1, "Prologue"),
                            game(4, "A DLC", kind=1),
                            game(5, "Deluxe", version_parent=2),
                            game(6, "Untitled", date=None),
                        ],
                    },
                ],
            },
        ]
        self.title(Game, "game", "1", status="Completed", progress=180)

        data = self.sequence()

        items = data["sequence"]["items"]
        self.assertEqual(
            [one["title"] for one in items], ["Prologue", "Abyss", "Abyss II"]
        )
        self.assertEqual((items[0]["status"], items[0]["progress"]), ("Completed", 180))
        self.assertEqual(items[2]["release_date"], "3000-01-01")
        self.assertEqual(data["next_part"]["media_id"], "3")

    def test_alone_in_its_series_there_is_no_sequence(self, _):
        self.series.return_value = [
            {"collections": [{"name": "Solo", "games": [game(2, "Solo")]}]},
        ]

        self.assertIsNone(self.sequence()["sequence"])

    def test_a_failed_query_hides_only_the_sequence(self, _):
        self.series.side_effect = requests.ConnectionError

        data = self.sequence()

        self.assertIsNone(data["sequence"])
        self.assertIsNone(data["gallery"])
        self.assertEqual(data["title"], "G")

    def test_videos_and_pictures_come_in_the_same_query(self, _):
        self.series.return_value = [
            {
                "videos": [
                    {"name": "Trailer", "video_id": "abc_123-XYZ"},
                    {"name": "Odd", "video_id": "x?autoplay=1"},
                ],
                "artworks": [{"image_id": "art"}],
                "screenshots": [{"image_id": "shot"}],
            },
        ]

        gallery = self.sequence()["gallery"]

        self.assertEqual(
            [(one["name"], one["youtube_id"]) for one in gallery["videos"]],
            [("Trailer", "abc_123-XYZ")],
        )
        self.assertEqual(
            [one["small"].rsplit("/", 1)[1] for one in gallery["pictures"]],
            ["shot.jpg", "art.jpg"],
        )
        self.assertEqual(self.series.call_count, 1)

    def test_a_game_without_videos_or_pictures_has_no_gallery(self, _):
        self.series.return_value = [{"id": 2}]

        self.assertIsNone(self.sequence()["gallery"])
        self.assertIsNone(self.sequence()["gallery"])
        self.assertEqual(self.series.call_count, 1)


class SeriesInfoTests(DetailsTestCase):
    def fake(self, *seasons, **extra):
        patcher = patch(METADATA, side_effect=series(*seasons, **extra))
        patcher.start()
        self.addCleanup(patcher.stop)

    def show(self, status="Planning"):
        return self.title(TV, "tv", "8", status=status)

    def watch(self, show, season_number, *numbers):
        item, _ = Item.objects.get_or_create(
            media_id="8",
            source="tmdb",
            media_type="season",
            season_number=season_number,
            defaults={"title": "Show", "image": "none"},
        )
        season = Season.objects.filter(related_tv=show, item=item).first()
        if not season:
            season = Season(
                item=item,
                user=self.user,
                related_tv=show,
                status=Status.IN_PROGRESS.value,
            )
            Season.save_base(season)
        for index, number in enumerate(numbers):
            episode_item, _ = Item.objects.get_or_create(
                media_id="8",
                source="tmdb",
                media_type="episode",
                season_number=season_number,
                episode_number=number,
                defaults={"title": "Show", "image": "none"},
            )
            Episode.save_base(
                Episode(
                    item=episode_item,
                    related_season=season,
                    end_date=timezone.now() - timedelta(minutes=100 - index),
                ),
            )

    def info(self):
        return self.get("tv/tmdb/8/info/").json()

    def test_not_in_library(self):
        self.fake((3, 3), (2, 0))

        data = self.info()

        self.assertIsNone(data["up_next"])
        self.assertEqual([one["watched"] for one in data["seasons"]], [0, 0])
        # The series has no episode length of its own: the season's is used.
        self.assertEqual(data["runtime_minutes"], 48)

    def test_up_next_matches_what_the_quick_action_records(self):
        self.fake((3, 3), (3, 1))
        cases = {
            "planned": [],
            "started": [(1, (1,))],
            "out of order": [(1, (3, 1))],
            "rewatching": [(1, (1, 2, 3, 1))],
        }
        for name, watched in cases.items():
            with self.subTest(name):
                TV.objects.all().delete()
                show = self.show()
                for season_number, numbers in watched:
                    self.watch(show, season_number, *numbers)
                up_next = self.info()["up_next"]

                entry = actions.entry_for(self.user, show.item_id)
                done = actions.record(self.user, entry)

                self.assertEqual(
                    (up_next["season"], up_next["episode"]),
                    (done["season"], done["episode"]),
                )
                self.assertEqual(up_next["seen"], name == "rewatching")

    def test_up_to_date_and_next_airing(self):
        self.fake((3, 1), next_episode_season=1)
        show = self.show("In progress")
        self.watch(show, 1, 1)

        data = self.info()

        self.assertFalse(data["up_next"]["released"])
        self.assertEqual(data["next_airing"]["episode"], 2)
        self.assertEqual(data["next_airing"]["air_date"], "2999-01-01")
        self.assertEqual(data["seasons"][0]["watched"], 1)

    def test_completed_series_offers_nothing(self):
        self.fake((3, 3))
        self.show("Completed")

        self.assertIsNone(self.info()["up_next"])

    def test_numbers_count_repeats_apart(self):
        show = self.show("In progress")
        self.watch(show, 1, 1, 2, 1)

        numbers = self.get("tv/tmdb/8/").json()["numbers"]

        self.assertEqual((numbers["watched"], numbers["consumed"]), (2, 3))


class CastInfoTests(DetailsTestCase):
    """Only an anime of a provider gets its characters asked for."""

    def test_the_characters_and_the_credit_are_in_the_answer(self):
        found = {
            "cast": [{"name": "", "character": "Edward", "image": None}],
            "cast_source": {"name": "TheTVDB", "url": "https://thetvdb.com/series/a"},
        }
        self.cast.return_value = found
        with patch(METADATA, return_value={"title": "F", "details": {}}):
            anime = self.get("anime/mal/5/info/").json()
            film = self.get("movie/tmdb/5/info/").json()

        self.assertEqual({key: anime[key] for key in found}, found)
        self.assertEqual((film["cast"], film["cast_source"]), ([], None))
        self.cast.assert_called_once_with("5")


class GalleryInfoTests(DetailsTestCase):
    """The page of a film, series or anime carries the gallery, typed ones do not."""

    FOUND = {"videos": [], "pictures": []}

    def test_a_film_and_an_anime_have_it(self):
        for media_type, source in (("movie", "tmdb"), ("anime", "mal")):
            with (
                self.subTest(media_type),
                patch(METADATA, return_value={"title": "F", "details": {}}),
                patch("shelfaware.details.gallery.of", return_value=self.FOUND) as of,
            ):
                data = self.get(f"{media_type}/{source}/5/info/").json()

                self.assertEqual(data["gallery"], self.FOUND)
                of.assert_called_once_with(media_type, "5")
