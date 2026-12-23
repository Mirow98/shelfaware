from datetime import timedelta
from unittest.mock import patch

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from app.models import TV, Episode, Game, Item, MediaTypes, Movie, Season, Status
from shelfaware.models import Favorite, Tag, TaggedItem
from shelfaware.tests.base import LIBRARY_URL, LibraryTestCase


@patch(
    "app.models.providers.services.get_media_metadata", return_value={"max_progress": 0}
)
class FilterAndSortTests(LibraryTestCase):
    """Query string of GET /api/shelfaware/v1/library/."""

    def get(self, **query):
        response = self.client.get(LIBRARY_URL, query)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def titles(self, **query):
        return [entry["title"] for entry in self.get(**query)["results"]]

    def tag(self, entry, *names):
        for name in names:
            tag, _ = Tag.objects.get_or_create(user=self.user, key=name, name=name)
            TaggedItem.objects.create(tag=tag, item=entry.item)

    def test_text_ignores_case_and_accents(self, _):
        self.add(Game, "game", "Pokémon Azul")
        self.add(Movie, "movie", "Matrix")

        self.assertEqual(self.titles(q="POKEMON"), ["Pokémon Azul"])

    def test_any_of_the_statuses(self, _):
        self.add(Movie, "movie", "Visto")
        self.add(Movie, "movie", "Na fila", status=Status.PLANNING)
        self.add(Movie, "movie", "Largado", status=Status.DROPPED)

        found = self.titles(status=["Planning", "Dropped"], sort="title")

        self.assertEqual(found, ["Largado", "Na fila"])

    def test_score_filters(self, _):
        self.add(Movie, "movie", "Sete", score=7)
        self.add(Movie, "movie", "Seis", score=6)
        self.add(Movie, "movie", "Sem nota")

        self.assertEqual(self.titles(min_score=7), ["Sete"])
        self.assertEqual(self.titles(unrated="true"), ["Sem nota"])

    def test_the_latest_entry_of_a_rewatch_is_the_one_filtered(self, _):
        first = self.add(Movie, "movie", "Revisto", score=9)
        Movie.objects.create(
            item=first.item, user=self.user, status=Status.PLANNING.value
        )

        self.assertEqual(self.titles(status="Completed"), [])
        self.assertEqual(self.titles(status="Planning"), ["Revisto"])

    def test_favorites_and_every_chosen_tag(self, _):
        both = self.add(Movie, "movie", "Os dois")
        one = self.add(Movie, "movie", "Um so")
        self.tag(both, "rever", "curta")
        self.tag(one, "rever")
        Favorite.objects.create(user=self.user, item=one.item)

        self.assertEqual(self.titles(tag=["Rever", "curta"]), ["Os dois"])
        self.assertEqual(self.titles(favorite="true"), ["Um so"])

    def test_filters_combine(self, _):
        wanted = self.add(Movie, "movie", "Sim", score=8)
        self.add(Movie, "movie", "Nota baixa", score=3)
        other = self.add(Movie, "movie", "Sem tag", score=9)
        self.tag(wanted, "rever")

        self.assertEqual(self.titles(min_score=7, tag="rever"), ["Sim"])
        self.assertNotIn(other.item.title, self.titles(tag="rever"))

    def test_counts(self, _):
        self.add(Movie, "movie", "Visto")
        self.add(Game, "game", "Jogo", status=Status.PLANNING)

        body = self.get(status="Planning")

        self.assertEqual((body["total"], body["library_total"]), (1, 2))

    def test_sort_by_score_and_finish_date_put_missing_values_last(self, _):
        self.add(Movie, "movie", "Sem", status=Status.PLANNING)
        self.add(Game, "game", "Antigo", days=9, score=5)
        self.add(Movie, "movie", "Novo", days=1, score=8)

        self.assertEqual(self.titles(sort="score"), ["Novo", "Antigo", "Sem"])
        self.assertEqual(self.titles(sort="finished"), ["Novo", "Antigo", "Sem"])
        self.assertEqual(self.titles(sort="added"), ["Novo", "Antigo", "Sem"])
        self.assertEqual(self.titles(sort="title"), ["Antigo", "Novo", "Sem"])

    def test_touched_follows_changes_of_score(self, _):
        first = self.add(Movie, "movie", "Primeiro")
        self.add(Game, "game", "Segundo")
        self.assertEqual(self.titles(sort="touched"), ["Segundo", "Primeiro"])

        first.score = 9
        first.save()

        self.assertEqual(self.titles(sort="touched"), ["Primeiro", "Segundo"])

    def test_touched_and_finished_of_a_series_come_from_episodes(self, _):
        show = self.add_series("Serie")
        self.add(Movie, "movie", "Filme", days=5)
        self.assertEqual(self.titles(sort="touched"), ["Filme", "Serie"])

        Episode.objects.bulk_create(
            [
                Episode(
                    related_season=show,
                    item=self.episode_item(show),
                    end_date=timezone.now() - timedelta(days=1),
                ),
            ],
        )

        self.assertEqual(self.titles(sort="touched"), ["Serie", "Filme"])
        self.assertEqual(self.titles(sort="finished"), ["Serie", "Filme"])

    def test_pages(self, _):
        for number in range(5):
            self.add(Movie, "movie", f"Filme {number}")

        first = self.get(sort="title", limit=2)
        last = self.get(sort="title", limit=2, offset=4)

        self.assertEqual(first["next_offset"], 2)
        self.assertEqual([t["title"] for t in last["results"]], ["Filme 4"])
        self.assertIsNone(last["next_offset"])

    def test_queries_do_not_grow_with_titles(self, _):
        def queries():
            with CaptureQueriesContext(connection) as context:
                self.get(sort="touched", q="o", favorite="false", min_score=1)
            return len(context)

        self.add(Movie, "movie", "Um", score=5)
        self.add(Game, "game", "Jogo", score=5)
        few = queries()
        for number in range(8):
            self.add(Movie, "movie", f"Filme {number}", score=5)
            self.add(Game, "game", f"Jogo {number}", score=5)
        self.assertEqual(queries(), few)

    def test_invalid_values_are_rejected(self, _):
        for query in ("sort=nope", "status=Nope", "min_score=11", "offset=-1"):
            response = self.client.get(f"{LIBRARY_URL}?{query}")
            self.assertEqual(response.status_code, 400, query)

    def add_series(self, title):
        """Put a series with one season in the library, without provider calls."""
        series_item = Item.objects.create(
            media_id="900",
            source="tmdb",
            media_type=MediaTypes.TV.value,
            title=title,
            image="",
        )
        season_item = Item.objects.create(
            media_id="900",
            source="tmdb",
            media_type=MediaTypes.SEASON.value,
            season_number=1,
            title=title,
            image="",
        )
        [show] = TV.objects.bulk_create(
            [TV(item=series_item, user=self.user, status=Status.IN_PROGRESS.value)],
        )
        [season] = Season.objects.bulk_create(
            [
                Season(
                    item=season_item,
                    user=self.user,
                    related_tv=show,
                    status=Status.IN_PROGRESS.value,
                ),
            ],
        )
        return season

    def episode_item(self, season):
        return Item.objects.create(
            media_id=season.item.media_id,
            source="tmdb",
            media_type=MediaTypes.EPISODE.value,
            season_number=1,
            episode_number=1,
            title=season.item.title,
            image="",
        )
