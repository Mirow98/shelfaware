"""Letterboxd, both ways. Every film and file here is invented."""

import csv
import io
import zipfile
from datetime import date, datetime
from datetime import time as clock
from decimal import Decimal
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, SimpleTestCase
from django.utils import timezone

from app.models import TV, Anime, Episode, Item, MediaTypes, Movie, Sources, Status
from shelfaware.letterboxd import reading, store, writing
from shelfaware.models import (
    Favorite,
    StreamingTitle,
    StreamingViewing,
    SyncBatch,
    Tag,
    TaggedItem,
)
from shelfaware.streaming import decisions, processing, summary
from shelfaware.tests.streaming_base import StreamingTestCase

STATE = StreamingViewing.State
LIST = ("Date", "Name", "Year", "Letterboxd URI")
DIARY = (*LIST, "Rating", "Rewatch", "Tags", "Watched Date")
RATINGS = (*LIST, "Rating")
REVIEWS = (*LIST, "Rating", "Rewatch", "Review", "Tags", "Watched Date")
BASE = "/api/shelfaware/v1/"
MARKED = "2020-12-20"


def table(columns, rows):
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(columns)
    writer.writerows([[row.get(column, "") for column in columns] for row in rows])
    return out.getvalue()


def film(name, year, **more):
    return {"Date": MARKED, "Name": name, "Year": year} | more


def export(*, watched=(), diary=(), ratings=(), watchlist=(), likes=(), reviews=()):
    """Return the zip Letterboxd would send, with what is not to be read too."""
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("watched.csv", table(LIST, watched))
        archive.writestr("diary.csv", table(DIARY, diary))
        archive.writestr("ratings.csv", table(RATINGS, ratings))
        archive.writestr("watchlist.csv", table(LIST, watchlist))
        archive.writestr("likes/films.csv", table(LIST, likes))
        archive.writestr("reviews.csv", table(REVIEWS, reviews))
        archive.writestr("profile.csv", "Email Address\nsecret@example.com\n")
        archive.writestr("deleted/diary.csv", table(DIARY, [film("Apagado", 2000)]))
    return out.getvalue()


def day(moment):
    return moment and timezone.localdate(moment).isoformat()


def at(text):
    return timezone.make_aware(datetime.combine(date.fromisoformat(text), clock(12)))


class ReadingTests(SimpleTestCase):
    def test_the_files_are_joined_by_name_and_year(self):
        found = reading.read(
            export(
                watched=[film("Um", 2001)],
                diary=[film("Um", 2001, **{"Watched Date": "2023-05-01"})],
                ratings=[film("Um", 2001, Rating="3.5")],
                likes=[film("Um", 2001)],
                reviews=[film("Um", 2001, Review="Bom.")],
                watchlist=[film("Um", 2001), film("Dois", 2002)],
            ),
        )

        one, two = sorted(found, key=lambda each: each.year)
        self.assertEqual(
            (one.viewings, one.rating, one.liked, one.note, one.watchlist),
            ({date(2023, 5, 1)}, Decimal("3.5"), True, "Bom.", False),
        )
        self.assertEqual((two.watched, two.watchlist), (False, True))
        self.assertEqual(len(found), 2)

    def test_the_day_of_marking_is_kept_only_when_the_diary_does_not_confirm_it(self):
        found = reading.read(
            export(
                watched=[film("Um", 2001), film("Dois", 2002)],
                diary=[film("Um", 2001, **{"Watched Date": MARKED})],
            ),
        )

        marks = {one.name: one.unconfirmed for one in found}
        self.assertEqual(marks, {"Um": None, "Dois": date(2020, 12, 20)})

    def assert_refused(self, content, reason):
        with self.assertRaises(reading.BadFileError) as raised:
            reading.read(content)
        self.assertEqual(raised.exception.reason, reason)

    def test_wrong_files_are_refused(self):
        other = io.BytesIO()
        with zipfile.ZipFile(other, "w") as archive:
            archive.writestr("notas.txt", "x")

        self.assert_refused(b"Name,Year\n", "format")
        self.assert_refused(other.getvalue(), "format")
        self.assert_refused(export(), "empty")
        with patch.object(reading, "MAX_UNPACKED", 50):
            self.assert_refused(export(watched=[film("Um", 2001)]), "too_large")
        with patch.object(reading, "MAX_ROWS", 1):
            two = [film("Um", 2001), film("Dois", 2002)]
            self.assert_refused(export(watched=two), "too_many_rows")


class LetterboxdCase(StreamingTestCase):
    def setUp(self):
        super().setUp()
        self.catalogue.movie(1, "Um", year=2001)
        self.catalogue.movie(2, "Dois", year=2002)

    def bring(self, *, confirm=True, **files):
        with self.captureOnCommitCallbacks():
            batch = store.receive(self.user, reading.read(export(**files)))
        processing.run(batch.pk)
        if confirm:
            self.record(batch)
        batch.refresh_from_db()
        return batch

    def record(self, batch):
        with self.captureOnCommitCallbacks():
            decisions.confirm(batch)
        processing.run(batch.pk)
        batch.refresh_from_db()

    def own(self, media_id, title, when=None, **fields):
        item, _ = Item.objects.get_or_create(
            media_id=str(media_id),
            source=Sources.TMDB.value,
            media_type=MediaTypes.MOVIE.value,
            defaults={"title": title, "image": "none"},
        )
        return Movie.objects.create(
            item=item,
            user=self.user,
            status=fields.pop("status", Status.COMPLETED.value),
            end_date=when and at(when),
            **fields,
        )

    def entries(self, media_id):
        return list(
            Movie.objects.filter(user=self.user, item__media_id=str(media_id)).order_by(
                "created_at",
                "id",
            ),
        )

    def dates(self, media_id):
        return [day(one.end_date) for one in self.entries(media_id)]


class ImportTests(LetterboxdCase):
    def test_a_film_only_marked_is_watched_with_no_date(self):
        batch = self.bring(watched=[film("Um", 2001)])

        (entry,) = self.entries(1)
        self.assertEqual(
            (batch.state, entry.status, entry.end_date),
            (SyncBatch.State.DONE, Status.COMPLETED.value, None),
        )

    def test_each_date_of_the_diary_is_a_viewing(self):
        self.bring(
            watched=[film("Um", 2001)],
            diary=[
                film("Um", 2001, **{"Watched Date": "2023-05-01"}),
                film("Um", 2001, **{"Watched Date": "2024-05-01"}),
                film("Um", 2001, **{"Watched Date": "2024-05-01"}),
            ],
        )

        self.assertEqual(self.dates(1), ["2023-05-01", "2024-05-01"])

    def test_rating_like_and_review_come_along(self):
        self.bring(
            watched=[film("Um", 2001)],
            ratings=[film("Um", 2001, Rating="3.5")],
            likes=[film("Um", 2001)],
            reviews=[film("Um", 2001, Review="Bom.")],
        )

        (entry,) = self.entries(1)
        self.assertEqual((entry.score, entry.notes), (Decimal(7), "Bom."))
        self.assertTrue(Favorite.objects.filter(user=self.user).exists())

    def test_the_watchlist_is_to_be_watched(self):
        batch = self.bring(watchlist=[film("Um", 2001)])

        (entry,) = self.entries(1)
        self.assertEqual(entry.status, Status.PLANNING.value)
        self.assertEqual(summary.batch_summary(batch)["counts"]["wanted"], 1)

    def test_the_watchlist_is_not_counted_as_a_viewing(self):
        batch = self.bring(watchlist=[film("Um", 2001)], confirm=False)

        counts = summary.batch_summary(batch)["counts"]
        self.assertEqual((counts["ready"], counts["wanted"]), (0, 1))

        self.record(batch)

        counts = summary.batch_summary(batch)["counts"]
        self.assertEqual((counts["recorded"], counts["wanted"]), (0, 1))
        self.assertEqual(Movie.objects.get().status, Status.PLANNING.value)

    def test_the_watchlist_moves_nothing_the_library_has(self):
        self.own(1, "Um", when="2020-01-01")

        batch = self.bring(watchlist=[film("Um", 2001)])

        (entry,) = self.entries(1)
        self.assertEqual(entry.status, Status.COMPLETED.value)
        self.assertEqual(summary.batch_summary(batch)["counts"]["present"], 1)

    def test_a_film_to_watch_that_was_watched_is_completed(self):
        self.own(1, "Um", status=Status.PLANNING.value)

        self.bring(watched=[film("Um", 2001)])

        (entry,) = self.entries(1)
        self.assertEqual(
            (entry.status, entry.end_date),
            (Status.COMPLETED.value, None),
        )

    def test_a_dropped_film_stays_as_it_is(self):
        self.own(1, "Um", status=Status.DROPPED.value)

        self.bring(watched=[film("Um", 2001)])

        self.assertEqual(self.entries(1)[0].status, Status.DROPPED.value)

    def test_a_series_is_listed_and_not_recorded(self):
        self.catalogue.show(9, "Uma Série", {1: ["A", "B"]}, year=2001)

        batch = self.bring(watched=[film("Uma Série", 2001)])

        self.assertEqual(batch.viewings.get().state, STATE.SERIES)
        self.assertFalse(TV.objects.exists())

    def test_an_episode_listed_as_a_film_is_recorded_as_one(self):
        self.catalogue.show(9, "Antologia", {1: ["Três Robôs", "Outro"]}, year=2019)

        self.bring(watched=[film("Antologia: Três Robôs", 2021)])

        (episode,) = Episode.objects.filter(related_season__user=self.user)
        self.assertEqual(
            (episode.item.episode_number, episode.end_date),
            (1, None),
        )

    def test_of_two_films_of_a_name_the_one_of_the_year_is_taken(self):
        self.catalogue.movie(3, "Um", year=2002)

        self.bring(watched=[film("Um", 2002)])

        self.assertTrue(self.entries(3))
        self.assertFalse(self.entries(1))

    def test_of_two_of_one_year_the_one_in_the_library_is_taken(self):
        self.catalogue.movie(3, "Um", year=2001)
        self.own(3, "Um", when="2019-01-01")

        batch = self.bring(watched=[film("Um", 2001)])

        self.assertEqual(batch.viewings.get().state, STATE.PRESENT)

    def test_two_of_one_year_and_none_owned_are_asked(self):
        self.catalogue.movie(3, "Um", year=2001)

        batch = self.bring(watched=[film("Um", 2001)])

        title = StreamingTitle.objects.get()
        self.assertEqual(
            (title.state, len(title.candidates)),
            (StreamingTitle.State.REVIEW, 2),
        )
        with self.captureOnCommitCallbacks():
            decisions.choose(
                title,
                {
                    "media_type": "movie",
                    "source": "tmdb",
                    "media_id": "3",
                    "title": "Um",
                    "year": 2001,
                    "image": "",
                },
            )
        processing.run(batch.pk)
        self.assertEqual(self.dates(3), [None])

    def test_sending_it_again_brings_only_what_is_new(self):
        self.bring(watched=[film("Um", 2001)])

        again = self.bring(watched=[film("Um", 2001), film("Dois", 2002)])

        self.assertEqual((again.repeated, again.viewings.count()), (1, 1))
        self.assertEqual(len(self.entries(1)), 1)

    def test_a_later_diary_date_goes_onto_the_undated_viewing(self):
        self.bring(watched=[film("Um", 2001)])

        self.bring(
            watched=[film("Um", 2001)],
            diary=[film("Um", 2001, **{"Watched Date": "2025-03-03"})],
        )

        self.assertEqual(self.dates(1), ["2025-03-03"])

    def test_the_preview_counts_and_records_nothing(self):
        batch = self.bring(watched=[film("Um", 2001)], confirm=False)

        data = summary.batch_titles(batch)
        self.assertEqual(batch.state, SyncBatch.State.PREVIEW)
        self.assertEqual((data[0]["ready"], data[0]["days"]), (1, []))
        self.assertFalse(Movie.objects.exists())

    def test_undo_returns_the_library(self):
        self.own(1, "Um", status=Status.PLANNING.value)

        batch = self.bring(
            watched=[film("Um", 2001), film("Dois", 2002)],
            ratings=[film("Um", 2001, Rating="4"), film("Dois", 2002, Rating="2")],
            likes=[film("Um", 2001), film("Dois", 2002)],
        )
        with self.captureOnCommitCallbacks():
            kept = decisions.undo(batch)

        (entry,) = self.entries(1)
        self.assertEqual(kept, 0)
        self.assertEqual((entry.status, entry.score), (Status.PLANNING.value, None))
        self.assertFalse(self.entries(2))
        self.assertFalse(Favorite.objects.exists())

    def test_undo_keeps_a_favourite_the_user_had(self):
        entry = self.own(1, "Um", when="2019-01-01")
        Favorite.objects.create(user=self.user, item=entry.item)

        batch = self.bring(watched=[film("Um", 2001)], likes=[film("Um", 2001)])
        with self.captureOnCommitCallbacks():
            decisions.undo(batch)

        self.assertTrue(Favorite.objects.exists())


class MarkedDateTests(LetterboxdCase):
    """The library has, as the day watched, the day of marking."""

    def setUp(self):
        super().setUp()
        self.one = self.own(1, "Um", when=MARKED, score=Decimal(9))
        self.two = self.own(2, "Dois", when=MARKED)
        self.client = Client()
        self.client.force_login(self.user)

    def preview(self):
        return self.bring(
            confirm=False,
            watched=[film("Um", 2001), film("Dois", 2002)],
            diary=[film("Um", 2001, **{"Watched Date": "2023-05-01"})],
            ratings=[film("Um", 2001, Rating="2")],
        )

    def url(self, batch):
        return f"{BASE}sync/batches/{batch.pk}/letterboxd/"

    def choose(self, batch, **body):
        with self.captureOnCommitCallbacks():
            return self.client.post(
                self.url(batch),
                body,
                content_type="application/json",
            )

    def test_the_preview_says_what_can_be_corrected(self):
        batch = self.preview()

        data = self.client.get(self.url(batch)).json()

        self.assertEqual((data["marked"], data["fix_dates"]), (2, False))
        self.assertEqual(
            [(one["name"], one["here"], one["there"]) for one in data["ratings"]],
            [("Um", 9.0, 4.0)],
        )

    def test_without_the_choice_nothing_changes_and_nothing_is_added(self):
        self.record(self.preview())

        self.assertEqual(self.dates(1), [MARKED])
        self.assertEqual(self.dates(2), [MARKED])
        self.assertEqual(self.entries(1)[0].score, Decimal(9))

    def test_the_choice_takes_the_date_of_the_diary_or_none(self):
        batch = self.preview()

        self.assertEqual(self.choose(batch, fix_dates=True).status_code, 204)
        self.record(batch)

        self.assertEqual(self.dates(1), ["2023-05-01"])
        self.assertEqual(self.dates(2), [None])

    def test_the_choice_can_be_taken_back(self):
        batch = self.preview()

        self.choose(batch, fix_dates=True)
        self.choose(batch, fix_dates=False)
        self.record(batch)

        self.assertEqual(self.dates(1), [MARKED])

    def test_the_score_of_letterboxd_only_when_asked(self):
        batch = self.preview()
        title = StreamingTitle.objects.get(name="Um")

        self.choose(batch, title=title.pk, take_rating=True)
        self.record(batch)

        self.assertEqual(self.entries(1)[0].score, Decimal(4))

    def test_undo_brings_the_dates_back(self):
        batch = self.preview()
        self.choose(batch, fix_dates=True)
        self.record(batch)

        with self.captureOnCommitCallbacks():
            decisions.undo(batch)

        self.assertEqual(self.dates(1), [MARKED])
        self.assertEqual(self.dates(2), [MARKED])

    def test_the_choices_are_only_the_owners_and_only_before_recording(self):
        batch = self.preview()
        other = Client()
        other.force_login(self.other)

        self.assertEqual(other.get(self.url(batch)).status_code, 404)
        self.record(batch)
        self.assertEqual(self.choose(batch, fix_dates=True).status_code, 409)


class UploadTests(LetterboxdCase):
    def post(self, content):
        client = Client()
        client.force_login(self.user)
        sent = SimpleUploadedFile("letterboxd.zip", content)
        with self.captureOnCommitCallbacks():
            return client.post(f"{BASE}sync/files/letterboxd/", {"file": sent})

    def test_the_zip_starts_an_import(self):
        answer = self.post(export(watched=[film("Um", 2001)]))

        self.assertEqual(answer.status_code, 201)
        self.assertEqual(answer.json()["batch"]["service"], "letterboxd")

    def test_a_wrong_file_says_why_and_stores_nothing(self):
        answer = self.post(b"not a zip")

        self.assertEqual(
            (answer.status_code, answer.json()),
            (400, {"detail": "format"}),
        )
        self.assertFalse(SyncBatch.objects.exists())


class ExportTests(LetterboxdCase):
    def setUp(self):
        super().setUp()
        self.client = Client()
        self.client.force_login(self.user)

    def rows(self, content="films", **query):
        answer = self.client.get(
            f"{BASE}export/letterboxd/file/",
            {"content": content, **query},
        )
        self.assertEqual(answer.status_code, 200)
        self.assertIn("attachment", answer["Content-Disposition"])
        return list(csv.DictReader(io.StringIO(answer.content.decode())))

    def test_a_film_goes_with_its_id_and_stars(self):
        self.own(1, "Um", when="2023-05-01", score=Decimal("6.5"))

        self.assertEqual(
            self.rows(),
            [{"tmdbID": "1", "Title": "Um", "Year": "", "Rating": "3.5"}],
        )

    def test_dates_tags_and_notes_when_asked(self):
        entry = self.own(1, "Um", when="2023-05-01", notes="Bom.")
        self.own(1, "Um", when="2024-05-01")
        tag = Tag.objects.create(user=self.user, name="Rever", key="rever")
        TaggedItem.objects.create(tag=tag, item=entry.item)

        found = self.rows(dates="true", tags="true", notes="true")

        self.assertEqual(
            [
                (one["WatchedDate"], one["Rewatch"], one["Tags"], one["Review"])
                for one in found
            ],
            [("2023-05-01", "", "Rever", ""), ("2024-05-01", "Yes", "Rever", "Bom.")],
        )

    def test_year_comes_from_the_import_when_the_library_has_none(self):
        self.bring(watched=[film("Um", 2001)])

        self.assertEqual(writing.library(self.user).watched[0].year, 2001)

    def test_the_watchlist_is_another_file(self):
        self.own(1, "Um", status=Status.PLANNING.value)
        self.own(2, "Dois", when="2023-05-01")

        self.assertEqual([one["tmdbID"] for one in self.rows("watchlist")], ["1"])
        self.assertEqual([one["tmdbID"] for one in self.rows()], ["2"])

    def test_a_day_of_marking_does_not_go_as_a_viewing(self):
        self.own(1, "Um", when=MARKED)
        self.bring(watched=[film("Um", 2001)])

        (row,) = self.rows(dates="true")

        self.assertEqual(row["WatchedDate"], "")

    def test_the_summary_warns_about_a_crowded_day(self):
        for number in range(11):
            self.catalogue.movie(100 + number, f"Filme {number}")
            self.own(100 + number, f"Filme {number}", when="2023-05-01")

        data = self.client.get(f"{BASE}export/letterboxd/", {"dates": "true"}).json()

        self.assertEqual(
            (data["films"], data["diary"], data["crowded"]),
            (11, 11, [{"day": "2023-05-01", "count": 11}]),
        )

    def test_a_large_file_comes_in_parts_with_the_header(self):
        for number in range(5):
            self.catalogue.movie(100 + number, f"Filme {number}")
            self.own(100 + number, f"Filme {number}")

        with patch.object(writing, "MAX_BYTES", 60):
            found = writing.library(self.user)
            parts = writing.watched_files(found.watched)

        self.assertGreater(len(parts), 1)
        self.assertTrue(all(part.startswith("tmdbID,Title") for part in parts))
        self.assertTrue(all(len(part.encode()) <= 60 for part in parts))

    def test_only_the_users_own_library_goes(self):
        self.own(1, "Um")
        other = Client()
        other.force_login(self.other)

        data = other.get(f"{BASE}export/letterboxd/").json()

        self.assertEqual((data["films"], data["parts"]), (0, 0))


class AnimeFilmTests(LetterboxdCase):
    """A film the library keeps as anime."""

    def test_rating_and_export_reach_the_anime(self):
        self.catalogue.mapping = {"tmdb_movie:1": {"mal:50": {}}}
        self.catalogue.anime = {"50": 1}
        item = Item.objects.create(
            media_id="50",
            source=Sources.MAL.value,
            media_type=MediaTypes.ANIME.value,
            title="Um",
            image="none",
        )
        Anime.objects.create(item=item, user=self.user, status=Status.COMPLETED.value)

        self.bring(watched=[film("Um", 2001)], ratings=[film("Um", 2001, Rating="4")])

        self.assertEqual(Anime.objects.get().score, Decimal(8))
        self.assertFalse(Movie.objects.exists())
        self.assertEqual(
            [one.tmdb_id for one in writing.library(self.user).watched],
            ["1"],
        )

    def test_a_film_kept_as_anime_is_counted_as_a_film(self):
        self.catalogue.mapping = {"tmdb_movie:1": {"mal:50": {}}}
        self.catalogue.anime = {"50": 1}

        batch = self.bring(watched=[film("Um", 2001)], confirm=False)

        counts = summary.batch_summary(batch)["counts"]
        self.assertEqual((counts["ready"], counts["movies"]), (1, 1))
