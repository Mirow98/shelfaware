"""The scores of the file IMDb publishes (spec 0032)."""

import gzip
import io
import tempfile
from pathlib import Path
from unittest.mock import patch

from django.test import SimpleTestCase, override_settings

from shelfaware import imdb

FILE = (
    "tconst\taverageRating\tnumVotes\n"
    "tt0000001\t8.4\t14615\n"
    "tt0000002\t7.0\t12\n"
    "not a line\n"
)


class Answer(io.BytesIO):
    """Stand for the answer of a download."""

    def raise_for_status(self):
        """Accept it."""

    def iter_content(self, size):
        """Return it in pieces."""
        yield from iter(lambda: self.read(size), b"")


class ImdbTests(SimpleTestCase):
    """The file is downloaded once a day and read by id."""

    def setUp(self):
        """Keep the scores in a folder of the test."""
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        settings = override_settings(
            SHELFAWARE_IMDB_FILE=self.folder / "scores.sqlite3",
        )
        settings.enable()
        self.addCleanup(settings.disable)

    def fetch(self, text=FILE, fewest=2):
        """Download a file with this text; return (done, times asked)."""
        answer = Answer(gzip.compress(text.encode()))
        with (
            patch.object(imdb, "FEWEST", fewest),
            patch("shelfaware.imdb.requests.get", return_value=answer) as get,
        ):
            return imdb.fetch(), get.call_count

    def test_scores_by_id(self):
        """The header and what is not a score are left out."""
        self.assertIsNone(imdb.of("tt0000001"))

        self.assertEqual(self.fetch(), (True, 1))

        self.assertEqual(imdb.of("tt0000001"), (8.4, 14615))
        self.assertIsNone(imdb.of("tt0000009"))
        self.assertIsNone(imdb.of("../etc"))
        self.assertIsNone(imdb.of(None))
        self.assertEqual(list(self.folder.iterdir()), [self.folder / "scores.sqlite3"])

    def test_once_a_day(self):
        """What is fresh is not asked again."""
        self.fetch()

        self.assertEqual(self.fetch(), (False, 0))

    def test_what_is_not_the_file_replaces_nothing(self):
        """A short answer keeps the scores there were."""
        self.fetch()
        with patch.object(imdb, "FRESH_SECONDS", 0):
            done, _ = self.fetch("tconst\taverageRating\tnumVotes\n")

        self.assertFalse(done)
        self.assertEqual(imdb.of("tt0000002"), (7.0, 12))
