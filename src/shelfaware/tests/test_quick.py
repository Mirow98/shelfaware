from datetime import timedelta
from unittest.mock import patch

from django.test import Client
from django.utils import timezone

from app.models import (
    TV,
    Anime,
    BoardGame,
    Book,
    Comic,
    Episode,
    Game,
    Manga,
    Movie,
    Season,
    Status,
)
from shelfaware.tests.base import LIBRARY_URL, LibraryTestCase
from users.models import QuickWatchDateChoices

METADATA = "app.models.providers.services.get_media_metadata"


def url(entry, *, undo=False):
    return f"/api/shelfaware/v1/items/{entry.item_id}/progress/" + (
        "undo/" if undo else ""
    )


def series(*seasons):
    """Fake provider of a series; each argument lists the air dates of a season."""
    data = {
        f"season/{number}": {
            "image": "x",
            "episodes": [
                {"episode_number": index, "air_date": day, "still_path": None}
                for index, day in enumerate(days, start=1)
            ],
        }
        for number, days in enumerate(seasons, start=1)
    }

    def metadata(media_type, _media_id, _source, season_numbers=None, *_args):
        if media_type == "season":
            return data[f"season/{season_numbers[0]}"]
        if media_type == "tv_with_seasons":
            return data
        return {
            "max_progress": sum(len(days) for days in seasons),
            "title": "Série",
            "image": "x",
            "details": {"seasons": len(seasons)},
            "related": {
                "seasons": [
                    {"season_number": number, "first_air_date": days[0], "image": "x"}
                    for number, days in enumerate(seasons, start=1)
                ],
            },
        }

    return metadata


AIRED = "2020-01-01"
LATER = "2999-01-01"


def provider(media_type, *_args, **_kwargs):
    """Ten episodes or chapters; games have no end, as on IGDB."""
    return {"max_progress": None if media_type == "game" else 10, "details": {}}


class QuickTestCase(LibraryTestCase):
    def press(self, entry, **data):
        return self.client.post(url(entry), data, content_type="application/json")

    def undo(self, entry, token):
        return self.client.post(
            url(entry, undo=True),
            {"token": token},
            content_type="application/json",
        )

    def snapshot(self, entry):
        return (
            type(entry)
            .objects.values(
                "status", "progress", "progressed_at", "start_date", "end_date"
            )
            .get(pk=entry.pk)
        )


@patch(METADATA, side_effect=provider)
class OfferedTests(QuickTestCase):
    def test_each_media_type(self, _):
        for model, media_type in (
            (Movie, "movie"),
            (Anime, "anime"),
            (Manga, "manga"),
            (Comic, "comic"),
            (BoardGame, "boardgame"),
            (Game, "game"),
            (Book, "book"),
        ):
            self.add(model, media_type, media_type, status=Status.PLANNING)

        results = self.client.get(LIBRARY_URL).json()["results"]

        self.assertEqual(
            {title["media_type"]: title["quick_action"] for title in results},
            {
                "movie": "watch",
                "anime": "episode",
                "manga": "chapter",
                "comic": "issue",
                "boardgame": "play",
                "game": "hours",
                "book": "pages",
            },
        )

    def test_completed_offers_none_except_games(self, _):
        movie = self.add(Movie, "movie", "Filme")
        game = self.add(Game, "game", "Jogo", progress=60)

        results = self.client.get(LIBRARY_URL).json()["results"]

        offered = {title["title"]: title["quick_action"] for title in results}
        self.assertEqual(offered, {"Filme": None, "Jogo": "hours"})
        self.assertEqual(self.press(movie).status_code, 409)
        response = self.press(game, amount=30).json()
        self.assertEqual(response["title"]["progress"], 90)
        self.assertEqual(response["title"]["status"], "Completed")


@patch(METADATA, side_effect=provider)
class ProgressTests(QuickTestCase):
    def test_counts_one_more_and_starts_the_title(self, _):
        for model, media_type in (
            (Anime, "anime"),
            (Manga, "manga"),
            (Comic, "comic"),
            (BoardGame, "boardgame"),
        ):
            entry = self.add(model, media_type, media_type, status=Status.PLANNING)

            response = self.press(entry).json()

            self.assertEqual(response["episode"], 1, media_type)
            self.assertEqual(response["title"]["status"], "In progress", media_type)
            entry.refresh_from_db()
            self.assertIsNotNone(entry.start_date)

    def test_hours_and_pages_need_an_amount(self, _):
        game = self.add(Game, "game", "Jogo", status=Status.PAUSED, progress=60)
        book = self.add(Book, "book", "Livro", status=Status.IN_PROGRESS)

        self.assertEqual(self.press(game).status_code, 409)
        self.assertEqual(self.press(book, amount=0).status_code, 400)
        self.assertEqual(self.press(game, amount=135).json()["title"]["progress"], 195)
        self.assertEqual(self.press(book, amount=8).json()["title"]["progress"], 8)

    def test_reaching_the_end_completes(self, _):
        anime = self.add(Anime, "anime", "Anime", status=Status.IN_PROGRESS, progress=9)

        title = self.press(anime).json()["title"]

        self.assertEqual(title["status"], "Completed")
        self.assertEqual(title["progress"], 10)
        self.assertIsNotNone(title["finished_at"])
        self.assertIsNone(title["quick_action"])

    def test_undo_restores_everything(self, _):
        anime = self.add(Anime, "anime", "Anime", status=Status.PAUSED, progress=9)
        before = self.snapshot(anime)

        token = self.press(anime).json()["undo"]
        self.assertEqual(self.snapshot(anime)["status"], "Completed")
        response = self.undo(anime, token)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["progress"], 9)
        self.assertEqual(self.snapshot(anime), before)
        self.assertEqual(anime.history.first().history_user, self.user)

    def test_undo_is_refused_after_another_change(self, _):
        manga = self.add(Manga, "manga", "Manga", status=Status.IN_PROGRESS)
        token = self.press(manga).json()["undo"]
        self.press(manga)

        response = self.undo(manga, token)

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["detail"], "changed")
        self.assertEqual(self.snapshot(manga)["progress"], 2)

    def test_a_forged_or_borrowed_token_is_refused(self, _):
        first = self.add(Manga, "manga", "Um", status=Status.IN_PROGRESS)
        second = self.add(Manga, "manga", "Dois", status=Status.IN_PROGRESS)
        token = self.press(first).json()["undo"]

        self.assertEqual(self.undo(first, token + "x").status_code, 409)
        self.assertEqual(self.undo(second, token).status_code, 409)

    def test_someone_elses_title_is_not_found(self, _):
        manga = self.add(Manga, "manga", "Manga", status=Status.IN_PROGRESS)
        stranger = Client()
        stranger.force_login(self.other)

        self.assertEqual(stranger.post(url(manga)).status_code, 404)
        self.assertEqual(self.snapshot(manga)["progress"], 0)


@patch(METADATA, return_value={"max_progress": 1, "details": {}})
class MovieTests(QuickTestCase):
    def test_finish_date_follows_the_preference(self, metadata):
        metadata.return_value = {
            "max_progress": 1,
            "details": {"release_date": "2001-05-04"},
        }
        today = timezone.localdate()
        for preference, expected in (
            (QuickWatchDateChoices.CURRENT_DATE, today),
            (QuickWatchDateChoices.RELEASE_DATE, today.replace(2001, 5, 4)),
            (QuickWatchDateChoices.NO_DATE, None),
        ):
            self.user.quick_watch_date = preference
            self.user.save(update_fields=["quick_watch_date"])
            movie = self.add(Movie, "movie", preference, status=Status.PLANNING)

            response = self.press(movie)

            self.assertEqual(response.json()["title"]["status"], "Completed")
            movie.refresh_from_db()
            finished = movie.end_date and timezone.localtime(movie.end_date).date()
            self.assertEqual(finished, expected, preference)

    def test_undo(self, _):
        movie = self.add(Movie, "movie", "Filme", status=Status.DROPPED)
        before = self.snapshot(movie)

        self.undo(movie, self.press(movie).json()["undo"])

        self.assertEqual(self.snapshot(movie), before)


class SeriesTests(QuickTestCase):
    def show(self, *seasons, status=Status.PLANNING):
        patcher = patch(METADATA, side_effect=series(*seasons))
        patcher.start()
        self.addCleanup(patcher.stop)
        return self.add(TV, "tv", "Série", status=status)

    def seasons(self):
        return list(
            Season.objects.order_by("item__season_number").values_list(
                "item__season_number", "status"
            )
        )

    def test_first_press_starts_the_first_season(self):
        show = self.show([AIRED, AIRED])

        response = self.press(show).json()

        self.assertEqual((response["season"], response["episode"]), (1, 1))
        self.assertEqual(response["title"]["status"], "In progress")
        self.assertEqual(response["title"]["progress"], 1)

    def test_season_finale_starts_the_next_and_can_be_undone(self):
        show = self.show([AIRED, AIRED], [AIRED])
        self.press(show)

        finale = self.press(show).json()

        self.assertEqual(
            self.seasons(),
            [(1, Status.COMPLETED.value), (2, Status.IN_PROGRESS.value)],
        )
        self.undo(show, finale["undo"])
        self.assertEqual(self.seasons(), [(1, Status.IN_PROGRESS.value)])
        self.assertEqual(Episode.objects.count(), 1)

    def test_last_episode_completes_and_can_be_undone(self):
        show = self.show([AIRED, AIRED])
        self.press(show)

        last = self.press(show).json()

        self.assertEqual(last["title"]["status"], "Completed")
        self.assertIsNone(last["title"]["quick_action"])
        back = self.undo(show, last["undo"]).json()
        self.assertEqual(back["status"], "In progress")
        self.assertEqual(back["progress"], 1)
        self.assertEqual(self.seasons(), [(1, Status.IN_PROGRESS.value)])

    def test_undoing_the_first_press_leaves_no_trace(self):
        show = self.show([AIRED, AIRED])

        first = self.press(show).json()
        back = self.undo(show, first["undo"]).json()

        self.assertEqual(back["status"], "Planning")
        self.assertEqual(self.seasons(), [])
        self.assertEqual(Episode.objects.count(), 0)

    def test_an_episode_not_aired_is_not_watched(self):
        show = self.show([AIRED, LATER])
        self.press(show)

        response = self.press(show)

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["detail"], "nothing_to_watch")
        self.assertEqual(Episode.objects.count(), 1)

    def test_nothing_aired_changes_nothing(self):
        show = self.show([LATER])

        response = self.press(show)

        self.assertEqual(response.status_code, 409)
        show.refresh_from_db()
        self.assertEqual(show.status, Status.PLANNING.value)
        self.assertEqual(Season.objects.count(), 0)

    def test_an_old_undo_keeps_later_episodes(self):
        show = self.show([AIRED, AIRED, AIRED])
        first = self.press(show).json()
        self.press(show)

        self.assertEqual(self.undo(show, first["undo"]).status_code, 409)
        self.assertEqual(Episode.objects.count(), 2)

    def test_undo_expires(self):
        show = self.show([AIRED, AIRED])
        token = self.press(show).json()["undo"]
        later = timezone.now() + timedelta(minutes=16)

        with patch("django.core.signing.time.time", return_value=later.timestamp()):
            response = self.undo(show, token)

        self.assertEqual(response.json()["detail"], "expired")
