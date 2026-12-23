"""Skipping, renewing, completing and "Decidir por mim"."""

from datetime import timedelta

from django.utils import timezone

from app.models import TV, Anime, Game, MediaTypes, Movie, Status
from events.models import Event
from shelfaware.models import CatalogList, Dismissed, Favorite
from shelfaware.tests.test_discover import (
    DISMISSED_URL,
    SOURCES,
    DiscoverTestCase,
    ids,
)

PICK_URL = "/api/shelfaware/v1/discover/pick/"


class SkipTests(DiscoverTestCase):
    def skip(self, media_id):
        return self.client.post(
            DISMISSED_URL,
            {
                "media_type": "movie",
                "source": SOURCES["movie"],
                "media_id": str(media_id),
                "title": f"Título {media_id}",
                "later": True,
            },
            content_type="application/json",
        )

    def test_not_now_is_for_a_week(self):
        seed = self.mine(Movie, "movie", "Órbita", days=1)
        self.resembling(seed, ["101", "102"])

        self.assertEqual(self.skip("101").status_code, 204)

        data = self.screen()
        self.assertEqual(ids(data["featured"]), {"102"})
        # It is not on the list of what is never suggested.
        self.assertEqual(data["dismissed"], [])
        left = Dismissed.objects.get().until - timezone.now()
        self.assertAlmostEqual(left.total_seconds(), 7 * 86400, delta=60)

        Dismissed.objects.update(until=timezone.now() - timedelta(minutes=1))

        self.assertEqual(ids(self.screen()["featured"]), {"101", "102"})

    def test_never_after_not_now_is_for_ever(self):
        self.skip("101")

        self.dismiss("101")

        self.assertIsNone(Dismissed.objects.get().until)
        self.assertEqual(len(self.screen()["dismissed"]), 1)


class RenewTests(DiscoverTestCase):
    def popular(self, count):
        for one in range(1, count + 1):
            self.known(one)
        self.listed("movie", range(1, count + 1))

    def featured(self, page):
        data = self.screen(media="movie", page=page)
        return [card["media_id"] for card in data["featured"]], data["renewable"]

    def test_each_time_the_next_twenty_going_round(self):
        self.popular(45)

        first, renewable = self.featured(0)
        second, _ = self.featured(1)
        third, _ = self.featured(2)

        self.assertTrue(renewable)
        self.assertEqual(first, [str(one) for one in range(1, 21)])
        self.assertEqual(second, [str(one) for one in range(21, 41)])
        self.assertEqual(third, [str(one) for one in (*range(41, 46), *range(1, 16))])

    def test_nothing_to_renew_with_twenty_or_fewer(self):
        self.popular(20)

        first, renewable = self.featured(0)
        again, _ = self.featured(3)

        self.assertFalse(renewable)
        self.assertEqual(first, again)


class CompleteTests(DiscoverTestCase):
    def follows(self, seed, parts, *, relation="collection"):
        """Store what the provider puts after a title, itself included."""
        media_type = seed.item.media_type
        entries = []
        for one in parts:
            entry, kind = one if isinstance(one, tuple) else (one, relation)
            media_id = entry if isinstance(entry, str) else entry.item.media_id
            entries.append(
                {
                    "media_id": media_id,
                    "title": media_id,
                    "image": "",
                    "relation": kind,
                },
            )
        CatalogList.objects.create(
            kind=CatalogList.CONTINUATION,
            source=SOURCES[media_type],
            media_type=media_type,
            media_id=seed.item.media_id,
            entries=entries,
            fetched_at=timezone.now(),
        )

    def complete(self, **params):
        return self.screen(**params)["complete"]

    def told(self, **params):
        return [
            (card["media_id"], card["relation"]) for card in self.complete(**params)
        ]

    def test_the_part_after_the_last_seen(self):
        first = self.mine(Movie, "movie", "Maré", days=30)
        third = self.mine(Movie, "movie", "Maré 3", days=1)
        for one in ("102", "104"):
            self.known(one)
        self.follows(first, [first, "102", third, "104"])
        self.follows(third, [first, "102", third, "104"])

        cards = self.complete()

        self.assertEqual(self.told(), [("104", "collection")])
        self.assertEqual(cards[0]["why"], "finished")
        self.assertEqual(cards[0]["start"]["title"], "Maré 3")

    def test_else_the_earliest_missing(self):
        last = self.mine(Movie, "movie", "Maré 3", days=1)
        for one in ("101", "102"):
            self.known(one)
        self.follows(last, ["101", "102", last])

        self.assertEqual(self.told(), [("101", "collection")])

    def test_why_and_who_comes_first(self):
        seen = self.mine(Movie, "movie", "Visto", days=1)
        scored = self.mine(Movie, "movie", "Nota", days=9, score=9)
        loved = self.mine(Movie, "movie", "Favorito", days=20)
        Favorite.objects.create(user=self.user, item=loved.item)
        for seed, one in ((seen, "101"), (scored, "102"), (loved, "103")):
            self.known(one)
            self.follows(seed, [seed, one])

        cards = self.complete()

        self.assertEqual(
            [(card["media_id"], card["why"], card["score"]) for card in cards],
            [
                ("103", "favorite", None),
                ("102", "score", 9.0),
                ("101", "finished", None),
            ],
        )

    def test_what_comes_later_is_after_what_is_out(self):
        first = self.mine(Movie, "movie", "Um", days=1)
        other = self.mine(Movie, "movie", "Outro", days=9)
        coming = timezone.localdate() + timedelta(days=30)
        self.known("101", release_date=coming)
        self.known("201")
        self.follows(first, [first, "101"])
        self.follows(other, [other, "201"])

        cards = self.complete()

        self.assertEqual([card["media_id"] for card in cards], ["201", "101"])
        self.assertEqual(cards[1]["release_date"], coming.isoformat())
        self.assertFalse(cards[1]["released"])

    def test_the_media_take_turns(self):
        for name, one in (("Um", "101"), ("Dois", "102")):
            film = self.mine(Movie, "movie", name, days=1, score=10)
            self.known(one)
            self.follows(film, [film, one])
        anime = self.mine(Anime, "anime", "Anime", days=9)
        self.known("201", "anime")
        self.follows(anime, ["201"], relation="sequel")

        media = [card["media_type"] for card in self.complete()]

        self.assertEqual(media, ["movie", "anime", "movie"])

    def test_left_out(self):
        seed = self.mine(Movie, "movie", "Um", days=1)
        owned = self.mine(Movie, "movie", "Na fila", status=Status.PLANNING)
        self.known("102")
        self.known("103", hidden=True)
        # "999" was never fetched.
        self.follows(seed, [seed, owned, "102", "103", "999"])

        self.assertEqual(self.told(), [("102", "collection")])
        self.dismiss("102")
        self.assertEqual(self.told(), [])

    def test_only_from_what_was_finished_or_liked(self):
        dropped = self.mine(Movie, "movie", "Larguei", status=Status.DROPPED)
        self.known("101")
        self.follows(dropped, [dropped, "101"])

        self.assertEqual(self.told(), [])

    def test_two_of_the_same_collection_tell_it_once(self):
        first = self.mine(Movie, "movie", "Um", days=9)
        second = self.mine(Movie, "movie", "Dois", days=1)
        self.known("103")
        self.follows(first, [first, second, "103"])
        self.follows(second, [first, second, "103"])

        self.assertEqual(self.told(), [("103", "collection")])

    def test_the_sequel_of_an_anime(self):
        seed = self.mine(Anime, "anime", "Temporada 1", days=1)
        self.known("201", "anime")
        self.follows(seed, ["201"], relation="sequel")

        self.assertEqual(self.told(), [("201", "sequel")])

    def test_the_next_game_and_the_expansions(self):
        seed = self.mine(Game, "game", "Farol 2", days=1)
        for one in ("301", "303", "304", "305"):
            self.known(one, "game")
        self.follows(
            seed,
            [
                ("301", "part"),
                (seed, "part"),
                ("303", "part"),
                ("304", "part"),
                ("305", "expansion"),
            ],
        )

        self.assertEqual(self.told(), [("303", "next"), ("305", "expansion")])

    def test_the_recommendations_of_the_same_title_still_count(self):
        seed = self.mine(Movie, "movie", "Maré", days=1)
        self.resembling(seed, ["201", "202"])
        self.known("101")
        self.follows(seed, [seed, "101"])

        data = self.screen()

        self.assertEqual(ids(data["featured"]), {"201", "202"})
        self.assertEqual(ids(data["complete"]), {"101"})

    def test_series_have_none(self):
        show = self.mine(TV, "tv", "Série", days=None)
        self.known("401", "tv")
        self.follows(show, ["401"])

        self.assertEqual(self.told(media=MediaTypes.TV.value), [])


class PickTests(DiscoverTestCase):
    def queued(self, model, media_type, name, *, episodes=None, **fields):
        entry = self.mine(model, media_type, name, status=Status.PLANNING, **fields)
        if episodes:
            entry.item.shelfaware_info.episodes = episodes
            entry.item.shelfaware_info.save()
        return entry

    def pick(self, **params):
        response = self.client.get(PICK_URL, params)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def titles(self, **params):
        """Return the titles drawn until all were shown."""
        seen, names = [], []
        while True:
            data = self.pick(seen=seen, **params) if seen else self.pick(**params)
            if data["restarted"] or not data["pick"]:
                return set(names)
            one = data["pick"]
            seen.append(f"{one['source']}:{one['media_type']}:{one['media_id']}")
            names.append(one["title"])

    def queue_of_each_length(self):
        self.queued(Movie, "movie", "Curto", minutes=180)
        self.queued(Movie, "movie", "Médio", minutes=181)
        self.queued(Movie, "movie", "Fim", minutes=720)
        self.queued(Game, "game", "Longo", minutes=721)
        self.queued(Movie, "movie", "Sem tempo")

    def test_the_time_ranges(self):
        self.queue_of_each_length()

        self.assertEqual(self.titles(time="night"), {"Curto"})
        self.assertEqual(self.titles(time="weekend"), {"Médio", "Fim"})
        self.assertEqual(self.titles(time="weeks"), {"Longo"})
        # Unknown time only when any will do.
        self.assertEqual(self.titles(), {"Curto", "Médio", "Fim", "Longo", "Sem tempo"})

    def test_a_series_takes_all_its_episodes(self):
        self.queued(Anime, "anime", "Doze", genres=[], minutes=24, episodes=12)

        data = self.pick(time="weekend")

        self.assertEqual(data["pick"]["total"], 288)

    def test_the_time_stored_for_the_suggestions_serves_the_queue(self):
        entry = self.queued(Movie, "movie", "Planejado")
        self.known(
            entry.item.media_id,
            minutes=100,
            genres=["Drama"],
            synopsis="Resumo.",
        )

        data = self.pick(time="night")

        self.assertEqual(data["count"], 1)
        self.assertEqual(
            (data["pick"]["synopsis"], data["pick"]["genres"], data["genres"]),
            ("Resumo.", ["Drama"], ["Drama"]),
        )

    def test_no_title_comes_back_before_all_were_shown(self):
        self.queue_of_each_length()
        first = self.pick(media="movie")
        every = [
            f"{SOURCES['movie']}:movie:{entry.item.media_id}"
            for entry in Movie.objects.filter(user=self.user).select_related("item")
        ]

        again = self.pick(media="movie", seen=every)

        self.assertFalse(first["restarted"])
        self.assertTrue(again["restarted"])
        # Going round, but not with the one on screen.
        last = every[-1].rsplit(":", 1)[1]
        self.assertNotEqual(again["pick"]["media_id"], last)

    def test_nothing_fits(self):
        self.queue_of_each_length()

        data = self.pick(media="game", time="night")

        self.assertEqual(
            (data["count"], data["pick"], data["restarted"]), (0, None, False)
        )

    def test_media_and_genre(self):
        self.queued(Movie, "movie", "Terror", genres=["Horror"])
        self.queued(Movie, "movie", "Riso", genres=["Comedy"])
        self.queued(Game, "game", "Jogo", genres=["Puzzle"])

        data = self.pick(media="movie", genre="Horror")

        self.assertEqual((data["count"], data["pick"]["title"]), (1, "Terror"))
        self.assertEqual(data["genres"], ["Comedy", "Horror"])

    def test_only_planned_titles_that_are_out_and_welcome(self):
        self.mine(Movie, "movie", "Pausado", status=Status.PAUSED)
        later = self.queued(Movie, "movie", "Não saiu")
        Event.objects.create(
            item=later.item,
            datetime=timezone.now() + timedelta(days=9),
        )
        never = self.queued(Movie, "movie", "Nunca")
        self.dismiss(never.item.media_id)

        self.assertEqual(self.pick()["count"], 0)

    def test_something_new(self):
        seed = self.mine(Movie, "movie", "Órbita", days=1)
        self.resembling(seed, ["101"], minutes=100)
        self.known("102", minutes=100, release_date=timezone.localdate() + timedelta(9))
        self.listed("movie", ["102"])
        self.queued(Movie, "movie", "Na fila", minutes=100)

        data = self.pick(origin="new", time="night")

        self.assertEqual((data["count"], data["pick"]["media_id"]), (1, "101"))
        self.assertEqual(data["pick"]["reason"]["kind"], "seen")

    def test_bad_answers_are_refused(self):
        self.assertEqual(self.client.get(PICK_URL, {"time": "hora"}).status_code, 400)
        self.client.logout()
        self.assertEqual(self.client.get(PICK_URL).status_code, 403)
