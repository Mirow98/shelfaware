"""The score calculated from what is under a title, when none was given (spec 0030).

A season takes the average of the scores of its episodes; a series, of its
seasons, each with the score given or its average. An anime is an entry per
season, so its episodes are enough. Specials stay out. Worked out when read,
with the same two queries however many titles there are.
"""

from decimal import ROUND_HALF_UP, Decimal
from typing import NamedTuple

from app.models import MediaTypes, Season
from shelfaware.models import EpisodeNote

EPISODES = "episodes"
SEASONS = "seasons"


class Average(NamedTuple):
    """A calculated score, and of how many of what."""

    score: Decimal
    count: int
    of: str


def mean(scores):
    """Return the average of scores to one decimal, None of none."""
    if not scores:
        return None
    return (sum(scores) / len(scores)).quantize(Decimal("0.1"), ROUND_HALF_UP)


def _notes(user, media_type, item_ids):
    """Return the scored episodes of the user, specials out."""
    notes = EpisodeNote.objects.filter(
        user=user,
        item__media_type=media_type,
        score__isnull=False,
        number__isnull=False,
    ).exclude(season=0)
    if item_ids is not None:
        notes = notes.filter(item_id__in=item_ids)
    return notes.values_list("item_id", "season", "score")


def episodes(user, media_type, item_ids=None):
    """Return the average of the episodes, by (item id, season)."""
    scores = {}
    for item_id, season, score in _notes(user, media_type, item_ids):
        scores.setdefault((item_id, season), []).append(score)
    return {key: Average(mean(found), len(found), EPISODES) for key, found in scores.items()}


def _of_series(user, item_ids):
    """Return the average of the seasons of each series, by item id."""
    seasons = {
        key: average.score
        for key, average in episodes(user, MediaTypes.TV.value, item_ids).items()
    }
    given = Season.objects.filter(
        user=user,
        score__isnull=False,
        item__season_number__gt=0,
    )
    if item_ids is not None:
        given = given.filter(related_tv__item_id__in=item_ids)
    # Of repeated entries of a series, the newest one, which comes last, wins.
    for item_id, number, score in given.order_by("created_at", "id").values_list(
        "related_tv__item_id",
        "item__season_number",
        "score",
    ):
        seasons[item_id, number] = score
    scores = {}
    for (item_id, _), score in seasons.items():
        scores.setdefault(item_id, []).append(score)
    return {item_id: Average(mean(found), len(found), SEASONS) for item_id, found in scores.items()}


def under(user, media_type, item_ids=None):
    """Return the calculated score of each title of a type that has one.

    Whether or not the user gave the title a score of its own.
    """
    if media_type == MediaTypes.TV.value:
        return _of_series(user, item_ids)
    if media_type == MediaTypes.ANIME.value:
        return {
            item_id: average
            for (item_id, _), average in episodes(user, media_type, item_ids).items()
        }
    return {}
