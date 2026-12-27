"""Colours of album covers, read in the background (see tasks.py)."""

import time

from django.db.models import Q
from django.utils import timezone

from shelfaware.covers import RETRY_AFTER, colors_of
from shelfaware.models import MusicAlbum


def small(url):
    """Ask the archive for a thumbnail: the colours do not need more."""
    return url.removesuffix("front-500") + "front-250" if url else url


def compute_pending(seconds):
    """Read the covers of the albums that have a page or a card."""
    end = time.monotonic() + seconds
    seen = Q(checked_at__isnull=False) | Q(home_tracks__entries__isnull=False)
    pending = (
        MusicAlbum.objects.filter(seen)
        .exclude(image="")
        .filter(
            Q(colors_checked_at__isnull=True)
            | Q(background="", colors_checked_at__lt=timezone.now() - RETRY_AFTER),
        )
        .distinct()
    )
    for album in pending:
        if time.monotonic() >= end:
            break
        album.background, album.accent, album.text = colors_of(small(album.image))
        album.colors_checked_at = timezone.now()
        album.save(
            update_fields=["background", "accent", "text", "colors_checked_at"],
        )
