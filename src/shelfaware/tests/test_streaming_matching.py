"""Which title and episode of the catalogue a name is. All names are invented."""

from app.models import Item, MediaTypes, Movie, Sources, Status
from shelfaware.models import StreamingTitle
from shelfaware.streaming import matching, names
from shelfaware.tests.streaming_base import StreamingTestCase

STATE = StreamingTitle.State
KIND = StreamingTitle.Kind


class TitleTests(StreamingTestCase):
    def row(self, name, kind=KIND.MOVIE, *, user=None, **more):
        return StreamingTitle.objects.create(
            user=user or self.user,
            service="netflix",
            name=name,
            key=names.key(name),
            kind=kind,
            **more,
        )

    def recognise(self, row, language="pt-BR"):
        matching.recognise(row, matching.Library(row.user), language)
        row.refresh_from_db()
        return row

    def own(self, media_id, title):
        item = Item.objects.create(
            media_id=str(media_id),
            source=Sources.TMDB.value,
            media_type=MediaTypes.MOVIE.value,
            title=title,
            image="none",
        )
        Movie.objects.create(item=item, user=self.user, status=Status.COMPLETED.value)

    def test_the_only_title_of_that_name_is_taken(self):
        self.catalogue.movie(1, "Filme Raro")
        self.catalogue.movie(2, "Filme Raro 2")

        row = self.recognise(self.row("filme raro"))

        self.assertEqual(
            (row.state, row.media_type, row.media_id),
            (STATE.MATCHED, "movie", "1"),
        )
        self.assertEqual((row.matched_title, row.matched_year), ("Filme Raro", 2000))

    def test_two_of_one_name_go_to_review_with_the_candidates(self):
        self.catalogue.movie(1, "Retorno", year=1990)
        self.catalogue.movie(2, "Retorno", year=2020)

        row = self.recognise(self.row("Retorno"))

        self.assertEqual(row.state, STATE.REVIEW)
        self.assertEqual([c["media_id"] for c in row.candidates], ["1", "2"])
        self.assertEqual(row.media_id, "")

    def test_the_year_decides_between_them(self):
        self.catalogue.movie(1, "Retorno", year=1990)
        self.catalogue.movie(2, "Retorno", year=2020)

        row = self.recognise(self.row("Retorno", year=2021))

        self.assertEqual(row.media_id, "2")

    def test_no_title_of_that_name_goes_to_review(self):
        self.catalogue.movie(1, "Outra Coisa Parecida")

        row = self.recognise(self.row("Coisa"))

        self.assertEqual(row.state, STATE.REVIEW)
        self.assertEqual(len(row.candidates), 1)

    def test_at_most_five_candidates(self):
        for number in range(1, 9):
            self.catalogue.movie(number, f"Parte {number} da Saga")

        row = self.recognise(self.row("Saga"))

        self.assertEqual(len(row.candidates), 5)

    def test_a_translated_name_is_found_in_the_language_of_the_service(self):
        self.catalogue.movie(
            7,
            {"en-US": "The Invented Night", "pt-BR": "A Noite Inventada"},
        )

        row = self.recognise(self.row("A Noite Inventada"))

        self.assertEqual((row.state, row.media_id), (STATE.MATCHED, "7"))

    def test_the_original_name_counts(self):
        self.catalogue.movie(7, "Night", original="Noite Original")

        row = self.recognise(self.row("Noite Original"))

        self.assertEqual(row.media_id, "7")

    def test_the_library_wins_over_the_search(self):
        self.catalogue.movie(1, "Retorno", year=1990)
        self.catalogue.movie(2, "Retorno", year=2020)
        self.own(2, "Retorno")

        row = self.recognise(self.row("Retorno"))

        self.assertEqual(row.media_id, "2")
        self.assertNotIn("search/movie", [path for path, _ in self.catalogue.asked])

    def test_the_library_of_another_year_is_not_taken(self):
        self.catalogue.movie(1, "Retorno", year=1990)
        self.catalogue.movie(2, "Retorno", year=2020)
        self.own(1, "Retorno")

        row = self.recognise(self.row("Retorno", year=2020))

        self.assertEqual(row.media_id, "2")

    def test_an_answer_given_before_is_used_with_no_search(self):
        self.row(
            "Retorno",
            state=STATE.MATCHED,
            media_type="movie",
            source="tmdb",
            media_id="9",
            external_id="80",
        )

        row = self.recognise(self.row("Retorno"))

        self.assertEqual((row.state, row.media_id), (STATE.MATCHED, "9"))
        self.assertEqual(self.catalogue.asked, [])

    def test_an_ignored_name_stays_ignored(self):
        self.row("Retorno", state=STATE.IGNORED, kind=KIND.UNKNOWN)

        row = self.recognise(self.row("Retorno"))

        self.assertEqual(row.state, STATE.IGNORED)

    def test_answers_are_not_shared_between_users(self):
        self.catalogue.movie(1, "Retorno")
        self.row(
            "Retorno",
            user=self.other,
            state=STATE.MATCHED,
            media_type="movie",
            source="tmdb",
            media_id="9",
        )

        row = self.recognise(self.row("Retorno"))

        self.assertEqual(row.media_id, "1")

    def test_unknown_kind_is_tried_as_a_movie_with_the_full_name(self):
        self.catalogue.movie(3, "Espelho: Caminhos")

        row = self.recognise(self.row("Espelho: Caminhos", KIND.UNKNOWN))

        self.assertEqual((row.media_type, row.media_id), ("movie", "3"))

    def test_unknown_kind_is_then_tried_as_an_episode(self):
        self.catalogue.show(4, "Espelho", {1: ["Caminhos", "Outro"]})

        row = self.recognise(self.row("Espelho: Caminhos", KIND.UNKNOWN))

        self.assertEqual((row.media_type, row.media_id), ("tv", "4"))

    def test_a_series_without_that_episode_is_not_guessed(self):
        self.catalogue.show(4, "Espelho", {1: ["Outro"]})

        row = self.recognise(self.row("Espelho: Caminhos", KIND.UNKNOWN))

        self.assertEqual(row.state, STATE.REVIEW)


class EpisodeTests(StreamingTestCase):
    def setUp(self):
        super().setUp()
        self.catalogue.show(
            1,
            "Escuro",
            {
                0: ["Bastidores"],
                1: [
                    {"en-US": "Secrets", "pt-BR": "Segredos"},
                    {"en-US": "Lies", "pt-BR": "Mentiras"},
                ],
                2: [
                    {"en-US": "Beginnings", "pt-BR": "Começos e fins"},
                    "Mentiras",
                ],
            },
        )

    def find(self, **more):
        found = matching.find_episode("1", "pt-BR", **more)
        return found and (found["season"], found["number"])

    def test_by_number_when_the_season_has_the_same_size(self):
        self.assertEqual(self.find(season=2, episode=1, season_size=2), (2, 1))

    def test_a_season_split_differently_is_not_guessed(self):
        self.assertIsNone(self.find(season=2, episode=1, season_size=8))
        self.assertIsNone(self.find(season=2, episode=1))

    def test_the_name_comes_before_the_number(self):
        found = self.find(
            season=2, episode=1, season_size=2, episode_names=["Segredos"]
        )

        self.assertEqual(found, (1, 1))

    def test_the_number_picks_among_two_of_one_name(self):
        both = {"episode_names": ["Mentiras"], "episode": 2, "season_size": 2}

        self.assertEqual(self.find(season=2, **both), (2, 2))
        self.assertIsNone(self.find(season=0, **both))

    def test_a_number_that_does_not_exist_falls_to_the_name(self):
        found = self.find(season=5, episode=9, episode_names=["Segredos"])

        self.assertEqual(found, (1, 1))

    def test_by_name_in_the_season_of_the_label(self):
        for label in ("Temporada 2", "Parte 2", "Season 2"):
            found = self.find(season_name=label, episode_names=["Mentiras"])

            self.assertEqual(found, (2, 2), label)

    def test_by_name_in_every_season_when_the_label_does_not_help(self):
        found = self.find(season_name="Temporada 1", episode_names=["Começos e fins"])

        self.assertEqual(found, (2, 1))

    def test_two_episodes_of_one_name_are_not_guessed(self):
        self.assertIsNone(self.find(episode_names=["Mentiras"]))

    def test_the_name_in_english(self):
        self.assertEqual(self.find(episode_names=["Secrets"]), (1, 1))

    def test_a_special(self):
        self.assertEqual(self.find(episode_names=["Bastidores"]), (0, 1))

    def test_a_name_that_is_only_a_number(self):
        found = self.find(season_name="Temporada 2", episode_names=["Episódio 2"])

        self.assertEqual(found, (2, 2))

    def test_a_number_without_a_season_is_not_guessed(self):
        self.assertIsNone(self.find(episode_names=["Episódio 2"]))

    def test_a_number_beyond_the_season_is_not_found(self):
        found = self.find(season_name="Temporada 1", episode_names=["Capítulo 9"])

        self.assertIsNone(found)


class AnimeTests(StreamingTestCase):
    def test_tmdb_numbering_comes_first(self):
        self.catalogue.mapping = {
            "tmdb_show:1:s2": {"mal:500": {"1-12": "1-12"}},
            "tvdb_show:9:s2": {"mal:600": {}},
        }

        self.assertEqual(matching.anime_episode("1", 9, 2, 3), ("500", 3))

    def test_one_season_split_in_two_entries(self):
        self.catalogue.mapping = {
            "tmdb_show:1:s1": {
                "mal:500": {"1-12": "1-12"},
                "mal:501": {"13-24": "1-12"},
            },
        }

        self.assertEqual(matching.anime_episode("1", None, 1, 15), ("501", 3))

    def test_tvdb_numbering_is_the_fallback(self):
        self.catalogue.mapping = {"tvdb_show:9:s1": {"mal:600": {}}}

        self.assertEqual(matching.anime_episode("1", 9, 1, 4), ("600", 4))

    def test_what_is_not_mapped_is_not_an_anime(self):
        self.assertIsNone(matching.anime_episode("1", 9, 1, 4))
        self.assertIsNone(matching.anime_movie("1"))

    def test_a_movie(self):
        self.catalogue.mapping = {"tmdb_movie:8": {"mal:700": {"1": "1"}}}

        self.assertEqual(matching.anime_movie("8"), "700")
