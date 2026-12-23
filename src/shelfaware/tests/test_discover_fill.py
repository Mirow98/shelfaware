"""What is asked to the providers ahead of time, all of them faked."""

from datetime import date, timedelta
from io import StringIO
from unittest.mock import patch

from django.core.management import call_command
from django.utils import timezone

from app.models import Anime, Game, Item, Movie, Status
from shelfaware import discover_fill, sources
from shelfaware.models import CatalogList, CatalogTitle
from shelfaware.tests.base import LibraryTestCase
from shelfaware.tests.test_durations import failure

METADATA = "shelfaware.discover_fill.services.get_media_metadata"
POPULAR = "shelfaware.discover_fill.sources.popular"
ANIMATION = "shelfaware.discover_fill.sources.animation_name"
COLORS = "shelfaware.discover_fill.covers.colors_of"
REQUEST = "shelfaware.sources.services.api_request"
SEQUELS = "shelfaware.discover_fill.sources.sequels"
SERIES = "shelfaware.discover_fill.igdb_series.series_of"


def entry(media_id, image="https://image.tmdb.org/t/p/w500/a.jpg"):
    return {"media_id": str(media_id), "title": f"T{media_id}", "image": image}


def popular(media_type):
    return [entry({"movie": 10, "tv": 20, "anime": 30, "game": 40}[media_type])]


def metadata(media_type, media_id, source, season_numbers=None):  # noqa: ARG001
    if str(media_id) == "1":
        return {"related": {"recommendations": [entry(10), entry(11)]}}
    details = {
        "movie": {"release_date": "2020-05-01", "runtime": "1h 48m"},
        "tv": {
            "first_air_date": "2021-01-01",
            "runtime": "45m",
            "languages": ["Japanese"],
        },
        "anime": {"start_date": "2019-04", "runtime": "24 min"},
        "game": {"release_date": "2018-01-01", "themes": ["Erotic"]},
    }[media_type]
    return {
        "title": f"Titulo {media_id}",
        "image": "https://image.tmdb.org/t/p/w500/b.jpg",
        "synopsis": "No synopsis available." if media_type == "game" else "Resumo.",
        "genres": ["Animation"] if media_type == "tv" else ["Drama"],
        "max_progress": 12,
        "details": details,
        "time_to_beat": {"normally": 36000} if media_type == "game" else None,
    }


@patch(ANIMATION, return_value="Animation")
@patch(COLORS, return_value=("#111111", "#222222", "#eeeeee"))
@patch(
    "app.models.providers.services.get_media_metadata", return_value={"max_progress": 1}
)
class FillTests(LibraryTestCase):
    def seed(self):
        movie = self.add(Movie, "movie", "Semente", days=1)
        Item.objects.filter(pk=movie.item_id).update(media_id="1")

    def title(self, media_id):
        return CatalogTitle.objects.get(media_id=str(media_id))

    def test_fetches_rankings_lists_and_titles(self, *_):
        self.seed()

        with patch(POPULAR, side_effect=popular), patch(METADATA, side_effect=metadata):
            done, down = discover_fill.fill()

        self.assertEqual((done["rankings"], done["lists"], done["titles"]), (4, 1, 5))
        self.assertEqual(down, set())
        film = self.title(10)
        self.assertEqual(
            (film.release_date, film.minutes, film.genres, film.episodes),
            (date(2020, 5, 1), 108, ["Drama"], None),
        )
        self.assertEqual((film.synopsis, film.background), ("Resumo.", "#111111"))
        anime = self.title(30)
        self.assertEqual((anime.release_date, anime.episodes), (date(2019, 4, 1), 12))
        game = self.title(40)
        self.assertEqual((game.minutes, game.synopsis), (600, ""))
        # Japanese animation as a series and adult games are never suggested.
        self.assertEqual(
            set(
                CatalogTitle.objects.filter(hidden=True).values_list(
                    "media_id", flat=True
                )
            ),
            {"20", "40"},
        )

    def test_asks_again_only_what_is_old(self, *_):
        self.seed()
        with patch(POPULAR, side_effect=popular), patch(METADATA, side_effect=metadata):
            discover_fill.fill()

        self.assertEqual(discover_fill.pending_rankings(), [])
        self.assertEqual(discover_fill.pending_lists(), [])
        self.assertEqual(discover_fill.pending_titles(), [])

        CatalogList.objects.update(fetched_at=timezone.now() - timedelta(days=2))
        self.assertEqual(len(discover_fill.pending_rankings()), 4)
        self.assertEqual(discover_fill.pending_lists(), [])

        CatalogList.objects.update(fetched_at=timezone.now() - timedelta(days=8))
        self.assertEqual(len(discover_fill.pending_lists()), 1)

        CatalogTitle.objects.update(checked_at=timezone.now() - timedelta(days=8))
        CatalogTitle.objects.filter(media_id="11").update(
            release_date=timezone.localdate() + timedelta(days=30),
        )
        # What is not out yet is asked weekly, the rest monthly.
        self.assertEqual(
            [one.media_id for one in discover_fill.pending_titles()],
            ["11"],
        )

    def test_a_provider_down_keeps_what_was_stored_and_the_others_go_on(self, *_):
        CatalogList.objects.create(
            kind=CatalogList.RANKING,
            source="mal",
            media_type="anime",
            entries=[entry(30)],
            fetched_at=timezone.now() - timedelta(days=2),
        )

        def down(media_type):
            if media_type == "anime":
                raise failure(500)
            return popular(media_type)

        with patch(POPULAR, side_effect=down), patch(METADATA, side_effect=metadata):
            _, silent = discover_fill.fill()

        self.assertEqual(silent, {"mal"})
        self.assertEqual(
            CatalogList.objects.get(media_type="anime").entries,
            [entry(30)],
        )
        self.assertEqual(
            set(CatalogTitle.objects.values_list("media_id", flat=True)),
            {"10", "20", "40"},
        )

    def test_what_the_provider_does_not_know_is_not_asked_at_once(self, *_):
        CatalogList.objects.create(
            kind=CatalogList.RANKING,
            source="tmdb",
            media_type="movie",
            entries=[entry(10)],
            fetched_at=timezone.now(),
        )

        with (
            patch(POPULAR, return_value=[]),
            patch(
                METADATA,
                side_effect=failure(404),
            ),
        ):
            discover_fill.fill()

        self.assertTrue(self.title(10).hidden)
        self.assertEqual(discover_fill.pending_titles(), [])

    def test_the_command_reports(self, *_):
        out = StringIO()

        with patch(POPULAR, side_effect=popular), patch(METADATA, side_effect=metadata):
            call_command("fill_discover", stdout=out)

        self.assertIn("4 rankings, 0 lists, 0 continuations, 4 titles", out.getvalue())


def related(media_type, media_id, source, season_numbers=None):  # noqa: ARG001
    """Answer as `metadata`, with what follows a film and a game."""
    # Saving an entry asks how many parts it has.
    data = {"max_progress": 1, **metadata(media_type, media_id, source)}
    if str(media_id) == "1":
        data["related"] = {
            "Coleção Maré": [entry(1), entry(12)],
            "recommendations": [entry(10)],
        }
    if str(media_id) == "2":
        data = {
            **data,
            "related": {
                "expansions": [entry(43)],
                "standalone_expansions": [entry(44)],
            },
        }
    return data


@patch(ANIMATION, return_value="Animation")
@patch(COLORS, return_value=("#111111", "#222222", "#eeeeee"))
@patch(POPULAR, return_value=[])
@patch(METADATA, side_effect=related)
class ContinuationFillTests(LibraryTestCase):
    def finished(self, model, media_type, media_id, source, **fields):
        entry_ = self.add(model, media_type, f"T{media_id}", **fields)
        Item.objects.filter(pk=entry_.item_id).update(
            media_id=str(media_id),
            source=source,
        )
        return entry_

    def kept(self, media_type):
        row = CatalogList.objects.get(
            kind=CatalogList.CONTINUATION,
            media_type=media_type,
        )
        return [(one["media_id"], one["relation"]) for one in row.entries]

    def test_what_follows_each_media_and_its_titles(self, *_):
        self.finished(Movie, "movie", 1, "tmdb")
        self.finished(Anime, "anime", 3, "mal")
        self.finished(Game, "game", 2, "igdb")
        series = {"name": "Farol", "items": [{**entry(2), "media_id": 2}, entry(45)]}

        with (
            patch(SEQUELS, return_value=[entry(31)]) as sequels,
            patch(SERIES, return_value=series),
        ):
            done, down = discover_fill.fill()

        self.assertEqual((done["continuations"], down), (3, set()))
        sequels.assert_called_once_with("3")
        self.assertEqual(
            self.kept("movie"),
            [("1", "collection"), ("12", "collection")],
        )
        self.assertEqual(self.kept("anime"), [("31", "sequel")])
        self.assertEqual(
            self.kept("game"),
            [("2", "part"), ("45", "part"), ("44", "expansion"), ("43", "expansion")],
        )
        # What they brought is asked about in the same run; not what is mine.
        stored = set(CatalogTitle.objects.values_list("media_id", flat=True))
        self.assertLessEqual({"12", "31", "43", "44", "45"}, stored)

        self.assertEqual(discover_fill.pending_continuations(), [])
        CatalogList.objects.update(fetched_at=timezone.now() - timedelta(days=31))
        self.assertEqual(len(discover_fill.pending_continuations()), 3)

    def test_what_is_planned_is_asked_about(self, *_):
        self.finished(Movie, "movie", 7, "tmdb", status=Status.PLANNING)

        discover_fill.fill()

        self.assertEqual(CatalogTitle.objects.get(media_id="7").minutes, 108)


class SourceTests(LibraryTestCase):
    def test_only_what_is_called_a_sequel(self):
        answer = {
            "related_anime": [
                {"node": {"id": 1, "title": "Antes"}, "relation_type": "prequel"},
                {"node": {"id": 2, "title": "Depois"}, "relation_type": "sequel"},
            ],
        }

        with patch(REQUEST, return_value=answer):
            self.assertEqual(
                sources.sequels("9"),
                [{"media_id": "2", "title": "Depois", "image": ""}],
            )

    def test_trending_leaves_out_adults_and_japanese_animation(self):
        page = {
            "results": [
                {"id": 1, "name": "Série", "poster_path": "/a.jpg", "genre_ids": [18]},
                {"id": 2, "name": "Adulta", "poster_path": None, "adult": True},
                {
                    "id": 3,
                    "name": "Anime",
                    "poster_path": None,
                    "genre_ids": [16],
                    "original_language": "ja",
                },
                {
                    "id": 4,
                    "name": "Desenho",
                    "poster_path": None,
                    "genre_ids": [16],
                    "original_language": "en",
                },
            ],
        }

        with patch(REQUEST, return_value=page):
            found = sources.popular("tv")

        # Two pages were asked; what both answer is kept once.
        self.assertEqual([one["media_id"] for one in found], ["1", "4"])
        self.assertEqual(found[1]["image"], "")

    def test_the_games_most_visited_in_order_and_only_games(self):
        def answer(_source, _method, url, **_kwargs):
            if url.endswith("popularity_primitives"):
                return [{"game_id": one} for one in (5, 6, 7, 8)]
            return [
                {"id": 8, "name": "Oito", "game_type": 0},
                {"id": 5, "name": "Cinco", "game_type": 0},
                {"id": 6, "name": "Atualização", "game_type": 14},
                {"id": 7, "name": "Adulto", "game_type": 0, "themes": [42]},
            ]

        with (
            patch(REQUEST, side_effect=answer),
            patch("shelfaware.sources.igdb.get_access_token", return_value="t"),
        ):
            found = sources.popular("game")

        self.assertEqual([one["title"] for one in found], ["Cinco", "Oito"])

    def test_the_anime_airing(self):
        page = {"data": [{"node": {"id": 9, "title": "Exibindo"}}]}

        with patch(REQUEST, return_value=page):
            self.assertEqual(
                sources.popular("anime"),
                [{"media_id": "9", "title": "Exibindo", "image": ""}],
            )
