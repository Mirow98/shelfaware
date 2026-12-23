from datetime import timedelta
from unittest.mock import patch

from django.test import Client
from django.utils import timezone

from app.models import Anime, Game, Item, MediaTypes, Movie, Sources, Status
from events.models import Event
from shelfaware import discover
from shelfaware.models import (
    CatalogList,
    CatalogTitle,
    Dismissed,
    Favorite,
    ItemDuration,
    ItemInfo,
)
from shelfaware.tests.base import LIBRARY_URL, LibraryTestCase

URL = "/api/shelfaware/v1/discover/"
RANKING_URL = "/api/shelfaware/v1/discover/ranking/"
DISMISSED_URL = "/api/shelfaware/v1/discover/dismissed/"
METADATA = "app.models.providers.services.get_media_metadata"
QUEUE_JOB = "shelfaware.api.views.fill_suggestions.delay"

SOURCES = {
    "movie": Sources.TMDB.value,
    "tv": Sources.TMDB.value,
    "anime": Sources.MAL.value,
    "game": Sources.IGDB.value,
}


class DiscoverTestCase(LibraryTestCase):
    """A library with its providers' ids, and what is stored about others."""

    def setUp(self):
        """Keep the providers quiet."""
        super().setUp()
        quiet = patch(
            METADATA,
            return_value={"max_progress": None, "title": "x", "image": ""},
        )
        quiet.start()
        self.addCleanup(quiet.stop)

    def mine(self, model, media_type, name, *, genres=None, minutes=None, **fields):
        """Put a title of a provider in the library."""
        entry = self.add(model, media_type, name, **fields)
        Item.objects.filter(pk=entry.item_id).update(source=SOURCES[media_type])
        entry.item.refresh_from_db()
        if genres is not None:
            ItemInfo.objects.create(item=entry.item, genres=genres)
        if minutes is not None:
            ItemDuration.objects.create(item=entry.item, minutes=minutes)
        return entry

    def known(self, media_id, media_type="movie", **fields):
        """Store what a provider says of a title nobody has."""
        values = {
            "title": f"Título {media_id}",
            "release_date": timezone.localdate() - timedelta(days=100),
            "checked_at": timezone.now(),
            **fields,
        }
        return CatalogTitle.objects.create(
            source=SOURCES[media_type],
            media_type=media_type,
            media_id=str(media_id),
            **values,
        )

    def listed(self, media_type, ids, *, seed=None):
        """Store a list: what resembles `seed`, or the ranking."""
        return CatalogList.objects.create(
            kind=CatalogList.RECOMMENDATIONS if seed else CatalogList.RANKING,
            source=SOURCES[media_type],
            media_type=media_type,
            media_id=seed.item.media_id if seed else "",
            entries=[
                {"media_id": str(one), "title": f"Título {one}", "image": ""}
                for one in ids
            ],
            fetched_at=timezone.now(),
        )

    def resembling(self, seed, ids, **fields):
        """Store the recommendations of a seed and the titles in them."""
        media_type = seed.item.media_type
        for one in ids:
            if not CatalogTitle.objects.filter(media_id=str(one)).exists():
                self.known(one, media_type, **fields)
        self.listed(media_type, ids, seed=seed)

    def screen(self, **params):
        response = self.client.get(URL, params)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def dismiss(self, media_id, media_type="movie"):
        return self.client.post(
            DISMISSED_URL,
            {
                "media_type": media_type,
                "source": SOURCES[media_type],
                "media_id": str(media_id),
                "title": f"Título {media_id}",
            },
            content_type="application/json",
        )


def ids(cards):
    return {card["media_id"] for card in cards}


class FeaturedTests(DiscoverTestCase):
    def test_only_new_titles_and_why(self):
        seed = self.mine(Movie, "movie", "Órbita", days=1)
        owned = self.mine(Movie, "movie", "Já tenho", status=Status.PLANNING)
        self.resembling(seed, ["101", "102"])
        self.known("103", hidden=True)
        CatalogList.objects.filter(media_id=seed.item.media_id).update(
            entries=[
                {"media_id": one, "title": one, "image": ""}
                for one in ("101", "102", "103", owned.item.media_id, "999")
            ],
        )

        data = self.screen()

        # Not the one in the library, the hidden one, nor the one not yet known.
        self.assertEqual(ids(data["featured"]), {"101", "102"})
        self.assertEqual(
            data["featured"][0]["reason"],
            {
                "kind": "seen",
                "title": "Órbita",
                "score": None,
                "genre": None,
                "media_type": None,
            },
        )

    def test_what_more_titles_lead_to_comes_first_and_stays_put(self):
        first = self.mine(Movie, "movie", "Um", days=1)
        second = self.mine(Movie, "movie", "Dois", days=2)
        self.resembling(first, ["101", "102", "103"])
        self.resembling(second, ["103", "104"])

        cards = self.screen()["featured"]

        self.assertEqual(cards[0]["media_id"], "103")
        self.assertEqual(cards, self.screen()["featured"])

    def test_at_most_twenty(self):
        seed = self.mine(Movie, "movie", "Um", days=1)
        self.resembling(seed, [str(one) for one in range(100, 140)])

        self.assertEqual(len(self.screen()["featured"]), 20)

    def test_without_history_what_is_popular(self):
        self.known("7")
        self.listed("movie", ["7"])

        (card,) = self.screen()["featured"]

        self.assertEqual(card["reason"]["kind"], "popular")
        self.assertTrue(card["released"])

    def test_a_title_ranked_twice_is_featured_once(self):
        self.known("7")
        self.known("8")
        # TMDB's pages overlap.
        self.listed("movie", ["7", "8", "8", "7"])

        self.assertEqual(
            sorted(card["media_id"] for card in self.screen()["featured"]),
            ["7", "8"],
        )

    def test_a_title_not_out_cannot_be_said_watched(self):
        self.known("7", release_date=timezone.localdate() + timedelta(days=3))
        self.known("8", release_date=None)
        self.listed("movie", ["7", "8"])

        self.assertEqual(
            [card["released"] for card in self.screen()["featured"]],
            [False, False],
        )

    def test_wanting_it_takes_it_out_and_undo_brings_it_back(self):
        seed = self.mine(Movie, "movie", "Um", days=1)
        self.resembling(seed, ["101", "102"])
        body = {"media_type": "movie", "source": "tmdb", "media_id": "101"}

        added = self.client.post(LIBRARY_URL, body, content_type="application/json")

        self.assertEqual(ids(self.screen()["featured"]), {"102"})
        entry = added.json()["entry_id"]
        self.client.delete(f"/api/shelfaware/v1/entries/movie/{entry}/")
        self.assertEqual(ids(self.screen()["featured"]), {"101", "102"})

    def test_says_it_is_preparing_and_asks_for_the_job_once(self):
        with (
            patch(QUEUE_JOB) as job,
            patch(
                "shelfaware.api.views.cache.add",
                side_effect=[True, False],
            ),
        ):
            self.assertTrue(self.screen()["preparing"])
            self.screen()

        job.assert_called_once_with()

    def test_a_media_it_does_not_cover(self):
        data = self.screen(media=MediaTypes.BOOK.value)

        self.assertFalse(data["supported"])
        self.assertEqual((data["featured"], data["shelves"]), ([], []))
        self.assertFalse(data["preparing"])

    def test_needs_a_login(self):
        self.assertIn(Client().get(URL).status_code, (401, 403))


class NeverSuggestTests(DiscoverTestCase):
    def setUp(self):
        super().setUp()
        self.seed = self.mine(Movie, "movie", "Um", days=1)
        self.resembling(self.seed, ["101", "102", "103", "104", "105"])

    def test_leaves_the_card_and_the_shelves_and_is_listed(self):
        self.assertEqual(self.dismiss("101").status_code, 204)

        data = self.screen(base="recent")

        self.assertNotIn("101", ids(data["featured"]))
        self.assertNotIn("101", ids(data["shelves"][0]["cards"]))
        self.assertEqual(
            data["dismissed"],
            [
                {
                    "media_type": "movie",
                    "source": "tmdb",
                    "media_id": "101",
                    "title": "Título 101",
                },
            ],
        )

    def test_bringing_it_back(self):
        self.dismiss("101")

        response = self.client.delete(
            f"{DISMISSED_URL}?media_type=movie&source=tmdb&media_id=101",
        )

        self.assertEqual(response.status_code, 204)
        self.assertIn("101", ids(self.screen()["featured"]))

    def test_is_per_user(self):
        other = Client()
        other.force_login(self.other)
        other.post(
            DISMISSED_URL,
            {
                "media_type": "movie",
                "source": "tmdb",
                "media_id": "101",
                "title": "x",
            },
            content_type="application/json",
        )

        self.assertIn("101", ids(self.screen()["featured"]))
        self.assertEqual(Dismissed.objects.get().user, self.other)

    def test_only_a_suggested_identity(self):
        for wrong in (
            {"media_type": "book", "source": "hardcover", "media_id": "1"},
            {"media_type": "movie", "source": "manual", "media_id": "1"},
            {"media_type": "movie", "source": "tmdb", "media_id": "1/.."},
        ):
            response = self.client.post(
                DISMISSED_URL,
                {"title": "x", **wrong},
                content_type="application/json",
            )
            self.assertEqual(response.status_code, 400, wrong)

    def test_the_ranking_still_shows_it(self):
        self.listed("movie", ["101"])
        self.dismiss("101")

        results = self.client.get(RANKING_URL, {"media": "movie"}).json()["results"]

        self.assertEqual(ids(results), {"101"})


class ShelfTests(DiscoverTestCase):
    def test_one_shelf_per_latest_title_and_none_too_short(self):
        older = self.mine(Movie, "movie", "Antigo", days=9)
        newer = self.mine(Movie, "movie", "Novo", days=1)
        short = self.mine(Movie, "movie", "Curto", days=3)
        self.resembling(older, ["101", "102", "103", "104"])
        self.resembling(newer, [str(one) for one in range(200, 225)])
        self.resembling(short, ["301", "302", "303"])

        shelves = self.screen(base="recent")["shelves"]

        self.assertEqual(
            [shelf["reason"]["title"] for shelf in shelves],
            ["Novo", "Antigo"],
        )
        self.assertEqual(len(shelves[0]["cards"]), 20)

    def test_games_are_played_and_paused_ones_count(self):
        seed = self.mine(Game, "game", "Abissal", status=Status.PAUSED)
        self.resembling(seed, ["101", "102", "103", "104"])

        (shelf,) = self.screen(base="recent")["shelves"]

        self.assertEqual(shelf["reason"]["kind"], "played")

    def test_favourites_then_high_scores(self):
        favourite = self.mine(Movie, "movie", "Favorito", days=50)
        nine = self.mine(Movie, "movie", "Nove", days=1, score=9)
        seven = self.mine(Movie, "movie", "Sete", days=2, score=7)
        Favorite.objects.create(user=self.user, item=favourite.item)
        for index, seed in enumerate((favourite, nine, seven)):
            self.resembling(seed, [f"{index}{one}" for one in range(100, 104)])

        shelves = self.screen(base="favorite")["shelves"]

        self.assertEqual(
            [(one["reason"]["kind"], one["reason"]["title"]) for one in shelves],
            [("favorite", "Favorito"), ("score", "Nove")],
        )
        self.assertEqual(shelves[1]["reason"]["score"], 9)

    def test_something_of_a_genre_hardly_seen(self):
        for index in range(25):
            self.mine(Movie, "movie", f"Drama {index}", days=index, genres=["Drama"])
        self.mine(Movie, "movie", "Rara", days=40, genres=["Comedy"])
        ids_ = ["101", "102", "103", "104"]
        for one in ids_:
            self.known(one, genres=["Comedy"])
        for one in ("201", "202", "203", "204"):
            self.known(one, genres=["Drama"])
        self.listed("movie", [*ids_, "201", "202", "203", "204"])

        (shelf,) = self.screen(base="variety")["shelves"]

        self.assertEqual(shelf["reason"]["genre"], "Comedy")
        self.assertEqual(ids(shelf["cards"]), set(ids_))

    def queued(self, name, minutes, **fields):
        return self.mine(
            Movie,
            "movie",
            name,
            status=Status.PLANNING,
            minutes=minutes,
            **fields,
        )

    def test_the_queue(self):
        self.mine(Movie, "movie", "Visto", days=1, genres=["Drama"])
        short = [self.queued(f"Curto {one}", 90, genres=["Drama"]) for one in range(3)]
        long = self.queued("Longo", 240, genres=["Drama"])
        dismissed = self.queued("Dispensado", 90, genres=["Drama"])
        unreleased = self.queued("Futuro", 90, genres=["Drama"])
        self.queued("Curto 3", 100, genres=["Comedy"])
        self.mine(Movie, "movie", "Parado", status=Status.PAUSED, minutes=90)
        Event.objects.create(
            item=unreleased.item,
            datetime=timezone.now() + timedelta(days=9),
        )
        self.dismiss(dismissed.item.media_id)

        shelves = {
            one["reason"]["kind"]: [card["title"] for card in one["cards"]]
            for one in self.screen(base="queue")["shelves"]
        }

        short_names = {entry.item.title for entry in short}
        self.assertEqual(set(shelves["queue_night"]), short_names | {"Curto 3"})
        self.assertEqual(set(shelves["queue_match"]), short_names | {long.item.title})
        # The one waiting longest first; no paused, unreleased or dismissed one.
        self.assertEqual(
            shelves["queue_old"],
            ["Curto 0", "Curto 1", "Curto 2", "Longo", "Curto 3"],
        )
        # Dismissed from the queue, it is still planned.
        self.assertEqual(Movie.objects.get(pk=dismissed.pk).status, "Planning")

    def test_a_series_takes_all_its_episodes(self):
        planned = discover.Planned(
            "anime",
            "mal",
            "1",
            1,
            "x",
            "",
            timezone.now(),
            [],
            minutes=24,
            episodes=12,
        )

        self.assertEqual(planned.total, 288)

    def test_mixed_is_at_most_three_of_different_kinds(self):
        seed = self.mine(Movie, "movie", "Visto", days=1, score=9, genres=["Drama"])
        self.resembling(seed, ["101", "102", "103", "104"], genres=["Comedy"])
        for one in range(4):
            self.queued(f"Fila {one}", 90)

        shelves = self.screen()["shelves"]

        self.assertEqual(len(shelves), 3)
        self.assertEqual(len({shelf["base"] for shelf in shelves}), 3)

    def test_only_the_media_chosen(self):
        movie = self.mine(Movie, "movie", "Filme", days=1)
        anime = self.mine(Anime, "anime", "Anime", days=1)
        self.resembling(movie, ["101", "102", "103", "104"])
        self.resembling(anime, ["201", "202", "203", "204"])

        data = self.screen(media="anime", base="recent")

        self.assertEqual([one["reason"]["title"] for one in data["shelves"]], ["Anime"])
        self.assertEqual({card["media_type"] for card in data["featured"]}, {"anime"})


class RankingTests(DiscoverTestCase):
    def setUp(self):
        super().setUp()
        self.mine(Movie, "movie", "Visto", days=1, genres=["Mystery"])
        genres = ["Comedy", "Mystery", "Comedy", "Mystery"]
        for index, name in enumerate(genres, start=1):
            self.known(f"10{index}", genres=[name])
        self.known("105", hidden=True)
        self.listed("movie", ["101", "105", "102", "103", "104"])

    def ranking(self, **params):
        response = self.client.get(RANKING_URL, {"media": "movie", **params})
        self.assertEqual(response.status_code, 200)
        return response.json()

    def places(self, data):
        return [(one["position"], one["media_id"]) for one in data["results"]]

    def test_a_title_ranked_twice_has_one_place(self):
        CatalogList.objects.all().delete()
        self.listed("movie", ["101", "102", "101", "103"])

        self.assertEqual(
            self.places(self.ranking()),
            [(1, "101"), (2, "102"), (3, "103")],
        )

    def test_positions_and_genres_offered(self):
        data = self.ranking()

        self.assertEqual(
            self.places(data),
            [(1, "101"), (2, "102"), (3, "103"), (4, "104")],
        )
        self.assertEqual(data["genres"], ["Comedy", "Mystery"])
        self.assertEqual(data["taste"], ["Mystery"])

    def test_my_taste_keeps_the_world_positions(self):
        self.assertEqual(
            self.places(self.ranking(mode="taste")),
            [(2, "102"), (4, "104")],
        )

    def test_chosen_genres(self):
        self.assertEqual(
            self.places(self.ranking(mode="genres", genre="Comedy")),
            [(1, "101"), (3, "103")],
        )
        self.assertEqual(len(self.ranking(mode="genres")["results"]), 4)

    def test_marks_what_is_in_the_library(self):
        entry = self.mine(Movie, "movie", "Meu", days=2, score=9)
        Item.objects.filter(pk=entry.item_id).update(media_id="101")

        first = self.ranking()["results"][0]

        self.assertEqual(
            (first["status"], first["score"], first["item_id"]),
            ("Completed", 9, entry.item_id),
        )

    def test_at_most_ten(self):
        CatalogList.objects.all().delete()
        self.listed("movie", [str(one) for one in range(500, 530)])

        self.assertEqual(len(self.ranking()["results"]), 10)
