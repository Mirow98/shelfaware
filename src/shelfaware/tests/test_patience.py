from concurrent.futures import ThreadPoolExecutor
from threading import Event
from unittest.mock import Mock, patch

import requests
from django.core.cache import cache
from django.test import SimpleTestCase

from shelfaware import igdb_series, patience


class PatienceTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def test_the_answer_comes_back(self):
        self.assertEqual(patience.ask("a", max, 1, 2), 2)

    def test_a_slow_provider_is_left_alone_until_it_answers(self):
        free = Event()
        pool = ThreadPoolExecutor(max_workers=2)
        self.enterContext(patch.object(patience, "_pool", pool))

        def slow():
            free.wait(10)
            cache.set("late", "answer")
            return "answer"

        other = Mock(return_value=1)
        with patch.object(patience, "SECONDS", 0.05):
            with self.assertRaises(patience.NoAnswerError):
                patience.ask("a", slow)
            with self.assertRaises(patience.NoAnswerError):
                patience.ask("a", other)
        other.assert_not_called()
        # Another provider is asked as always.
        self.assertEqual(patience.ask("b", other), 1)

        free.set()
        pool.shutdown(wait=True)

        self.assertEqual(cache.get("late"), "answer")
        self.assertIsNone(cache.get("shelfaware_no_answer_a"))

    def test_without_a_connection_it_is_left_alone(self):
        for error in (requests.ConnectionError, requests.Timeout):
            with self.subTest(error):
                cache.clear()
                with self.assertRaises(error):
                    patience.ask("a", Mock(side_effect=error))
                with self.assertRaises(patience.NoAnswerError):
                    patience.ask("a", Mock())

    def test_a_refusal_is_about_that_title_only(self):
        with self.assertRaises(requests.HTTPError):
            patience.ask("a", Mock(side_effect=requests.HTTPError))

        self.assertEqual(patience.ask("a", max, 1, 2), 2)

    def test_a_background_task_asks_igdb_all_the_same(self):
        cache.set("shelfaware_no_answer_igdb", value=True)
        with patch("shelfaware.igdb_series._query", return_value=[]) as query:
            self.assertIsNone(igdb_series.series_of("1", page=True))
            query.assert_not_called()
            self.assertIsNone(igdb_series.series_of("1"))
            query.assert_called_once()
