from datetime import date, datetime, timedelta
from unittest.mock import patch

from django.utils import timezone
from simple_history.utils import bulk_create_with_history

from app.models import (
    TV,
    Anime,
    Book,
    Episode,
    Game,
    Item,
    MediaTypes,
    Movie,
    Season,
    Sources,
    Status,
)
from shelfaware import actions, activity
from shelfaware.tests.base import LibraryTestCase

ALL_TYPES = [kind.value for kind in MediaTypes]
TODAY = timezone.localdate


def at(year, month, day, hour=12, minute=0):
    """Return a moment in the time zone of the instance."""
    return timezone.make_aware(datetime(year, month, day, hour, minute))


def lengths(media_type, *_):
    """Give only the anime an end to reach."""
    return {"max_progress": 12 if media_type == MediaTypes.ANIME.value else None}


@patch("app.models.providers.services.get_media_metadata", side_effect=lengths)
class ActivityTests(LibraryTestCase):
    """What counts on which day."""

    def done(self, first=None, last=None, user=None):
        found = activity.done(
            user or self.user,
            first or TODAY() - timedelta(days=1),
            last or TODAY(),
            ALL_TYPES,
        )
        return [(one.day, one.media_type, one.amount) for one in found]

    def anime(self, **fields):
        fields.setdefault("status", Status.IN_PROGRESS)
        return self.add(Anime, "anime", f"Anime {self.count}", **fields)

    def game(self, **fields):
        fields.setdefault("status", Status.IN_PROGRESS)
        return self.add(Game, "game", f"Jogo {self.count}", **fields)

    def change(self, entry, **fields):
        fresh = type(entry).objects.get(pk=entry.pk)
        for name, value in fields.items():
            setattr(fresh, name, value)
        fresh.save()

    def test_a_film_counts_on_its_finish_date_and_never_without_one(self, _):
        self.add(Movie, "movie", "Visto", end_date=at(2026, 3, 5))
        self.add(Movie, "movie", "Sem data")
        self.add(Movie, "movie", "De outra", user=self.other, end_date=at(2026, 3, 5))

        self.assertEqual(
            self.done(date(2026, 3, 1), date(2026, 3, 31)),
            [(date(2026, 3, 5), "movie", 1)],
        )

    def test_months_end_at_the_midnight_of_the_instance(self, _):
        with timezone.override("America/Sao_Paulo"):
            self.add(Movie, "movie", "Antes", end_date=at(2026, 2, 28, 23, 59))
            self.add(Movie, "movie", "Primeiro", end_date=at(2026, 3, 1, 0, 0))
            self.add(Movie, "movie", "Último", end_date=at(2026, 3, 31, 23, 59))
            self.add(Movie, "movie", "Depois", end_date=at(2026, 4, 1, 0, 0))

        def march():
            found = self.done(date(2026, 3, 1), date(2026, 3, 31))
            return sorted(day.day for day, _, _ in found)

        with timezone.override("America/Sao_Paulo"):
            self.assertEqual(march(), [1, 31])
        # Twelve hours ahead, the same moments fall on other days.
        with timezone.override("Asia/Tokyo"):
            self.assertEqual(march(), [1, 1])

    def test_episodes_count_when_watched_specials_and_undated_do_not(self, _):
        show = self.add(TV, "tv", "Série", status=Status.IN_PROGRESS)
        episodes = []
        for season_number, number, when in (
            (1, 1, at(2026, 3, 2)),
            (1, 2, at(2026, 3, 2)),
            (1, 3, None),
            (0, 1, at(2026, 3, 2)),
        ):
            season_item, _ = Item.objects.get_or_create(
                media_id=show.item.media_id,
                source=Sources.MANUAL.value,
                media_type=MediaTypes.SEASON.value,
                season_number=season_number,
                defaults={"title": "Série"},
            )
            Season.objects.bulk_create(
                [
                    Season(
                        item=season_item,
                        user=self.user,
                        related_tv=show,
                        status=Status.IN_PROGRESS.value,
                    ),
                ],
                ignore_conflicts=True,
            )
            item = Item.objects.create(
                media_id=show.item.media_id,
                source=Sources.MANUAL.value,
                media_type=MediaTypes.EPISODE.value,
                season_number=season_number,
                episode_number=number,
                title="Série",
            )
            episodes.append(
                Episode(
                    item=item,
                    related_season=Season.objects.get(item=season_item),
                    end_date=when,
                ),
            )
        Episode.objects.bulk_create(episodes)

        found = activity.done(
            self.user,
            date(2026, 3, 1),
            date(2026, 3, 31),
            ALL_TYPES,
        )

        self.assertEqual(
            [(one.day.day, one.item_id, one.part_id) for one in found],
            [
                (2, show.item_id, episodes[0].item_id),
                (2, show.item_id, episodes[1].item_id),
            ],
        )

    def test_progress_counts_on_the_day_it_went_up(self, _):
        anime = self.anime()
        game = self.game()
        book = self.add(Book, "book", "Livro", status=Status.IN_PROGRESS)
        self.change(anime, progress=2)
        self.change(game, progress=90)
        self.change(book, progress=30)

        self.assertEqual(
            sorted(self.done()),
            [
                # One for each episode.
                (TODAY(), "anime", 1),
                (TODAY(), "anime", 1),
                (TODAY(), "book", 30),
                (TODAY(), "game", 90),
            ],
        )
        self.assertEqual(self.done(user=self.other), [])

    def test_what_came_with_the_entry_counts_nowhere(self, _):
        # Typed when adding, and brought by an import.
        self.anime(progress=5)
        item = Item.objects.create(
            media_id="77",
            source=Sources.IGDB.value,
            media_type=MediaTypes.GAME.value,
            title="Importado",
        )
        bulk_create_with_history(
            [
                Game(
                    item=item,
                    user=self.user,
                    progress=3000,
                    status=Status.COMPLETED.value,
                    end_date=timezone.now(),
                ),
            ],
            Game,
        )

        self.assertEqual(self.done(), [])

    def test_undone_and_corrected_progress_stops_counting(self, _):
        game = self.game(progress=600)
        self.change(game, progress=700)
        self.change(game, progress=760)

        self.change(game, progress=730)
        self.assertEqual(
            [amount for _, _, amount in self.done()],
            [100, 30],
            "the latest increase is the one cut",
        )

        self.change(game, progress=500)
        self.assertEqual(self.done(), [])

    def test_says_the_number_the_progress_reached(self, _):
        anime = self.anime(progress=3)
        self.change(anime, progress=5)
        self.change(anime, progress=6)
        self.change(anime, progress=4)

        found = activity.done(self.user, TODAY(), TODAY(), ALL_TYPES)

        self.assertEqual([(one.amount, one.upto) for one in found], [(1, 4)])

    def test_the_quick_action_and_its_undo(self, _):
        anime = self.anime(progress=3)
        entry = actions.entry_for(self.user, anime.item_id)

        token = actions.record(self.user, entry)["undo"]
        self.assertEqual(self.done(), [(TODAY(), "anime", 1)])

        actions.undo(self.user, entry, token)
        self.assertEqual(self.done(), [])

    def test_hours_added_in_edit_count_on_the_day_typed(self, _):
        game = self.game(progress=600, start_date=at(2020, 1, 1))

        actions.edit_entry(self.user, "game", game.id, {"progress": 660})

        self.assertEqual(self.done(), [(TODAY(), "game", 60)])

    def test_finishing_an_anime_from_the_menu_says_no_day(self, _):
        anime = self.anime(progress=10)

        self.change(anime, status=Status.COMPLETED.value)

        self.assertEqual(self.done(), [])

    def test_an_anime_watched_again_counts_on_the_date_given(self, _):
        self.anime(status=Status.COMPLETED, progress=12)
        entry = Anime.objects.get(user=self.user)

        again = actions.watch_again(self.user, entry, at(2026, 3, 8))

        march = (date(2026, 3, 1), date(2026, 3, 31))
        self.assertEqual(self.done(*march), [(date(2026, 3, 8), "anime", 1)] * 12)
        self.assertEqual(self.done(), [], "not on the day it was typed")

        actions.edit_entry(self.user, "anime", again.id, {"end_date": at(2026, 3, 9)})
        self.assertEqual(self.done(*march), [(date(2026, 3, 9), "anime", 1)] * 12)

        actions.edit_entry(self.user, "anime", again.id, {"end_date": None})
        self.assertEqual(self.done(*march), [])

    def test_a_deleted_viewing_leaves(self, _):
        anime = self.anime()
        self.change(anime, progress=4)

        Anime.objects.get(pk=anime.pk).delete()

        self.assertEqual(self.done(), [])
