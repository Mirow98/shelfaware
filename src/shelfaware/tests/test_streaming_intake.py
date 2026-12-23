"""Receiving viewings from any source. Every name here is invented."""

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from shelfaware.models import StreamingTitle, StreamingViewing, SyncBatch
from shelfaware.streaming.intake import receive

STATE = StreamingViewing.State


def movie(title="Filme Inventado", day="2025-03-10", **more):
    return {"kind": "movie", "title": title, "watched_at": day, **more}


def episode(name="Começos", day="2025-03-10", series="Série Inventada", **more):
    return {
        "kind": "episode",
        "title": series,
        "watched_at": day,
        "season_name": "Temporada 1",
        "episode_name": name,
        **more,
    }


class IntakeTests(TestCase):
    def setUp(self):
        users = get_user_model().objects
        self.user = users.create_user(username="ana", password="x-1234567")
        self.other = users.create_user(username="bia", password="x-1234567")

    def receive(self, *entries, user=None, service="netflix", origin="file"):
        return receive(user or self.user, service, origin, list(entries))

    def test_a_name_and_a_day_are_enough(self):
        batch = self.receive(movie())

        viewing = batch.viewings.get()
        self.assertEqual(viewing.title.name, "Filme Inventado")
        self.assertEqual(viewing.title.state, StreamingTitle.State.NEW)
        self.assertEqual(viewing.state, STATE.PENDING)
        local = timezone.localtime(viewing.watched_at)
        self.assertEqual((local.date().isoformat(), local.hour), ("2025-03-10", 12))
        self.assertEqual(batch.state, SyncBatch.State.RECOGNISING)

    def test_the_episodes_of_a_series_share_one_title(self):
        self.receive(episode("Um"), episode("Dois"), episode("Um", "2025-03-12"))

        self.assertEqual(StreamingTitle.objects.count(), 1)
        self.assertEqual(StreamingViewing.objects.count(), 3)

    def test_names_that_differ_in_punctuation_are_one_title(self):
        self.receive(
            movie("Grey's: O Filme", "2025-01-01"),
            movie("grey’s - o filme", "2025-02-01"),
        )

        self.assertEqual(StreamingTitle.objects.count(), 1)

    def test_names_made_of_punctuation_stay_apart(self):
        self.receive(movie("?"), movie("!"))

        self.assertEqual(StreamingTitle.objects.count(), 2)

    def test_what_arrives_again_is_only_counted(self):
        self.receive(movie(), episode())

        again = self.receive(movie(), episode(), episode(), movie("Outro"))

        self.assertEqual(again.repeated, 3)
        self.assertEqual(again.viewings.count(), 1)
        self.assertEqual(StreamingViewing.objects.count(), 3)

    def test_what_cannot_be_read_is_counted_and_the_rest_goes_on(self):
        tomorrow = timezone.localdate() + timedelta(days=30)

        batch = self.receive(
            movie(day="1990-01-01"),
            movie(day=tomorrow.isoformat()),
            movie(day="12/03/2025"),
            movie(day="2025-02-30"),
            movie(title="   "),
            movie(progress=101),
            movie(year="abc"),
            {"kind": "song", "title": "x", "watched_at": "2025-01-01"},
            "not a viewing",
            movie("Este vale"),
        )

        self.assertEqual(batch.invalid, 9)
        self.assertEqual(batch.viewings.get().title.name, "Este vale")

    def test_each_user_has_their_own(self):
        self.receive(movie())

        theirs = self.receive(movie(), user=self.other)

        self.assertEqual(theirs.repeated, 0)
        self.assertEqual(theirs.viewings.count(), 1)
        self.assertEqual(StreamingTitle.objects.filter(user=self.other).count(), 1)

    def test_the_service_id_tells_two_titles_of_one_name_apart(self):
        self.receive(movie(external_id="1"))
        self.receive(movie(external_id="2"))

        self.assertEqual(StreamingTitle.objects.count(), 2)

    def test_the_service_id_joins_what_a_file_brought_by_name(self):
        self.receive(episode("Um"))

        self.receive(episode("Dois", external_series_id="80"))

        self.assertEqual(StreamingTitle.objects.get().external_id, "80")

    def test_unfinished_gives_way_to_a_later_and_further_one(self):
        first = self.receive(movie(progress=20))
        first.viewings.update(state=STATE.UNFINISHED)

        self.receive(movie(day="2025-03-12", progress=95))

        viewing = StreamingViewing.objects.get()
        self.assertEqual(
            (viewing.day.isoformat(), viewing.progress), ("2025-03-12", 95)
        )

    def test_unfinished_is_updated_when_it_advances_the_same_day(self):
        first = self.receive(movie(progress=20))
        first.viewings.update(state=STATE.UNFINISHED)

        again = self.receive(movie(progress=90))

        viewing = StreamingViewing.objects.get()
        self.assertEqual(again.repeated, 1)
        self.assertEqual(
            (viewing.progress, viewing.state, viewing.batch),
            (90, STATE.PENDING, again),
        )

    def test_unfinished_stays_when_the_new_one_is_not_further(self):
        first = self.receive(movie(progress=60))
        first.viewings.update(state=STATE.UNFINISHED)

        self.receive(movie(day="2025-03-12", progress=10))

        self.assertEqual(StreamingViewing.objects.count(), 2)
