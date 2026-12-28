from datetime import timedelta
from unittest.mock import patch

from django.test import Client
from django.utils import timezone

from app.models import TV, Item, Movie, Status
from app.providers.services import ProviderAPIError
from shelfaware.tests.base import LIBRARY_URL, LibraryTestCase

SEARCH_URL = "/api/shelfaware/v1/search/"
SEARCH = "shelfaware.catalogue.services.search"
METADATA = "app.models.providers.services.get_media_metadata"

FOUND = {
    "page": 1,
    "total_pages": 3,
    "results": [
        {
            "media_id": 1,
            "source": "tmdb",
            "media_type": "movie",
            "title": "Alien",
            "image": "x.jpg",
        },
        {
            "media_id": 348,
            "source": "tmdb",
            "media_type": "movie",
            "title": "Aliens",
            "image": None,
        },
    ],
}

FILM = {"title": "Aliens", "image": "x.jpg", "max_progress": 1, "details": {}}


def entry_url(media_type, entry_id):
    return f"/api/shelfaware/v1/entries/{media_type}/{entry_id}/"


class SearchTests(LibraryTestCase):
    def setUp(self):
        """No test asks a provider what its search says beyond Yamtrack's."""
        super().setUp()
        patcher = patch(
            "shelfaware.catalogue.sources.told_by_search",
            return_value={},
        )
        self.said = patcher.start()
        self.addCleanup(patcher.stop)

    def search(self, **params):
        return self.client.get(SEARCH_URL, {"media": "movie", "q": "alien", **params})

    def test_marks_what_is_already_there(self):
        with patch(METADATA, return_value=FILM):
            # The first title added gets media_id "1".
            movie = self.add(Movie, "movie", "Alien", status=Status.PLANNING)

        with patch(SEARCH, return_value=FOUND) as provider:
            data = self.search(page=2).json()

        provider.assert_called_once_with("movie", "alien", 2, "tmdb")
        first, second = data["results"]
        self.assertEqual(
            (first["item_id"], first["status"]), (movie.item_id, "Planning")
        )
        self.assertEqual((second["item_id"], second["status"]), (None, None))
        self.assertIn("/details/tmdb/movie/348/aliens", second["yamtrack_url"])
        self.assertEqual(data["total_pages"], 3)

    def test_someone_elses_library_is_not_shown(self):
        with patch(METADATA, return_value=FILM):
            self.add(Movie, "movie", "Alien", user=self.other)

        with patch(SEARCH, return_value=FOUND):
            results = self.search().json()["results"]

        self.assertIsNone(results[0]["status"])

    def test_remembers_the_type_searched(self):
        with patch(SEARCH, return_value=FOUND):
            self.search()

        me = self.client.get("/api/shelfaware/v1/me/").json()
        self.assertEqual(me["last_search_type"], "movie")

    def test_needs_a_text_and_a_type(self):
        self.assertEqual(self.search(q="").status_code, 400)
        self.assertEqual(self.search(media="episode").status_code, 400)

    def test_names_the_provider_that_failed(self):
        error = ProviderAPIError("tmdb", Exception("down"))

        with patch(SEARCH, side_effect=error):
            response = self.search()

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["provider"], "The Movie Database")


@patch(METADATA, return_value=FILM)
class AddTests(LibraryTestCase):
    def post(self, client=None, **data):
        body = {"media_type": "movie", "source": "tmdb", "media_id": "348", **data}
        return (client or self.client).post(
            LIBRARY_URL, body, content_type="application/json"
        )

    def test_adds_as_planned(self, _):
        response = self.post()

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["title"]["status"], "Planning")
        movie = Movie.objects.get()
        self.assertEqual(movie.id, response.json()["entry_id"])
        self.assertEqual((movie.user, movie.item.title), (self.user, "Aliens"))
        self.assertIsNone(movie.end_date)

    def test_adds_as_completed_with_the_date(self, _):
        self.post(status="Completed")

        movie = Movie.objects.get()
        self.assertIsNotNone(movie.end_date)
        self.assertEqual(movie.progress, 1)

    def test_adding_twice_creates_nothing(self, _):
        self.post()

        response = self.post(status="Completed")

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json()["entry_id"])
        self.assertEqual(response.json()["title"]["status"], "Planning")
        self.assertEqual(Movie.objects.count(), 1)

    def test_only_the_searched_provider_and_a_plain_id(self, metadata):
        self.assertEqual(self.post(source="manual").status_code, 400)
        self.assertEqual(self.post(media_id="1/../account").status_code, 400)
        metadata.assert_not_called()

    def test_provider_failure_creates_nothing(self, metadata):
        metadata.side_effect = ProviderAPIError("tmdb", Exception("down"))

        self.assertEqual(self.post().status_code, 503)
        self.assertEqual(Item.objects.count(), 0)

    def test_undo_removes_the_entry(self, _):
        entry = self.post().json()["entry_id"]

        response = self.client.delete(entry_url("movie", entry))

        self.assertEqual(response.status_code, 204)
        self.assertEqual(Movie.objects.count(), 0)

    def test_undo_is_refused_for_old_or_foreign_entries(self, _):
        entry = self.post().json()["entry_id"]
        stranger = Client()
        stranger.force_login(self.other)
        self.assertEqual(stranger.delete(entry_url("movie", entry)).status_code, 404)

        later = timezone.now() + timedelta(minutes=6)
        with patch("shelfaware.actions.timezone.now", return_value=later):
            response = self.client.delete(entry_url("movie", entry))

        self.assertEqual(response.status_code, 404)
        self.assertEqual(Movie.objects.count(), 1)
        self.assertEqual(
            self.client.delete(entry_url("episode", entry)).status_code, 404
        )


class AddSeriesTests(LibraryTestCase):
    def test_undo_takes_the_episodes_too(self):
        season = {
            "image": "x",
            "episodes": [
                {"episode_number": 1, "air_date": "2020-01-01", "still_path": None}
            ],
        }

        def metadata(media_type, *_args, **_kwargs):
            if media_type == "tv_with_seasons":
                return {"season/1": season}
            return {
                "title": "Série",
                "image": "x",
                "max_progress": 1,
                "related": {
                    "seasons": [
                        {
                            "season_number": 1,
                            "first_air_date": "2020-01-01",
                            "image": "x",
                        }
                    ]
                },
            }

        with patch(METADATA, side_effect=metadata):
            body = {
                "media_type": "tv",
                "source": "tmdb",
                "media_id": "7",
                "status": "Completed",
            }
            added = self.client.post(
                LIBRARY_URL, body, content_type="application/json"
            ).json()
            self.assertEqual(added["title"]["progress"], 1)
            self.client.delete(entry_url("tv", added["entry_id"]))

        self.assertEqual(TV.objects.count(), 0)
