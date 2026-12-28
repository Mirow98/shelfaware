"""Spec 0025, part D: an episode chosen for one viewing.

The catalogue is invented, as in the other tests of the imports.
"""

from datetime import date
from unittest.mock import patch

from django.core.cache import cache
from django.test import override_settings

from app.models import TV, Anime, Episode, Movie
from shelfaware.models import (
    AnimeViewing,
    EpisodeChoice,
    StreamingTitle,
    StreamingViewing,
    SyncBatch,
)
from shelfaware.tests.test_streaming_api import API, ApiTestCase, day


class PickTestCase(ApiTestCase):
    """A series of two seasons, and two anime the mapping ties to its second."""

    def setUp(self):
        super().setUp()
        self.catalogue.show(
            20,
            "Lâminas",
            {
                1: ["Começo", ("Meio", "2019-04-13")],
                2: [("Trem", "2021-10-10"), ("Distrito", "2021-12-05")],
            },
            tvdb=900,
        )
        self.catalogue.mapping = {
            "tmdb_show:20:s2": {"mal:700": {"1": "1"}, "mal:800": {"2": "1"}},
        }
        self.catalogue.anime = {"700": 7, "800": 11}
        for target, fake in (
            # No TheTVDB here: anime show by number.
            ("shelfaware.anime_info.fetch", lambda *_: None),
            ("shelfaware.actions.services.get_media_metadata", self.catalogue.metadata),
        ):
            patcher = patch(target, side_effect=fake)
            patcher.start()
            self.addCleanup(patcher.stop)

    def viewings(self, batch_id, title=None):
        title = title or StreamingTitle.objects.get(user=self.user)
        return self.client.get(
            f"{API}/batches/{batch_id}/titles/{title.pk}/viewings/",
        ).json()

    def pick(self, *picks):
        return self.post(
            "viewings/",
            {
                "action": "pick",
                "picks": [
                    {
                        "id": viewing,
                        "source": source,
                        "media_id": str(media_id),
                        "season": season,
                        "episode": episode,
                    }
                    for viewing, source, media_id, season, episode in picks
                ],
            },
        )

    def doubts(self):
        return list(
            StreamingViewing.objects.filter(state="review").order_by("watched_at"),
        )

    def confirm(self, batch_id):
        return self.post(f"batches/{batch_id}/confirm/")


class SuggestionTests(PickTestCase):
    def suggestion(self, *rows, **said):
        """Import one viewing in doubt; `said` adds what a service would."""
        batch = self.imported(*rows)
        StreamingViewing.objects.update(**said)
        [viewing] = self.viewings(batch["id"])["viewings"]
        found = viewing["suggestion"]
        where = found and (found["source"], found["media_id"], found["number"])
        return viewing["reason"], where

    def test_nothing_is_offered_when_more_than_one_fits(self):
        # "Episode 2" of a season there is not: each of the two has one.
        self.catalogue.show(21, "Duas", {1: ["A", "B"], 2: ["C", "D"]})

        self.assertEqual(
            self.suggestion(("Duas: Temporada 9: Nome", day(5)), episode=2),
            ("", None),
        )

    def test_by_name_in_the_anime_of_the_series(self):
        known = {"episodes": {2: {"title": "Arco Final", "aired": None}}}
        with patch(
            "shelfaware.anime_info.fetch",
            side_effect=lambda media_id, *_: known if media_id == "800" else None,
        ):
            found = self.suggestion(("Lâminas: Temporada 9: Arco Final", day(5)))

        self.assertEqual(found, ("name", ("mal", "800", 2)))

    def test_by_the_day_it_aired(self):
        self.assertEqual(
            self.suggestion(
                ("Lâminas: Temporada 9: Nome", day(5)),
                air_date=date(2021, 12, 6),
                episode=2,
            ),
            ("date", ("mal", "800", 1)),
        )

    def test_by_the_number(self):
        self.assertEqual(
            self.suggestion(
                ("Escuro: Temporada 1: Nome Trocado", day(5)),
                episode=2,
            ),
            ("number", ("tmdb", "10", 2)),
        )

    def test_without_a_suggestion_the_list_opens_on_the_season_said(self):
        batch = self.imported(("Lâminas: Temporada 2: Nome Errado", day(5)))

        [viewing] = self.viewings(batch["id"])["viewings"]

        self.assertIsNone(viewing["suggestion"])
        self.assertEqual(viewing["opens_season"], 2)

    @override_settings(TMDB_LANG="en-US")
    def test_by_name_in_the_language_of_the_screen(self):
        # A Netflix file in Portuguese says "pt"; the names it uses are Brazil's.
        said = {"en-US": "Hello", "pt": "Olá", "pt-BR": "Oi"}
        self.catalogue.show(22, "Falas", {1: [said, "Bye"]})
        batch = self.imported(("Falas: Temporada 9: Nome", day(5)))
        StreamingViewing.objects.update(episode_name="Oi")
        SyncBatch.objects.update(language="pt")
        title = StreamingTitle.objects.get(user=self.user)

        [viewing] = self.client.get(
            f"{API}/batches/{batch['id']}/titles/{title.pk}/viewings/",
            {"language": "pt-BR"},
        ).json()["viewings"]

        self.assertEqual(viewing["reason"], "name")
        self.assertEqual(viewing["suggestion"]["number"], 1)

    def test_listing_writes_nothing(self):
        batch = self.imported(("Lâminas: Temporada 9: Trem", day(5)))

        self.viewings(batch["id"])
        self.client.get(f"{API}/episodes/?source=tmdb&media_id=20&season=2")
        self.client.get(f"{API}/episodes/?source=mal&media_id=700")

        for model in (TV, Anime, Episode, Movie, AnimeViewing):
            self.assertFalse(model.objects.exists(), model)

    def test_the_list_of_a_season_and_of_an_anime(self):
        season = self.client.get(
            f"{API}/episodes/?source=tmdb&media_id=20&season=2",
        ).json()
        anime = self.client.get(f"{API}/episodes/?source=mal&media_id=700").json()

        self.assertEqual([one["name"] for one in season["episodes"]], ["Trem", "Distrito"])
        self.assertEqual([one["number"] for one in season["seasons"]], [1, 2])
        self.assertEqual([one["media_id"] for one in season["related"]], ["700", "800"])
        self.assertEqual(len(anime["episodes"]), 7)

    def test_a_provider_that_does_not_answer(self):
        batch = self.imported(("Lâminas: Temporada 9: Trem", day(5)))
        title = StreamingTitle.objects.get()
        self.catalogue.down = True
        cache.clear()

        self.assertEqual(
            self.client.get(
                f"{API}/batches/{batch['id']}/titles/{title.pk}/viewings/",
            ).status_code,
            503,
        )


class AnswerTests(PickTestCase):
    def test_one_series_name_into_two_anime_and_back_again(self):
        batch = self.imported(
            ("Lâminas: Temporada 9: Um", day(9)),
            ("Lâminas: Temporada 9: Dois", day(8)),
        )
        first, second = self.doubts()

        self.assertEqual(
            self.pick(
                (first.pk, "mal", 700, None, 3),
                (second.pk, "mal", 800, None, 4),
            ).status_code,
            204,
        )
        # Nothing is written in a preview.
        self.assertFalse(Anime.objects.exists())
        self.confirm(batch["id"])

        marks = set(
            AnimeViewing.objects.values_list("entry__item__media_id", "number"),
        )
        self.assertEqual(marks, {("700", 3), ("800", 4)})

        self.client.delete(f"{API}/batches/{batch['id']}/")

        self.assertFalse(Anime.objects.exists())

    def test_a_recorded_import_records_at_once(self):
        batch = self.imported(("Lâminas: Temporada 9: Um", day(9)))
        self.confirm(batch["id"])
        [doubt] = self.doubts()

        self.pick((doubt.pk, "tmdb", 20, 1, 2))

        self.assertEqual(Episode.objects.get().item.episode_number, 2)

    def test_a_recognised_one_is_swapped_or_left_out_in_the_preview(self):
        batch = self.imported(
            ("Escuro: Temporada 1: Um", day(9)),
            ("Escuro: Temporada 1: Dois", day(8)),
        )
        shown = self.viewings(batch["id"])["viewings"]
        self.assertEqual([one["current"]["number"] for one in shown], [1, 2])
        first, second = (one["id"] for one in shown)

        self.pick((first, "tmdb", 20, 1, 1))
        self.post("viewings/", {"action": "skip", "ids": [second]})
        self.confirm(batch["id"])

        self.assertEqual(
            list(Episode.objects.values_list("item__media_id", flat=True)),
            ["20"],
        )

    def test_leaving_all_out_without_naming_them_keeps_the_recognised(self):
        self.imported(("Escuro: Temporada 1: Um", day(9)))

        self.post("viewings/", {"action": "skip"})

        self.assertEqual(StreamingViewing.objects.get().state, "ready")

    def test_an_answer_after_the_preview_is_refused(self):
        batch = self.imported(("Escuro: Temporada 1: Um", day(9)))
        viewing = StreamingViewing.objects.get()
        self.confirm(batch["id"])

        self.assertEqual(self.pick((viewing.pk, "tmdb", 20, 1, 1)).status_code, 409)
        self.assertEqual(Episode.objects.count(), 1)

    def test_what_does_not_exist_changes_nothing(self):
        self.imported(("Lâminas: Temporada 9: Um", day(9)))
        [doubt] = self.doubts()

        for wrong in (("tmdb", 20, 1, 50), ("mal", 700, None, 8)):
            self.assertEqual(self.pick((doubt.pk, *wrong)).status_code, 400)
        doubt.refresh_from_db()
        self.assertEqual(doubt.picked_source, "")

    def test_nobody_picks_the_viewing_of_another(self):
        self.imported(("Lâminas: Temporada 9: Um", day(9)))
        [doubt] = self.doubts()
        self.client.force_login(self.other)

        self.assertEqual(self.pick((doubt.pk, "tmdb", 20, 1, 1)).status_code, 409)

    def test_correcting_the_title_drops_the_picks(self):
        self.catalogue.show(30, "Lâminas Antigas", {1: ["Outro"]})
        batch = self.imported(("Lâminas: Temporada 9: Um", day(9)))
        [doubt] = self.doubts()
        self.pick((doubt.pk, "mal", 700, None, 3))
        self.confirm(batch["id"])
        title = StreamingTitle.objects.get()

        self.post(
            f"titles/{title.pk}/",
            {"action": "choose", "media_type": "tv", "media_id": "30"},
        )

        doubt.refresh_from_db()
        self.assertEqual((doubt.picked_source, doubt.state), ("", "review"))
        self.assertFalse(Anime.objects.exists())
        self.assertFalse(EpisodeChoice.objects.exists())

    def test_correcting_one_title_keeps_what_another_put_on_the_same_anime(self):
        self.catalogue.show(31, "Cópia", {1: ["Um"]})
        self.catalogue.show(32, "Outra", {1: ["Um"]})
        batch = self.imported(
            ("Lâminas: Temporada 9: Um", day(9)),
            ("Cópia: Temporada 9: Nome", day(8)),
        )
        first, second = self.doubts()
        self.pick((first.pk, "mal", 700, None, 3))
        self.pick((second.pk, "mal", 700, None, 4))
        self.confirm(batch["id"])

        title = StreamingTitle.objects.get(name="Lâminas")
        self.post(
            f"titles/{title.pk}/",
            {"action": "choose", "media_type": "tv", "media_id": "32"},
        )

        self.assertEqual(
            list(AnimeViewing.objects.values_list("number", flat=True)),
            [4],
        )


class RememberedTests(PickTestCase):
    def test_the_next_episode_waits_with_the_same_place_suggested(self):
        self.imported(("Escuro: Temporada 1: Um", day(30)))
        StreamingViewing.objects.update(episode=1)
        self.pick((StreamingViewing.objects.get().pk, "mal", 700, None, 5))

        # The season has this episode too: it would be recorded unasked.
        later = self.imported(("Escuro: Temporada 1: Dois", day(2)))
        StreamingViewing.objects.filter(batch_id=later["id"]).update(episode=2)

        [shown] = self.viewings(later["id"])["viewings"]
        self.assertEqual((shown["state"], shown["reason"]), ("review", "chosen"))
        self.assertEqual(shown["suggestion"]["number"], 6)

    def test_back_in_its_own_series_it_is_forgotten(self):
        self.imported(("Escuro: Temporada 1: Um", day(30)))
        first = StreamingViewing.objects.get()
        self.pick((first.pk, "mal", 700, None, 5))

        self.pick((first.pk, "tmdb", 10, 1, 1))

        self.assertFalse(EpisodeChoice.objects.exists())

    def test_erasing_what_was_received_forgets(self):
        self.imported(("Escuro: Temporada 1: Um", day(30)))
        self.pick((StreamingViewing.objects.get().pk, "mal", 700, None, 5))

        self.client.delete(f"{API}/data/")

        self.assertFalse(EpisodeChoice.objects.exists())
