"""What Plex, Jellyfin and Emby report of an anime (spec 0021).

Yamtrack's own step sets the progress to the number of the episode played, which
claims all the episodes before it. This one marks only the episode reported. It
takes the place of `AnimeWebhookMixin._handle_anime` when the app starts, so
Yamtrack's views and processors stay as they are.
"""

import logging
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

import app
from app.models import Anime, Item, MediaTypes, Sources, Status
from shelfaware import anime_marks

logger = logging.getLogger(__name__)


def handle(processor, media_id, episode_number, payload, user):
    """Record a playback event of one episode of an anime."""
    current = processor._get_current_instance(
        Anime,
        media_id,
        Sources.MAL.value,
        MediaTypes.ANIME.value,
        user,
    )
    if processor._is_unplayed(payload):
        if current:
            _take_back(current, episode_number)
        return

    metadata = app.providers.mal.anime(media_id)
    item, _ = Item.objects.get_or_create(
        media_id=media_id,
        source=Sources.MAL.value,
        media_type=MediaTypes.ANIME.value,
        defaults={"title": metadata["title"], "image": metadata["image"]},
    )
    _record(
        item,
        user,
        current,
        episode_number,
        metadata["max_progress"],
        played=processor._is_played(payload),
    )


@transaction.atomic
def _record(item, user, current, number, total, *, played):
    now = timezone.now().replace(second=0, microsecond=0)
    completed = current is not None and current.status == Status.COMPLETED.value
    # Watching a completed anime from the first episode is another time through.
    if current is None or (completed and played and number == 1):
        current = Anime.objects.create(
            item=item,
            user=user,
            progress=0,
            status=Status.IN_PROGRESS.value,
            start_date=now,
        )
    elif not completed and current.status != Status.IN_PROGRESS.value:
        current.status = Status.IN_PROGRESS.value
        current.start_date = now
        current.save()

    if not played or number < 1 or (total and number > total):
        return
    anime_marks.settle(current)
    have = anime_marks.marked_numbers(current)
    if number in have:
        # Services report one playback more than once.
        yesterday = now - timedelta(days=1)
        if current.shelfaware_viewings.filter(
            number=number,
            watched_at__gt=yesterday,
        ).exists():
            return
        anime_marks.add(current, [number], now)
        return
    anime_marks.add(current, [number], now)
    current.progress = len(have) + 1
    if total and current.progress >= total:
        current.status = Status.COMPLETED.value
        current.end_date = now
    current.save()
    logger.info("Marked episode %s of %s", number, item)


@transaction.atomic
def _take_back(current, number):
    """Take back the latest viewing of one episode marked unplayed."""
    anime_marks.settle(current)
    latest = anime_marks.latest_viewing(current, number=number)
    if not latest:
        return
    latest.delete()
    if number in anime_marks.marked_numbers(current):
        return
    current.progress = len(anime_marks.marked_numbers(current))
    current.status = Status.IN_PROGRESS.value
    current.end_date = None
    current.save()
