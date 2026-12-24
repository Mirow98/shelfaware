"""Recording episodes, anime progress, new viewings and their details."""

from datetime import timedelta
from unittest.mock import patch

from django.core.cache import cache
from django.test import Client
from django.utils import timezone

from app.models import TV, Anime, Episode, Game, Item, Movie, Season, Status
from app.providers.services import ProviderAPIError
from shelfaware.tests.base import LibraryTestCase

METADATA = "app.providers.services.get_media_metadata"
API = "/api/shelfaware/v1"
AIRED = "2001-02-03"
UNAIRED = "2999-01-01"


class Provider:
    """A series whose seasons hold the given air dates, and titles of 12."""

    def __init__(self, seasons):
        self.seasons = seasons
        self.status = "Returning Series"

    def season(self, number):
        return {
            "image": "none",
            "details": {},
            "episodes": [
                {
                    "episode_number": index,
                    "air_date": air_date,
                    "name": f"E{index}",
                    "still_path": None,
                }
                for index, air_date in enumerate(self.seasons[number], start=1)
            ],
        }

    def __call__(self, media_type, media_id, source, season_numbers=None, *args):
        if media_type == "season":
            return self.season(season_numbers[0])
        show = {
            "title": "Show",
            "image": "none",
            "max_progress": 12,
            "details": {"seasons": len(self.seasons), "status": self.status},
            "related": {
                "seasons": [
                    {
                        "season_number": number,
                        "max_progress": len(air_dates),
                        "image": "none",
                        "first_air_date": air_dates[0],
                    }
                    for number, air_dates in sorted(self.seasons.items())
                ],
            },
        }
        if media_type == "tv_with_seasons":
            return show | {f"season/{n}": self.season(n) for n in season_numbers}
        return show


class EpisodeTestCase(LibraryTestCase):
    """A series of two seasons of three episodes and two specials."""

    def setUp(self):
        super().setUp()
        cache.clear()
        self.provider = Provider(
            {0: [AIRED, AIRED], 1: [AIRED] * 3, 2: [AIRED] * 3},
        )
        patcher = patch(METADATA, side_effect=self.provider)
        patcher.start()
        self.addCleanup(patcher.stop)

    def show(self, status=Status.PLANNING, user=None):
        item, _ = Item.objects.get_or_create(
            media_id="8",
            source="tmdb",
            media_type="tv",
            season_number=None,
            defaults={"title": "Show", "image": "none"},
        )
        show = TV(item=item, user=user or self.user, status=status.value)
        TV.save_base(show)
        return show

    def season(self, show, number, status, *episodes):
        item, _ = Item.objects.get_or_create(
            media_id="8",
            source="tmdb",
            media_type="season",
            season_number=number,
            defaults={"title": "Show", "image": "none"},
        )
        season = Season(
            item=item,
            user=show.user,
            related_tv=show,
            status=status.value,
        )
        Season.save_base(season)
        for index in episodes:
            episode_item, _ = Item.objects.get_or_create(
                media_id="8",
                source="tmdb",
                media_type="episode",
                season_number=number,
                episode_number=index,
                defaults={"title": "Show", "image": "none"},
            )
            Episode.save_base(
                Episode(
                    item=episode_item,
                    related_season=season,
                    end_date=timezone.now() - timedelta(days=100 - index),
                ),
            )
        return season

    def finished(self):
        """A completed series with both seasons seen."""
        show = self.show(Status.COMPLETED)
        for number in (1, 2):
            self.season(show, number, Status.COMPLETED, 1, 2, 3)
        return show

    def url(self, show, season, episode=None):
        base = f"{API}/items/{show.item_id}/seasons/{season}"
        if episode is None:
            return f"{base}/watch-released/"
        return f"{base}/episodes/{episode}/"

    def statuses(self):
        show = TV.objects.get(user=self.user).status
        seasons = {
            season.item.season_number: season.status
            for season in Season.objects.filter(user=self.user)
        }
        return show, seasons

    def undo(self, show, response):
        return self.client.post(
            f"{API}/items/{show.item_id}/progress/undo/",
            {"token": response.json()["undo"]},
            content_type="application/json",
        )


class CompletedSeriesTests(EpisodeTestCase):
    """Nothing completed is taken back by watching, except by a new season."""

    def assert_all_completed(self):
        show, seasons = self.statuses()
        self.assertEqual(show, "Completed")
        for number, status in seasons.items():
            if number:
                self.assertEqual(status, "Completed", number)

    def test_rewatching_keeps_everything_completed(self):
        show = self.finished()

        for episode in (1, 3):
            response = self.client.post(self.url(show, 1, episode))
            self.assertEqual(response.status_code, 200)

        self.assert_all_completed()
        self.assertEqual(response.json()["title"]["status"], "Completed")
        self.assertEqual(Episode.objects.count(), 8)

    def test_specials_leave_the_series_completed(self):
        show = self.finished()

        self.client.post(self.url(show, 0, 1))

        self.assert_all_completed()
        self.assertEqual(self.statuses()[1][0], "In progress")

        self.client.post(self.url(show, 0, 2))

        self.assert_all_completed()
        self.assertEqual(self.statuses()[1][0], "Completed")

    def test_all_released_specials_leave_the_series_completed(self):
        show = self.finished()

        self.client.post(self.url(show, 0))

        self.assert_all_completed()
        self.assertEqual(self.statuses()[1][0], "Completed")

    def test_a_hole_in_a_completed_season_changes_nothing(self):
        show = self.show(Status.COMPLETED)
        self.season(show, 1, Status.COMPLETED, 3)

        self.client.post(self.url(show, 1, 1))
        self.assert_all_completed()
        self.client.post(self.url(show, 1))

        self.assert_all_completed()
        self.assertEqual(Episode.objects.count(), 3)

    def test_a_new_season_puts_the_series_in_progress(self):
        show = self.show(Status.COMPLETED)
        self.season(show, 1, Status.COMPLETED, 1, 2, 3)

        response = self.client.post(self.url(show, 2, 1))

        self.assertEqual(
            self.statuses(),
            ("In progress", {1: "Completed", 2: "In progress"}),
        )

        self.undo(show, response)

        self.assertEqual(self.statuses(), ("Completed", {1: "Completed"}))

    def test_finishing_the_new_season_completes_the_series_again(self):
        show = self.show(Status.COMPLETED)
        self.season(show, 1, Status.COMPLETED, 1, 2, 3)

        for episode in (1, 2, 3):
            self.client.post(self.url(show, 2, episode))

        self.assert_all_completed()

    def test_unmarking_a_rewatch_keeps_it_completed(self):
        show = self.finished()
        self.client.post(self.url(show, 1, 1))

        self.client.delete(self.url(show, 1, 1))

        self.assert_all_completed()
        self.assertEqual(Episode.objects.count(), 6)

    def test_unmarking_a_special_keeps_the_series_completed(self):
        show = self.finished()
        self.client.post(self.url(show, 0, 1))

        self.client.delete(self.url(show, 0, 1))

        self.assert_all_completed()

    def test_unmarking_the_only_viewing_follows_yamtrack(self):
        show = self.finished()

        self.client.delete(self.url(show, 2, 3))

        self.assertEqual(
            self.statuses(),
            ("In progress", {1: "Completed", 2: "In progress"}),
        )


class MarkingTests(EpisodeTestCase):
    def test_the_first_episode_starts_season_and_series(self):
        show = self.show()

        response = self.client.post(self.url(show, 1, 2))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.statuses(), ("In progress", {1: "In progress"}))

    def test_the_last_episode_completes_the_season_and_opens_the_next(self):
        show = self.show()

        self.client.post(self.url(show, 1, 3))

        self.assertEqual(
            self.statuses(),
            ("In progress", {1: "Completed", 2: "In progress"}),
        )

    def test_the_finale_of_the_last_season_completes_the_series(self):
        show = self.show(Status.IN_PROGRESS)
        self.season(show, 1, Status.COMPLETED, 1, 2, 3)
        self.season(show, 2, Status.IN_PROGRESS, 1, 2)

        response = self.client.post(self.url(show, 2, 3))

        self.assertEqual(self.statuses()[0], "Completed")
        self.undo(show, response)
        self.assertEqual(
            self.statuses(),
            ("In progress", {1: "Completed", 2: "In progress"}),
        )
        self.assertEqual(Episode.objects.count(), 5)

    def test_all_released_fills_holes_and_leaves_what_has_not_aired(self):
        self.provider.seasons[1] = [AIRED, AIRED, UNAIRED]
        show = self.show()
        self.season(show, 1, Status.IN_PROGRESS, 2)

        response = self.client.post(self.url(show, 1))

        self.assertEqual(response.json()["amount"], 1)
        self.assertEqual(self.statuses(), ("In progress", {1: "In progress"}))
        self.assertEqual(Episode.objects.count(), 2)

    def test_all_released_of_a_whole_season_moves_to_the_next(self):
        show = self.show()

        response = self.client.post(self.url(show, 1))

        self.assertEqual(response.json()["amount"], 3)
        self.assertEqual(
            self.statuses(),
            ("In progress", {1: "Completed", 2: "In progress"}),
        )
        self.assertEqual(self.client.post(self.url(show, 1)).status_code, 409)

    def test_all_released_are_recorded_without_a_date(self):
        show = self.show()

        self.client.post(self.url(show, 1))

        self.assertEqual([one.end_date for one in Episode.objects.all()], [None] * 3)

    def test_an_episode_not_aired_cannot_be_marked(self):
        self.provider.seasons[1] = [AIRED, AIRED, UNAIRED]
        show = self.show()

        response = self.client.post(self.url(show, 1, 3))

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["detail"], "not_released")
        self.assertFalse(Season.objects.exists())

    def test_what_the_series_does_not_have_is_not_found(self):
        show = self.show()

        self.assertEqual(self.client.post(self.url(show, 9, 1)).status_code, 404)
        self.assertEqual(self.client.post(self.url(show, 1, 9)).status_code, 404)
        self.assertEqual(self.client.delete(self.url(show, 1, 1)).status_code, 404)

    def test_provider_down_saves_nothing(self):
        show = self.show()
        error = ProviderAPIError("tmdb", Exception("down"))

        with patch(METADATA, side_effect=error):
            response = self.client.post(self.url(show, 1, 1))

        self.assertEqual(response.status_code, 503)
        self.assertFalse(Season.objects.exists())

    def test_editing_a_date_changes_no_status(self):
        show = self.finished()
        episode = Episode.objects.first()

        response = self.client.patch(
            f"{API}/episodes/{episode.id}/",
            {"end_date": "2002-03-04T10:00"},
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 204)
        episode.refresh_from_db()
        self.assertEqual(timezone.localtime(episode.end_date).year, 2002)
        self.assertEqual(self.statuses()[0], "Completed")
        self.assertEqual(show.seasons.count(), 2)

    def test_another_user_reaches_nothing(self):
        show = self.finished()
        episode = Episode.objects.first()
        stranger = Client()
        stranger.force_login(self.other)

        self.assertEqual(stranger.post(self.url(show, 1, 1)).status_code, 404)
        self.assertEqual(stranger.delete(self.url(show, 1, 1)).status_code, 404)
        self.assertEqual(stranger.post(self.url(show, 1)).status_code, 404)
        response = stranger.patch(
            f"{API}/episodes/{episode.id}/",
            {"end_date": None},
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 404)
        self.assertEqual(Episode.objects.count(), 6)
        data = stranger.get(f"{API}/titles/tv/tmdb/8/seasons/1/").json()
        self.assertEqual(data["episodes"][0]["viewings"], [])


class DatedViewingTests(EpisodeTestCase):
    def post(self, show, season, episode, **body):
        return self.client.post(
            self.url(show, season, episode),
            body,
            content_type="application/json",
        )

    def test_a_rewatch_takes_the_date_given(self):
        show = self.finished()

        self.assertEqual(
            self.post(show, 1, 1, date="2010-05-06T21:00").status_code,
            200,
        )
        self.post(show, 1, 2, date=None)

        added = Episode.objects.order_by("-id")[:2]
        self.assertIsNone(added[0].end_date)
        self.assertEqual(timezone.localtime(added[1].end_date).year, 2010)
        self.assertEqual(self.statuses()[0], "Completed")

    def test_any_viewing_can_be_deleted_and_a_rewatch_reopens_nothing(self):
        show = self.finished()
        first = Episode.objects.get(
            related_season__item__season_number=2,
            item__episode_number=3,
        )
        self.post(show, 2, 3)

        response = self.client.delete(f"{API}/episodes/{first.id}/")

        self.assertEqual(response.status_code, 204)
        self.assertFalse(Episode.objects.filter(id=first.id).exists())
        self.assertEqual(Episode.objects.count(), 6)
        self.assertEqual(
            self.statuses(),
            ("Completed", {1: "Completed", 2: "Completed"}),
        )

    def test_another_users_viewing_cannot_be_deleted(self):
        self.finished()
        episode = Episode.objects.first()
        stranger = Client()
        stranger.force_login(self.other)

        response = stranger.delete(f"{API}/episodes/{episode.id}/")

        self.assertEqual(response.status_code, 404)
        self.assertEqual(Episode.objects.count(), 6)


class SeasonListTests(EpisodeTestCase):
    def test_episodes_with_their_viewings(self):
        self.provider.seasons[1] = [AIRED, AIRED, UNAIRED]
        show = self.show(Status.IN_PROGRESS)
        self.season(show, 1, Status.IN_PROGRESS, 1, 1, 7)

        data = self.client.get(f"{API}/titles/tv/tmdb/8/seasons/1/").json()

        self.assertEqual([len(one["viewings"]) for one in data["episodes"]], [2, 0, 0])
        self.assertFalse(data["episodes"][2]["released"])
        self.assertEqual(data["orphans"][0]["number"], 7)

    def test_unknown_season(self):
        response = self.client.get(f"{API}/titles/tv/tmdb/8/seasons/9/")

        self.assertEqual(response.status_code, 404)


class AnimeTests(LibraryTestCase):
    def setUp(self):
        super().setUp()
        patcher = patch(METADATA, return_value={"max_progress": 12})
        patcher.start()
        self.addCleanup(patcher.stop)

    def to(self, anime, number):
        return self.client.post(
            f"{API}/items/{anime.item_id}/progress/",
            {"to": number},
            content_type="application/json",
        )

    def anime(self, status, progress):
        anime = self.add(Anime, "anime", "A", status=status)
        Anime.objects.filter(pk=anime.pk).update(progress=progress)
        return anime

    def test_the_last_episode_completes_and_can_be_undone(self):
        anime = self.anime(Status.PLANNING, 0)

        response = self.to(anime, 12)

        self.assertEqual(response.json()["title"]["status"], "Completed")
        undone = self.client.post(
            f"{API}/items/{anime.item_id}/progress/undo/",
            {"token": response.json()["undo"]},
            content_type="application/json",
        )
        self.assertEqual(
            (undone.json()["status"], undone.json()["progress"]),
            ("Planning", 0),
        )

    def test_lowering_keeps_a_completed_anime_completed(self):
        anime = self.anime(Status.COMPLETED, 12)

        title = self.to(anime, 5).json()["title"]

        self.assertEqual((title["status"], title["progress"]), ("Completed", 5))

    def test_unknown_total_completes_nothing(self):
        anime = self.anime(Status.IN_PROGRESS, 3)

        with patch(METADATA, return_value={"max_progress": None}):
            title = self.to(anime, 40).json()["title"]

        self.assertEqual((title["status"], title["progress"]), ("In progress", 40))

    def test_only_anime(self):
        movie = self.add(Movie, "movie", "Filme")

        self.assertEqual(self.to(movie, 1).status_code, 409)


@patch(METADATA, return_value={"max_progress": 1})
class ViewingTests(LibraryTestCase):
    def again(self, entry):
        return self.client.post(f"{API}/items/{entry.item_id}/viewings/")

    def edit(self, media_type, entry, **data):
        return self.client.patch(
            f"{API}/entries/{media_type}/{entry.id}/",
            data,
            content_type="application/json",
        )

    def test_a_new_viewing_copies_the_score_and_can_be_removed(self, _):
        movie = self.add(Movie, "movie", "Filme", days=400, score=8, notes="first")

        response = self.again(movie)

        self.assertEqual(response.status_code, 201)
        new = Movie.objects.get(pk=response.json()["entry_id"])
        self.assertEqual((new.score, new.notes, new.status), (8, "", "Completed"))
        self.assertIsNotNone(new.end_date)
        self.client.delete(f"{API}/entries/movie/{new.id}/")
        self.assertEqual(list(Movie.objects.all()), [movie])

    def old(self, entry):
        """Pretend the entry was made long ago, past the time to undo it."""
        type(entry).objects.filter(pk=entry.pk).update(
            created_at=timezone.now() - timedelta(days=1),
        )

    def test_a_new_viewing_takes_the_date_given(self, _):
        movie = self.add(Movie, "movie", "Filme", days=400)
        url = f"{API}/items/{movie.item_id}/viewings/"

        for date, year in (("2015-01-02T20:00", 2015), (None, None)):
            response = self.client.post(
                url,
                {"date": date},
                content_type="application/json",
            )
            new = Movie.objects.get(pk=response.json()["entry_id"])
            found = new.end_date and timezone.localtime(new.end_date).year
            self.assertEqual(found, year)

    def test_any_viewing_can_be_deleted_but_not_the_only_one(self, _):
        movie = self.add(Movie, "movie", "Filme", days=400)
        self.old(movie)
        url = f"{API}/entries/movie/{movie.id}/"
        self.assertEqual(self.client.delete(url).status_code, 404)

        new = self.again(movie).json()["entry_id"]

        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertEqual([one.id for one in Movie.objects.all()], [new])

    def test_playing_again_starts_with_no_hours(self, _):
        game = self.add(Game, "game", "Jogo", status=Status.PLANNING)
        Game.objects.filter(pk=game.pk).update(status="Completed", progress=600)

        response = self.again(game)

        new = Game.objects.get(pk=response.json()["entry_id"])
        self.assertEqual((new.status, new.progress), ("In progress", 0))
        self.assertIsNotNone(new.start_date)

    def test_only_completed_titles_and_never_a_series(self, _):
        movie = self.add(Movie, "movie", "Filme", status=Status.PLANNING)
        show = self.add(TV, "tv", "Série", status=Status.PLANNING)

        self.assertEqual(self.again(movie).status_code, 409)
        self.assertEqual(self.again(show).status_code, 409)

    def test_note_and_dates_work_with_the_provider_down(self, fetch):
        movie = self.add(Movie, "movie", "Filme")
        fetch.side_effect = ProviderAPIError("tmdb", Exception("down"))

        response = self.edit(
            "movie",
            movie,
            notes="one\ntwo\n",
            start_date="2020-01-02",
            end_date="2020-01-03",
        )

        self.assertEqual(response.status_code, 204)
        movie.refresh_from_db()
        self.assertEqual(movie.notes, "one\ntwo\n")
        self.assertEqual(timezone.localtime(movie.end_date).day, 3)
        self.assertEqual(movie.status, "Completed")
        self.assertEqual(movie.history.first().history_user, self.user)

    def test_finish_before_start_saves_nothing(self, _):
        movie = self.add(Movie, "movie", "Filme")

        response = self.edit(
            "movie",
            movie,
            notes="x",
            start_date="2020-01-03",
            end_date="2020-01-02",
        )

        self.assertEqual(response.status_code, 409)
        movie.refresh_from_db()
        self.assertEqual((movie.notes, movie.start_date), ("", None))

    def test_hours_of_a_game_change_no_status(self, _):
        game = self.add(Game, "game", "Jogo", status=Status.IN_PROGRESS)

        self.assertEqual(self.edit("game", game, progress=90).status_code, 204)

        game.refresh_from_db()
        self.assertEqual((game.progress, game.status), (90, "In progress"))

    def test_a_series_has_only_the_note(self, _):
        show = self.add(TV, "tv", "Série", status=Status.PLANNING)

        self.assertEqual(self.edit("tv", show, notes="n").status_code, 204)
        response = self.edit("tv", show, end_date="2020-01-01")

        self.assertEqual(response.status_code, 409)

    def test_hours_are_only_for_games(self, _):
        movie = self.add(Movie, "movie", "Filme")

        self.assertEqual(self.edit("movie", movie, progress=1).status_code, 409)

    def test_another_users_viewing_is_not_found(self, _):
        movie = self.add(Movie, "movie", "Filme", user=self.other, notes="secret")

        self.assertEqual(self.edit("movie", movie, notes="x").status_code, 404)
        self.assertEqual(self.again(movie).status_code, 404)
        movie.refresh_from_db()
        self.assertEqual(movie.notes, "secret")


class UndatedEpisodeTests(EpisodeTestCase):
    """Episodes the provider lists without an air date."""

    def season_one(self, air_dates, *, ended=False, later=UNAIRED):
        self.provider.seasons = {1: air_dates, 2: [later]}
        self.provider.status = "Ended" if ended else "Returning Series"
        return self.show()

    def listed(self):
        data = self.client.get(f"{API}/titles/tv/tmdb/8/seasons/1/").json()
        return [(one["released"], one["can_mark"]) for one in data["episodes"]]

    def marked(self, show):
        self.client.post(self.url(show, 1))
        return sorted(
            Episode.objects.values_list("item__episode_number", flat=True),
        )

    def test_one_can_be_marked_and_a_future_one_cannot(self):
        show = self.season_one([None, UNAIRED])

        self.assertEqual(self.client.post(self.url(show, 1, 1)).status_code, 200)
        self.assertEqual(self.client.post(self.url(show, 1, 2)).status_code, 409)

    def test_after_the_last_aired_they_are_only_announced(self):
        show = self.season_one([None, AIRED, None])

        self.assertEqual(self.listed(), [(True, True), (True, True), (False, True)])
        self.assertEqual(self.marked(show), [1, 2])

    def test_all_count_when_the_series_ended(self):
        show = self.season_one([None, None], ended=True)

        self.assertEqual(self.marked(show), [1, 2])

    def test_all_count_when_a_later_season_started(self):
        show = self.season_one([None, None], later=AIRED)

        self.assertEqual(self.marked(show), [1, 2])

    def test_none_count_while_nothing_says_they_are_out(self):
        show = self.season_one([None, None])

        self.assertEqual(self.marked(show), [])

    def test_what_comes_next_passes_over_those_seen_without_a_date(self):
        show = self.season_one([AIRED] * 4, later=AIRED)
        self.client.post(f"{API}/items/{show.item_id}/progress/")
        for number in (2, 3):
            self.client.post(
                self.url(show, 1, number),
                {"date": None},
                content_type="application/json",
            )

        info = self.client.get(f"{API}/titles/tv/tmdb/8/info/").json()
        response = self.client.post(f"{API}/items/{show.item_id}/progress/")

        self.assertEqual(info["up_next"]["episode"], 4)
        self.assertEqual(response.json()["episode"], 4)
