"""The lyrics of a track: fetched when first opened, kept, and the user's own."""

from datetime import timedelta

import requests
from django.utils import timezone

from app.providers.services import ProviderAPIError
from shelfaware import patience
from shelfaware.models import TrackExtra
from shelfaware.music import lrc, lrclib, shelf

# Somebody may have written them since.
ASK_AGAIN = timedelta(days=30)


def _wanted(track):
    """Tell whether LRCLIB has to be asked."""
    if not track.lyrics_state or not track.lyrics_checked_at:
        return True
    return (
        track.lyrics_state == "none"
        and timezone.now() - track.lyrics_checked_at > ASK_AGAIN
    )


def _fetch(track):
    credited = shelf.credits_of(track_id=track.id).get(track.id, ())
    try:
        state, text, timed = patience.ask(
            lrclib.PROVIDER,
            lrclib.find,
            track.title,
            "".join(name + joined for _, name, joined in credited),
            credited[0][1] if credited else "",
            track.album.title if track.album else "",
            round(track.length_ms / 1000) if track.length_ms else None,
        )
    except (ProviderAPIError, requests.RequestException):
        if track.lyrics:
            # Fetched before their times were kept: the words are still good.
            return
        raise
    if state == "none" and track.lyrics:
        state, text, timed = "found", track.lyrics, ""
    track.lyrics_state, track.lyrics, track.timed_lyrics = state, text, timed
    track.lyrics_checked_at = timezone.now()
    track.save(
        update_fields=["lyrics_state", "lyrics", "timed_lyrics", "lyrics_checked_at"],
    )


def of(user, track):
    """Return what the user reads: their own words, or else the fetched ones.

    `source` is what there is to edit: with the time of each line, when it has one.
    """
    extra = TrackExtra.objects.filter(user=user, track=track).first()
    if extra and extra.lyrics:
        return {
            "state": "found",
            "text": lrc.plain(extra.lyrics),
            "source": extra.lyrics,
            "lines": lrc.lines(extra.lyrics),
            "own": True,
        }
    if _wanted(track):
        _fetch(track)
    return {
        "state": track.lyrics_state,
        "text": track.lyrics,
        "source": track.timed_lyrics or track.lyrics,
        "lines": lrc.lines(track.timed_lyrics),
        "own": False,
    }
