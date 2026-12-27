"""The lyrics of a track: fetched when first opened, kept, and the user's own."""

from datetime import timedelta

from django.utils import timezone

from shelfaware import patience
from shelfaware.models import TrackExtra
from shelfaware.music import lrclib, shelf

# Somebody may have written them since.
ASK_AGAIN = timedelta(days=30)


def _wanted(track):
    """Tell whether LRCLIB has to be asked."""
    if not track.lyrics_state:
        return True
    return (
        track.lyrics_state == "none"
        and timezone.now() - track.lyrics_checked_at > ASK_AGAIN
    )


def original(track):
    """Return (state, text) of what everybody sees, fetching it the first time."""
    if _wanted(track):
        credited = shelf.credits_of(track_id=track.id).get(track.id, ())
        state, text = patience.ask(
            lrclib.PROVIDER,
            lrclib.find,
            track.title,
            "".join(name + joined for _, name, joined in credited),
            credited[0][1] if credited else "",
            track.album.title if track.album else "",
            round(track.length_ms / 1000) if track.length_ms else None,
        )
        track.lyrics_state, track.lyrics = state, text
        track.lyrics_checked_at = timezone.now()
        track.save(update_fields=["lyrics_state", "lyrics", "lyrics_checked_at"])
    return track.lyrics_state, track.lyrics


def of(user, track):
    """Return what the user reads: their own words, or else the fetched ones."""
    extra = TrackExtra.objects.filter(user=user, track=track).first()
    if extra and extra.lyrics:
        return {"state": "found", "text": extra.lyrics, "own": True}
    state, text = original(track)
    return {"state": state, "text": text, "own": False}
