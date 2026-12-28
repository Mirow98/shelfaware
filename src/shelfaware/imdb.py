"""The scores IMDb gives, from the file it publishes every day (spec 0032).

For personal and non-commercial use, with the credit the page shows:
https://developer.imdb.com/non-commercial-datasets/

The whole file is downloaded, so nothing of what is looked at is sent out. It is
kept as a small database of its own beside the main one.
"""

import gzip
import logging
import os
import re
import sqlite3
import tempfile
import time
from pathlib import Path

import requests
from django.conf import settings

logger = logging.getLogger(__name__)

ADDRESS = "https://datasets.imdbws.com/title.ratings.tsv.gz"
SITE = "https://www.imdb.com/title"
ID = re.compile(r"tt\d{5,12}")
# A new file comes out once a day.
FRESH_SECONDS = 60 * 60 * 23
# Fewer than this and what came is not the file.
FEWEST = 100_000
TIMEOUT = 60


def _file():
    default = Path(settings.BASE_DIR) / "db" / "imdb_ratings.sqlite3"
    return Path(getattr(settings, "SHELFAWARE_IMDB_FILE", default))


def of(imdb_id):
    """Return (score, votes) of an IMDb id, or None when there is none."""
    if not (isinstance(imdb_id, str) and ID.fullmatch(imdb_id)) or not _file().exists():
        return None
    connection = sqlite3.connect(f"file:{_file()}?mode=ro", uri=True)
    try:
        return connection.execute(
            "SELECT score, votes FROM rating WHERE id = ?",
            (imdb_id,),
        ).fetchone()
    finally:
        connection.close()


def url(imdb_id):
    """Return the page of a title on IMDb."""
    return f"{SITE}/{imdb_id}/"


def _rows(lines):
    for line in lines:
        parts = line.rstrip("\n").split("\t")
        if len(parts) == 3 and ID.fullmatch(parts[0]):  # noqa: PLR2004
            yield parts[0], float(parts[1]), int(parts[2])


def _build(source, target):
    """Write the database of a downloaded file; return how many scores it has."""
    connection = sqlite3.connect(target)
    try:
        with connection, gzip.open(source, "rt", encoding="utf-8") as lines:
            connection.execute(
                "CREATE TABLE rating (id TEXT PRIMARY KEY, score REAL, votes INTEGER)"
                " WITHOUT ROWID",
            )
            connection.executemany("INSERT INTO rating VALUES (?, ?, ?)", _rows(lines))
        return connection.execute("SELECT count(*) FROM rating").fetchone()[0]
    finally:
        connection.close()


def fetch():
    """Download the scores when those kept are a day old; return if it did."""
    kept = _file()
    if kept.exists() and time.time() - kept.stat().st_mtime < FRESH_SECONDS:
        return False
    # In the same folder, so that taking its place is a single step.
    with tempfile.TemporaryDirectory(dir=kept.parent) as folder:
        source, built = Path(folder) / "ratings.tsv.gz", Path(folder) / "built"
        with requests.get(ADDRESS, stream=True, timeout=TIMEOUT) as response:
            response.raise_for_status()
            with source.open("wb") as out:
                for chunk in response.iter_content(1 << 16):
                    out.write(chunk)
        count = _build(source, built)
        if count < FEWEST:
            logger.warning("IMDb file has only %s scores: the old one stays", count)
            return False
        os.replace(built, kept)
    return True
