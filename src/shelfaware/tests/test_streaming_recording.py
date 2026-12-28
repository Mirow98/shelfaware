"""From received to recorded: the library, its statuses and the undo."""

from datetime import datetime, timedelta
from unittest.mock import patch

from django.utils import timezone

from app.models import TV, Anime, Episode, Item, Movie, Season, Status
from shelfaware import activity
from shelfaware.models import Favorite, StreamingTitle, StreamingViewing, SyncBatch
from shelfaware.streaming import decisions, picks, processing
from shelfaware.streaming.intake import receive
from shelfaware.tasks import process_streaming_import, resume_streaming_imports
from shelfaware.tests.streaming_base import StreamingTestCase

STATE = StreamingViewing.State
BATCH = SyncBatch.State


def ago(days):
    return (timezone.localdate() - timedelta(days=days)).isoformat()


def at(day):
    return timezone.make_aware(datetime.fromisoformat(f"{day}T12:00"))


def movie(title="Filme Raro", day=None, **more):
    return {"kind": "movie", "title": title, "watched_at": day or ago(10), **more}


def episode(season, number, day=None, series="Escuro", **more):
    return {
        "kind": "episode",
        "title": series,
        "watched_at": day or ago(10),
        "season": season,
        "episode": number,
        # What the catalogue of these tests has in each season.
        "season_size": {1: 3, 2: 2}.get(season),
        **more,
    }


def chosen(media_id):
    """A movie of the catalogue, as the answer in review brings it."""
    return {
        "media_type": "movie",
        "source": "tmdb",
        "media_id": str(media_id),
        "title": f"Filme {media_id}",
        "year": 2000,
        "image": None,
    }


class RecordingTestCase(StreamingTestCase):
    def setUp(self):
        super().setUp()
        patcher = patch("shelfaware.streaming.processing.reload_calendar")
        self.calendar = patcher.start()
        self.addCleanup(patcher.stop)
        self.catalogue.movie(1, "Filme Raro")
        self.catalogue.movie(2, "Outro Filme")
        self.catalogue.show(
            10,
            "Escuro",
            {1: ["Um", "Dois", "Três"], 2: ["Quatro", "Cinco"]},
        )

    def receive(self, *entries, origin="file", user=None):
        batch = receive(user or self.user, "netflix", origin, list(entries))
        processing.run(batch.pk)
        batch.refresh_from_db()
        return batch

    def confirm(self, batch):
        with self.captureOnCommitCallbacks(execute=True):
            decisions.confirm(batch)
        batch.refresh_from_db()
        return batch

    def imported(self, *entries, **options):
        batch = self.receive(*entries, **options)
        return self.confirm(batch) if batch.state == BATCH.PREVIEW else batch

    def states(self, batch):
        return list(batch.viewings.values_list("state", flat=True))

    def movies(self):
        return Movie.objects.filter(user=self.user).order_by("created_at", "id")

    def seen(self):
        rows = Episode.objects.filter(related_season__user=self.user).order_by(
            "item__season_number",
            "item__episode_number",
            "end_date",
        )
        return [
            (
                row.item.season_number,
                row.item.episode_number,
                timezone.localdate(row.end_date).isoformat(),
            )
            for row in rows
        ]

    def show(self):
        return TV.objects.get(user=self.user, item__media_id="10")

    def season(self, number):
        return Season.objects.get(user=self.user, item__season_number=number)

    def own_show(self, status, *, set_days_ago=400):
        """A series already in the library, its status chosen some time ago."""
        item, _ = Item.objects.get_or_create(
            media_id="10",
            source="tmdb",
            media_type="tv",
            defaults={"title": "Escuro", "image": "none"},
        )
        show = TV(item=item, user=self.user, status=status.value)
        show._history_date = timezone.now() - timedelta(days=set_days_ago)
        TV.objects.bulk_create([show])
        TV.history.model.objects.create(
            id=show.pk,
            status=status.value,
            history_date=show._history_date,
            history_type="+",
        )
        return show


class PreviewTests(RecordingTestCase):
    def test_nothing_changes_in_the_library_before_the_confirmation(self):
        batch = self.receive(movie(), episode(1, 1))

        self.assertEqual(batch.state, BATCH.PREVIEW)
        self.assertEqual(self.states(batch), [STATE.READY, STATE.READY])
        self.assertFalse(Movie.objects.exists())
        self.assertFalse(TV.objects.exists())

    def test_confirming_records_on_the_dates_of_the_source(self):
        batch = self.imported(movie(day="2025-03-10"), episode(1, 1, "2025-03-11"))

        self.assertEqual(batch.state, BATCH.DONE)
        self.assertEqual(self.states(batch), [STATE.RECORDED, STATE.RECORDED])
        film = self.movies().get()
        self.assertEqual(
            (film.status, timezone.localdate(film.end_date).isoformat()),
            (Status.COMPLETED.value, "2025-03-10"),
        )
        self.assertEqual(self.seen(), [(1, 1, "2025-03-11")])
        self.calendar.delay.assert_called_once()

    def test_the_same_thing_twice_changes_nothing(self):
        self.imported(movie(), episode(1, 1))

        again = self.imported(movie(), episode(1, 1))

        self.assertEqual((again.repeated, again.viewings.count()), (2, 0))
        self.assertEqual(self.movies().count(), 1)
        self.assertEqual(len(self.seen()), 1)

    def test_the_first_sync_of_the_extension_waits_for_the_user(self):
        batch = self.receive(movie(), origin="extension")

        self.assertEqual(batch.state, BATCH.PREVIEW)

    def test_every_later_sync_waits_for_the_user_too(self):
        self.imported(movie(), origin="extension")

        later = self.receive(episode(1, 1), movie("Desconhecido"), origin="extension")

        self.assertEqual(later.state, BATCH.PREVIEW)
        self.assertEqual(len(self.seen()), 0)
        waiting = later.viewings.get(title__name="Desconhecido")
        self.assertEqual(
            (waiting.state, waiting.title.state),
            (STATE.PENDING, StreamingTitle.State.REVIEW),
        )

    def test_a_later_sync_with_nothing_to_record_asks_nothing(self):
        self.imported(movie(), origin="extension")

        later = self.receive(movie(day=ago(9)), origin="extension")

        self.assertEqual(later.state, BATCH.DONE)
        self.assertEqual(self.movies().count(), 1)

    def test_a_later_file_is_shown_before_it_is_recorded(self):
        self.imported(movie())

        self.assertEqual(self.receive(episode(1, 1)).state, BATCH.PREVIEW)


class MovieTests(RecordingTestCase):
    def own_movie(self, status=Status.COMPLETED, *, ended=None, chosen_days_ago=400):
        item, _ = Item.objects.get_or_create(
            media_id="1",
            source="tmdb",
            media_type="movie",
            defaults={"title": "Filme Raro", "image": "none"},
        )
        film = Movie(
            item=item,
            user=self.user,
            status=status.value,
            end_date=ended and at(ended),
        )
        Movie.objects.bulk_create([film])
        Movie.history.model.objects.create(
            id=film.pk,
            status=status.value,
            progress=0,
            history_date=timezone.now() - timedelta(days=chosen_days_ago),
            history_type="+",
        )
        return film

    def test_an_undated_viewing_takes_the_date(self):
        self.own_movie(ended=None)

        batch = self.receive(movie())
        self.assertEqual(self.states(batch), [STATE.DATING])
        self.assertIsNone(self.movies().get().end_date)
        self.confirm(batch)

        self.assertEqual(self.states(batch), [STATE.RECORDED])
        ended = self.movies().get().end_date
        self.assertEqual(timezone.localdate(ended).isoformat(), ago(10))

    def test_of_two_viewings_the_older_takes_the_missing_date(self):
        self.own_movie(ended=None)

        self.imported(movie(day=ago(10)), movie(day=ago(30)))

        self.assertEqual(
            [timezone.localdate(one.end_date).isoformat() for one in self.movies()],
            [ago(30), ago(10)],
        )

    def test_a_later_date_in_the_library_is_another_viewing(self):
        self.own_movie(ended=ago(1))

        self.imported(movie())

        self.assertEqual(self.movies().count(), 2)

    def test_a_day_of_difference_is_the_same_viewing(self):
        for ended in (ago(9), ago(11)):
            Movie.objects.all().delete()
            StreamingViewing.objects.all().delete()
            self.own_movie(ended=ended)

            batch = self.imported(movie())

            self.assertEqual(self.states(batch), [STATE.PRESENT], ended)

    def test_seen_long_before_counts_once_more_without_asking(self):
        self.own_movie(ended=ago(300))

        batch = self.receive(movie())

        self.assertEqual(self.states(batch), [STATE.AGAIN])
        self.assertEqual(self.movies().count(), 1)
        self.confirm(batch)
        self.assertEqual(self.states(batch), [STATE.RECORDED])
        self.assertEqual(self.movies().count(), 2)

    def test_twice_in_one_import_is_two_viewings(self):
        batch = self.imported(movie(day=ago(30)), movie(day=ago(10)))

        self.assertEqual(self.states(batch), [STATE.RECORDED, STATE.RECORDED])
        self.assertEqual(self.movies().count(), 2)

    def test_one_waiting_to_be_watched_is_completed(self):
        self.own_movie(Status.PLANNING)

        self.imported(movie())

        film = self.movies().get()
        self.assertEqual(film.status, Status.COMPLETED.value)
        self.assertEqual(timezone.localdate(film.end_date).isoformat(), ago(10))

    def test_one_dropped_after_the_viewing_stays_dropped(self):
        self.own_movie(Status.DROPPED, chosen_days_ago=3)

        batch = self.imported(movie())

        self.assertEqual(self.states(batch), [STATE.PRESENT])
        self.assertEqual(self.movies().get().status, Status.DROPPED.value)

    def test_not_finished_is_kept_and_not_recorded(self):
        batch = self.imported(movie(progress=50))

        self.assertEqual(self.states(batch), [STATE.UNFINISHED])
        self.assertFalse(Movie.objects.exists())

    def test_the_time_watched_is_compared_with_the_runtime(self):
        batch = self.imported(
            movie(seconds_watched=30 * 60),
            movie("Outro Filme", seconds_watched=95 * 60),
        )

        self.assertEqual(
            sorted(self.states(batch)),
            [STATE.RECORDED, STATE.UNFINISHED],
        )

    def test_a_media_type_turned_off_is_not_recorded(self):
        self.user.movie_enabled = False
        self.user.save()

        batch = self.imported(movie())

        self.assertEqual(self.states(batch), [STATE.DISABLED])
        self.assertFalse(Movie.objects.exists())


class SeriesTests(RecordingTestCase):
    def test_every_season_seen_enters_as_completed(self):
        self.imported(
            *[episode(1, n) for n in (1, 2, 3)],
            *[episode(2, n) for n in (1, 2)],
        )

        self.assertEqual(self.show().status, Status.COMPLETED.value)
        self.assertEqual(self.season(2).status, Status.COMPLETED.value)

    def test_left_halfway_recently_enters_as_in_progress(self):
        self.imported(episode(1, 1), episode(1, 2))

        self.assertEqual(self.show().status, Status.IN_PROGRESS.value)
        self.assertEqual(self.season(1).status, Status.IN_PROGRESS.value)

    def test_left_halfway_long_ago_enters_as_paused(self):
        self.imported(*[episode(1, n, ago(400)) for n in (1, 2, 3)])
        self.assertEqual(self.season(1).status, Status.COMPLETED.value)
        self.assertEqual(self.show().status, Status.PAUSED.value)

    def test_a_new_episode_takes_a_paused_series_back(self):
        self.imported(episode(1, 1, ago(400)))
        self.assertEqual(self.show().status, Status.PAUSED.value)

        self.imported(episode(1, 2, ago(1)), origin="extension")

        self.assertEqual(self.show().status, Status.IN_PROGRESS.value)
        self.assertEqual(self.season(1).status, Status.IN_PROGRESS.value)

    def test_what_happened_before_the_status_was_chosen_leaves_it(self):
        self.own_show(Status.DROPPED, set_days_ago=100)

        self.imported(episode(1, 1, ago(400)))

        self.assertEqual(self.show().status, Status.DROPPED.value)
        self.assertEqual(self.season(1).status, Status.DROPPED.value)

    def test_a_later_viewing_takes_a_dropped_series_back(self):
        self.own_show(Status.DROPPED, set_days_ago=100)

        self.imported(episode(1, 1, ago(10)))

        self.assertEqual(self.show().status, Status.IN_PROGRESS.value)

    def test_a_completed_series_is_not_taken_back_by_an_old_hole(self):
        self.imported(*[episode(1, n) for n in (1, 2, 3)], episode(2, 2))
        self.assertEqual(self.show().status, Status.COMPLETED.value)

        self.imported(episode(2, 1, ago(1)), origin="extension")

        self.assertEqual(self.show().status, Status.COMPLETED.value)

    def test_a_new_season_takes_a_completed_series_back(self):
        self.own_show(Status.COMPLETED)

        self.imported(episode(2, 1))

        self.assertEqual(self.show().status, Status.IN_PROGRESS.value)

    def test_an_episode_seen_long_before_counts_and_moves_no_status(self):
        self.imported(episode(1, 1, ago(300)))

        later = self.imported(episode(1, 1, ago(1)), origin="extension")

        self.assertEqual(self.states(later), [STATE.RECORDED])
        self.assertEqual(len(self.seen()), 2)
        self.assertEqual(self.show().status, Status.PAUSED.value)

    def test_an_episode_not_found_does_not_hold_back_the_others(self):
        batch = self.imported(episode(1, 1), episode(1, 9))

        self.assertEqual(
            sorted(self.states(batch)),
            [STATE.RECORDED, STATE.REVIEW],
        )

    def test_the_user_says_which_episode_it_was(self):
        batch = self.imported(episode(1, 9))

        with self.captureOnCommitCallbacks(execute=True):
            decisions.answer_episodes(batch.viewings.all(), season=2, episode=1)

        self.assertEqual(self.seen(), [(2, 1, ago(10))])


class AnimeTests(RecordingTestCase):
    def setUp(self):
        super().setUp()
        self.catalogue.mapping = {
            "tmdb_show:10:s1": {"mal:500": {}},
            "tmdb_movie:1": {"mal:700": {}},
        }
        self.catalogue.anime = {"500": 3, "700": 1}

    def test_a_mapped_series_is_recorded_as_anime_on_each_day(self):
        self.imported(episode(1, 1, ago(12)), episode(1, 2, ago(11)))

        entry = Anime.objects.get(user=self.user)
        self.assertEqual(
            (entry.item.media_id, entry.progress, entry.status),
            ("500", 2, Status.IN_PROGRESS.value),
        )
        self.assertFalse(TV.objects.exists())
        days = activity.done(
            self.user,
            timezone.localdate() - timedelta(days=30),
            timezone.localdate(),
            ("anime",),
        )
        self.assertEqual(
            sorted((one.day.isoformat(), one.amount) for one in days),
            [(ago(12), 1), (ago(11), 1)],
        )

    def test_one_episode_seen_again_alone_claims_no_other(self):
        self.imported(*[episode(1, n, ago(400)) for n in (1, 2, 3)])

        batch = self.imported(episode(1, 3, ago(10)))

        self.assertEqual(self.states(batch), [STATE.RECORDED])
        entry = Anime.objects.get(user=self.user)
        self.assertEqual((entry.progress, entry.status), (3, Status.COMPLETED.value))
        self.assertEqual(entry.shelfaware_viewings.filter(number=3).count(), 2)

    def test_episodes_counted_without_a_date_take_it(self):
        item = Item.objects.create(
            media_id="500",
            source="mal",
            media_type="anime",
            title="Anime",
            image="none",
        )
        Anime.objects.bulk_create(
            [
                Anime(
                    item=item,
                    user=self.user,
                    status=Status.COMPLETED.value,
                    progress=3,
                ),
            ],
        )

        batch = self.imported(episode(1, 2, ago(12)), episode(1, 3, ago(11)))

        entry = Anime.objects.get()
        dates = {
            mark.number: mark.watched_at
            and timezone.localdate(mark.watched_at).isoformat()
            for mark in entry.shelfaware_viewings.all()
        }
        self.assertEqual(dates, {1: None, 2: ago(12), 3: ago(11)})
        self.assertEqual(timezone.localdate(entry.end_date).isoformat(), ago(11))

        self.assertEqual(decisions.undo(batch), 0)

        entry.refresh_from_db()
        self.assertIsNone(entry.end_date)
        self.assertFalse(entry.shelfaware_viewings.exists())
        self.assertEqual(entry.progress, 3)

    def test_seen_again_from_the_first_episode_is_another_time_through(self):
        self.imported(*[episode(1, n, ago(400)) for n in (1, 2, 3)])

        self.imported(episode(1, 1, ago(10)), episode(1, 2, ago(9)))

        self.assertEqual(
            sorted(Anime.objects.values_list("progress", flat=True)),
            [2, 3],
        )

    def test_the_last_episode_completes_it_on_that_day(self):
        self.imported(*[episode(1, n, ago(20 - n)) for n in (1, 2, 3)])

        entry = Anime.objects.get(user=self.user)
        self.assertEqual(entry.status, Status.COMPLETED.value)
        self.assertEqual(timezone.localdate(entry.end_date).isoformat(), ago(17))

    def test_a_mapped_movie(self):
        self.imported(movie())

        self.assertEqual(Anime.objects.get().item.media_id, "700")
        self.assertFalse(Movie.objects.exists())

    def test_what_the_library_has_as_a_series_stays_a_series(self):
        self.own_show(Status.IN_PROGRESS)

        self.imported(episode(1, 1))

        self.assertFalse(Anime.objects.exists())
        self.assertEqual(len(self.seen()), 1)

    def test_with_anime_off_it_is_a_series(self):
        self.user.anime_enabled = False
        self.user.save()

        self.imported(episode(1, 1))

        self.assertFalse(Anime.objects.exists())
        self.assertEqual(len(self.seen()), 1)


class FinishedAnimeTests(RecordingTestCase):
    """An episode the catalogue names another way, of an anime already watched."""

    def setUp(self):
        super().setUp()
        self.catalogue.show(
            20,
            "Desenho Longo",
            {1: ["Um", "Dois", "Três"], 2: ["Quatro", "Cinco"]},
        )
        self.catalogue.mapping = {
            "tmdb_show:20:s1": {"mal:800": {}},
            "tmdb_show:20:s2": {"mal:801": {}},
        }
        self.catalogue.anime = {"800": 3, "801": 2}

    def completed(self, *mal_ids):
        entries = []
        for mal_id in mal_ids:
            item = Item.objects.create(
                media_id=mal_id,
                source="mal",
                media_type="anime",
                title=f"Anime {mal_id}",
                image="none",
            )
            entries.append(
                Anime(
                    item=item,
                    user=self.user,
                    status=Status.COMPLETED.value,
                    progress=self.catalogue.anime[mal_id],
                ),
            )
        Anime.objects.bulk_create(entries)

    def named(self, name, season="Temporada 2", series="Desenho Longo"):
        return {
            "kind": "episode",
            "title": series,
            "watched_at": ago(10),
            "season_name": season,
            "episode_name": name,
        }

    def test_the_season_completed_is_all_it_takes(self):
        self.completed("801")

        batch = self.imported(self.named("Outra Tradução"))

        self.assertEqual(self.states(batch), [STATE.PRESENT])
        self.assertFalse(TV.objects.exists())

    def test_one_already_there_is_listed_with_nothing_suggested(self):
        self.completed("801")
        self.imported(self.named("Outra Tradução"))
        viewing = StreamingViewing.objects.get()
        # Still to be checked: that is when a recognised one may be changed.
        viewing.batch.state = BATCH.PREVIEW

        [shown] = picks.title_viewings(viewing.batch, viewing.title, "")

        self.assertEqual(shown["state"], STATE.PRESENT)
        self.assertEqual((shown["current"], shown["suggestion"]), (None, None))

    def test_a_season_not_completed_is_still_asked_about(self):
        self.completed("800")

        batch = self.imported(self.named("Outra Tradução"))

        self.assertEqual(self.states(batch), [STATE.REVIEW])

    def test_a_label_the_catalogue_does_not_have_asks_for_every_season(self):
        self.completed("800")
        partly = self.imported(self.named("Outra Tradução", season="Temporada 9"))
        self.assertEqual(self.states(partly), [STATE.REVIEW])

        self.completed("801")
        whole = self.imported(self.named("Mais Outra", season="Temporada 9"))

        self.assertEqual(self.states(whole), [STATE.PRESENT])

    def test_with_anime_off_it_is_asked_about(self):
        self.completed("800", "801")
        self.user.anime_enabled = False
        self.user.save()

        batch = self.imported(self.named("Outra Tradução"))

        self.assertEqual(self.states(batch), [STATE.REVIEW])

    def test_names_without_a_season_are_read_as_its_episodes(self):
        self.completed("800", "801")
        names = ["Um", "Dois", "Outra Tradução"]

        batch = self.imported(
            *[
                {
                    "kind": "unknown",
                    "title": f"Desenho Longo: {name}",
                    "watched_at": ago(10),
                }
                for name in names
            ],
        )

        # The two found take the date; the third is covered by the completion.
        self.assertEqual(
            self.states(batch),
            [STATE.RECORDED, STATE.RECORDED, STATE.PRESENT],
        )

    def test_a_lone_name_under_it_may_be_a_movie_and_is_asked_about(self):
        self.completed("800", "801")

        batch = self.imported(
            {
                "kind": "unknown",
                "title": "Desenho Longo: O Filme",
                "watched_at": ago(10),
            },
        )

        title = batch.viewings.get().title
        self.assertEqual(title.state, StreamingTitle.State.REVIEW)


class CalendarTests(RecordingTestCase):
    def asked(self):
        return [
            sorted(item.media_id for item in call.kwargs["items_to_process"])
            for call in self.calendar.delay.call_args_list
        ]

    def test_only_what_is_new_to_the_library_is_asked_about(self):
        self.own_show(Status.IN_PROGRESS)

        self.imported(movie(), episode(1, 1))

        self.assertEqual(self.asked(), [["1"]])

    def test_an_answer_after_the_import_does_not_ask_again(self):
        batch = self.imported(movie(), episode(1, 9))
        with self.captureOnCommitCallbacks(execute=True):
            decisions.answer_episodes(
                batch.viewings.filter(state=STATE.REVIEW),
                season=2,
                episode=1,
            )

        self.assertEqual(self.asked(), [["1"], ["10"]])


class JobTests(RecordingTestCase):
    def test_a_provider_down_stops_it_and_the_next_run_goes_on(self):
        batch = receive(self.user, "netflix", "file", [movie(), episode(1, 1)])
        self.catalogue.down = True

        processing.run(batch.pk)

        batch.refresh_from_db()
        self.assertEqual(
            (batch.state, batch.error),
            (BATCH.RECOGNISING, "provider_unavailable"),
        )

        self.catalogue.down = False
        SyncBatch.objects.filter(pk=batch.pk).update(
            updated_at=timezone.now() - timedelta(hours=1),
        )
        resume_streaming_imports()
        batch.refresh_from_db()

        self.assertEqual((batch.state, batch.error), (BATCH.PREVIEW, ""))
        self.assertEqual(self.states(batch), [STATE.READY, STATE.READY])

    def test_stopping_halfway_through_recording_records_nothing_twice(self):
        batch = self.receive(movie(), episode(1, 1))
        calls = []
        record = processing._record_title

        def fail_on_the_second(*args):
            calls.append(1)
            if len(calls) == 2:
                self.catalogue.down = True
            record(*args)

        with patch.object(processing, "_record_title", fail_on_the_second):
            self.confirm(batch)
        self.catalogue.down = False

        process_streaming_import(batch.pk)

        batch.refresh_from_db()
        self.assertEqual(batch.state, BATCH.DONE)
        self.assertEqual(self.movies().count(), 1)
        self.assertEqual(len(self.seen()), 1)

    def test_a_short_run_leaves_the_rest_for_the_next(self):
        batch = receive(self.user, "netflix", "file", [movie(), episode(1, 1)])

        self.assertTrue(processing.run(batch.pk, seconds=0))
        process_streaming_import(batch.pk)

        batch.refresh_from_db()
        self.assertEqual(batch.state, BATCH.PREVIEW)

    def test_a_title_the_provider_no_longer_has_goes_to_review(self):
        self.catalogue.show(11, "Sumida", {1: ["Um"]})
        self.catalogue.gone.add("11")

        batch = self.receive(episode(1, 1, series="Sumida"), movie())

        self.assertEqual(batch.state, BATCH.PREVIEW)
        lost = batch.viewings.get(title__name="Sumida")
        self.assertEqual(lost.title.state, StreamingTitle.State.REVIEW)
        self.assertEqual(
            batch.viewings.get(title__name="Filme Raro").state, STATE.READY
        )


class TwoImportsTests(RecordingTestCase):
    """What the files of one history must not do when more than one is sent."""

    def test_the_same_viewing_a_day_apart_counts_once(self):
        self.imported(movie(day=ago(10)), episode(1, 1, ago(10)))

        later = self.imported(movie(day=ago(9)), episode(1, 1, ago(11)))

        self.assertEqual(self.states(later), [STATE.PRESENT, STATE.PRESENT])
        self.assertEqual(self.movies().count(), 1)
        self.assertEqual(len(self.seen()), 1)

    def test_two_previews_confirmed_one_after_the_other_count_once(self):
        self.imported(movie(day=ago(300)))
        first = self.receive(movie(day=ago(10)))
        second = self.receive(movie(day=ago(9)))
        self.assertEqual(self.states(second), [STATE.AGAIN])

        self.confirm(first)
        self.confirm(second)

        self.assertEqual(self.states(second), [STATE.PRESENT])
        self.assertEqual(self.movies().count(), 2)

    def test_an_earlier_viewing_that_arrives_later_is_counted_too(self):
        self.imported(movie(day=ago(10)), episode(1, 1, ago(10)))

        later = self.imported(movie(day=ago(300)), episode(1, 1, ago(300)))

        self.assertEqual(self.states(later), [STATE.RECORDED, STATE.RECORDED])
        self.assertEqual(self.movies().count(), 2)
        self.assertEqual(len(self.seen()), 2)

        again = self.imported(movie(day=ago(299)), episode(1, 1, ago(10)))
        self.assertEqual(again.viewings.exclude(state=STATE.PRESENT).count(), 0)
        self.assertEqual(self.movies().count(), 2)


class NetflixNumbersTests(RecordingTestCase):
    """What the extension adds: ids of the service and numbers of its own."""

    def test_what_the_file_recorded_is_not_recorded_again(self):
        self.confirm(self.receive(movie(), episode(1, 1, episode_name="Um")))

        batch = self.receive(
            movie(external_id="70001"),
            episode(1, 1, external_id="80001", external_series_id="800"),
            origin="extension",
        )

        # The movie is known on arrival; the episode, once it is recognised.
        self.assertEqual(batch.repeated, 1)
        self.assertEqual(batch.viewings.get().state, "present")
        self.assertEqual(Movie.objects.count(), 1)
        self.assertEqual(Episode.objects.count(), 1)

    def test_a_season_of_another_size_waits_for_an_answer(self):
        batch = self.receive(episode(2, 1, season_size=8), origin="extension")

        self.assertEqual(batch.viewings.get().state, "review")

    def test_the_answer_of_the_user_is_taken_as_it_is(self):
        batch = self.receive(
            episode(2, 1, season_size=8, episode_name="Um"),
            origin="extension",
        )
        # The name settles it: (1, 1). One with no name is left in doubt.
        self.assertEqual(batch.viewings.get().state, "ready")
        doubt = self.receive(
            episode(1, 9, season_size=8, day=ago(3)),
            origin="extension",
        )

        decisions.answer_episodes(doubt.viewings.all(), season=2, episode=2)
        processing.run(doubt.pk)

        viewing = doubt.viewings.get()
        self.assertEqual((viewing.season_number, viewing.episode_number), (2, 2))


class LeftOutTests(RecordingTestCase):
    def leave(self, batch, day, *, out=True, title="Escuro"):
        row = StreamingTitle.objects.get(user=self.user, name=title)
        decisions.leave_day(batch, row, at(day).date(), out=out)

    def test_a_date_left_out_is_not_recorded(self):
        batch = self.receive(episode(1, 1, ago(10)), episode(1, 2, ago(5)))

        self.leave(batch, ago(10))
        self.confirm(batch)

        self.assertEqual(self.states(batch), [STATE.LEFT, STATE.RECORDED])
        self.assertEqual(self.seen(), [(1, 2, ago(5))])

    def test_it_can_be_put_back(self):
        batch = self.receive(episode(1, 1, ago(10)))
        self.leave(batch, ago(10))

        self.leave(batch, ago(10), out=False)

        self.assertEqual(self.states(batch), [STATE.READY])

    def test_the_missing_date_goes_to_the_viewing_that_stays(self):
        self.imported(movie(day=ago(400)))
        Movie.objects.update(end_date=None)
        StreamingViewing.objects.all().delete()
        batch = self.receive(movie(day=ago(30)), movie(day=ago(10)))

        self.leave(batch, ago(30), title="Filme Raro")
        self.confirm(batch)

        ended = self.movies().get().end_date
        self.assertEqual(timezone.localdate(ended).isoformat(), ago(10))

    def test_only_a_preview_can_be_changed(self):
        batch = self.imported(episode(1, 1, ago(10)))

        with self.assertRaises(decisions.NotAvailableError):
            self.leave(batch, ago(10))


class UndoTests(RecordingTestCase):
    def test_undo_returns_the_library_to_what_it_was(self):
        batch = self.imported(movie(), episode(1, 1), episode(1, 2))

        kept = decisions.undo(batch)

        self.assertEqual(kept, 0)
        self.assertFalse(Movie.objects.exists())
        self.assertFalse(Episode.objects.exists())
        self.assertFalse(Season.objects.exists())
        self.assertFalse(TV.objects.exists())
        batch.refresh_from_db()
        self.assertEqual(batch.state, BATCH.UNDONE)

    def test_undo_restores_what_the_library_already_had(self):
        self.own_show(Status.PLANNING)
        batch = self.imported(episode(1, 1))
        self.assertEqual(self.show().status, Status.IN_PROGRESS.value)

        decisions.undo(batch)

        self.assertEqual(self.show().status, Status.PLANNING.value)
        self.assertFalse(Episode.objects.exists())

    def test_undo_of_a_date_keeps_the_viewing(self):
        self.imported(movie(), episode(1, 1))
        Movie.objects.update(end_date=None)
        Episode.objects.update(end_date=None)
        StreamingViewing.objects.all().delete()
        batch = self.imported(movie(), episode(1, 1))
        self.assertEqual(self.states(batch), [STATE.RECORDED, STATE.RECORDED])

        self.assertEqual(decisions.undo(batch), 0)

        self.assertIsNone(self.movies().get().end_date)
        self.assertIsNone(Episode.objects.get().end_date)

    def test_a_wrong_title_gives_back_the_missing_date(self):
        self.imported(movie())
        Movie.objects.update(end_date=None)
        StreamingViewing.objects.all().delete()
        batch = self.imported(movie())

        with self.captureOnCommitCallbacks(execute=True):
            decisions.choose(batch.viewings.get().title, chosen(2))

        first, second = self.movies()
        self.assertEqual((first.item.media_id, first.end_date), ("1", None))
        self.assertEqual(second.item.media_id, "2")

    def test_undo_keeps_what_was_edited_afterwards(self):
        batch = self.imported(movie(), movie("Outro Filme"), episode(1, 1))
        Movie.objects.filter(item__media_id="1").update(score=8)
        Episode.objects.update(end_date=at(ago(2)))

        kept = decisions.undo(batch)

        self.assertEqual(self.movies().get().item.media_id, "1")
        self.assertEqual(len(self.seen()), 1)
        # The movie, the episode, and the season and series that hold it.
        self.assertEqual(kept, 4)

    def test_undo_keeps_a_title_marked_as_favourite(self):
        batch = self.imported(movie())
        Favorite.objects.create(user=self.user, item=self.movies().get().item)

        self.assertEqual(decisions.undo(batch), 1)
        self.assertEqual(self.movies().count(), 1)

    def test_undo_takes_back_a_rewatch_of_a_favourite(self):
        self.imported(movie(day=ago(300)))
        Favorite.objects.create(user=self.user, item=self.movies().get().item)
        batch = self.imported(movie(day=ago(1)))
        self.assertEqual(self.movies().count(), 2)

        self.assertEqual(decisions.undo(batch), 0)
        self.assertEqual(self.movies().count(), 1)

    def test_undo_between_two_titles_stops_the_job(self):
        batch = self.receive(movie(), episode(1, 1))
        step = processing._step

        def undo_after_the_first(*args):
            step(*args)
            decisions.undo(SyncBatch.objects.get(pk=batch.pk))

        with patch.object(processing, "_step", undo_after_the_first):
            self.confirm(batch)

        self.assertEqual(batch.state, BATCH.UNDONE)
        self.assertFalse(Movie.objects.exists())
        self.assertFalse(Episode.objects.exists())

    def test_after_the_undo_the_same_file_can_be_imported(self):
        decisions.undo(self.imported(movie()))

        self.imported(movie())

        self.assertEqual(self.movies().count(), 1)

    def test_a_wrong_title_is_taken_out_and_the_right_one_recorded(self):
        batch = self.imported(movie())
        title = batch.viewings.get().title

        with self.captureOnCommitCallbacks(execute=True):
            decisions.choose(title, chosen(2))

        self.assertEqual(self.movies().get().item.media_id, "2")
        self.assertEqual(self.states(batch), [STATE.RECORDED])


class AnswerTests(RecordingTestCase):
    def setUp(self):
        super().setUp()
        self.catalogue.movie(3, "Retorno", year=1990)
        self.catalogue.movie(4, "Retorno", year=2020)

    def test_one_answer_resolves_every_viewing_and_is_remembered(self):
        batch = self.imported(movie("Retorno", ago(40)), movie("Retorno", ago(10)))
        title = batch.viewings.first().title
        self.assertEqual(title.state, StreamingTitle.State.REVIEW)

        with self.captureOnCommitCallbacks(execute=True):
            decisions.choose(title, chosen(4))

        self.assertEqual(self.states(batch), [STATE.RECORDED, STATE.RECORDED])
        later = self.receive(movie("Retorno", ago(39)), origin="extension")
        self.assertEqual(self.states(later), [STATE.PRESENT])

    def test_ignored_now_and_later_until_brought_back(self):
        batch = self.imported(movie("Retorno"))
        title = batch.viewings.get().title

        decisions.ignore(title)
        later = self.imported(movie("Retorno", ago(1)), origin="extension")
        self.assertEqual(self.states(later), [STATE.IGNORED])

        with self.captureOnCommitCallbacks(execute=True):
            decisions.bring_back(title)
        title.refresh_from_db()
        self.assertEqual(title.state, StreamingTitle.State.REVIEW)

    def test_answers_and_imports_are_per_user(self):
        mine = self.imported(movie())

        theirs = self.receive(movie(), user=self.other)

        self.assertEqual(theirs.state, BATCH.PREVIEW)
        self.assertEqual(self.states(theirs), [STATE.READY])
        decisions.undo(mine)
        self.assertEqual(theirs.viewings.count(), 1)
