"""What a user records about music, and how to take it back.

Each action is one transaction over the user's own records. The ones that can be
undone return a token holding what was there before and what was left there: the
undo goes ahead only while nothing changed since.
"""

from datetime import datetime
from decimal import Decimal

from django.core import signing
from django.db import transaction
from django.utils import timezone

from app.models import Status
from shelfaware import states
from shelfaware.actions import NOT_GIVEN, UNDO_SECONDS, QuickActionError
from shelfaware.models import (
    AlbumEntry,
    AlbumHearing,
    AlbumTag,
    MusicAlbum,
    MusicTrack,
    Tag,
    TrackEntry,
    TrackExtra,
)
from shelfaware.text import fold

UNDO_SALT = "shelfaware.music-undo"
COMPLETED = Status.COMPLETED.value
# The statuses of the other media, "Owned" among them.
STATUSES = states.SHOWN
ENTRY_FIELDS = ("status", "score", "note", "favorite", "edition")
TRACK_FIELDS = ("score", "favorite", "kept")
DATE_FIELDS = ("created_at", "changed_at")


def _now():
    return timezone.now().replace(second=0, microsecond=0)


def _decimal(score):
    return None if score is None else Decimal(str(score))


def _written(value):
    """Return a value as it goes in a token."""
    if isinstance(value, Decimal):
        # 8 and 8.0 are the same score.
        return f"{value:.1f}"
    if isinstance(value, datetime):
        return value.isoformat()
    return value


def _fields(record, names):
    return {name: _written(getattr(record, name)) for name in (*names, *DATE_FIELDS)}


def _restored(saved):
    """Return the fields of a token as the database takes them."""
    values = dict(saved)
    if values["score"] is not None:
        values["score"] = Decimal(values["score"])
    for name in DATE_FIELDS:
        values[name] = datetime.fromisoformat(values[name])
    return values


def _tags(user, album):
    tagged = AlbumTag.objects.filter(tag__user=user, album=album)
    return sorted(tagged.values_list("tag__name", flat=True))


def _album_state(user, album):
    entry = AlbumEntry.objects.filter(user=user, album=album).first()
    if not entry:
        return None
    return {
        "entry": _fields(entry, ENTRY_FIELDS),
        "hearings": [
            [one.id, _written(one.heard_at), _written(one.created_at)]
            for one in entry.hearings.order_by("id")
        ],
        "tags": _tags(user, album),
    }


def _track_state(user, track):
    entry = TrackEntry.objects.filter(user=user, track=track).first()
    return _fields(entry, TRACK_FIELDS) if entry else None


def _set_tags(user, album, names):
    """Make these the tags of an album; the tags are the user's usual ones."""
    wanted = {}
    for name in names:
        clean = " ".join(name.split())
        if clean:
            wanted.setdefault(fold(clean), clean)
    tags = [
        Tag.objects.get_or_create(user=user, key=key, defaults={"name": name})[0]
        for key, name in wanted.items()
    ]
    AlbumTag.objects.filter(tag__user=user, album=album).exclude(tag__in=tags).delete()
    for tag in tags:
        AlbumTag.objects.get_or_create(tag=tag, album=album)
    _drop_unused_tags(user)


def _drop_unused_tags(user):
    Tag.objects.filter(
        user=user,
        tagged__isnull=True,
        album_tags__isnull=True,
    ).delete()


def _token(user, kind, record_id, before, after):
    change = {
        "user": user.id,
        "kind": kind,
        "id": record_id,
        "before": before,
        "after": after,
    }
    return signing.dumps(change, salt=UNDO_SALT, compress=True)


def _undoable(user, album, act):
    """Run a change to an album and return the token that reverses it."""
    before = _album_state(user, album)
    act()
    return _token(user, "album", album.id, before, _album_state(user, album))


def entry_of(user, album):
    """Return the user's record of an album, or raise QuickActionError."""
    entry = AlbumEntry.objects.filter(user=user, album=album).first()
    if not entry:
        reason = "not_available"
        raise QuickActionError(reason)
    return entry


@transaction.atomic
def add_album(user, album, status, *, score=None, date=NOT_GIVEN):
    """Put an album in the library. Return the undo token, None if already there."""
    if AlbumEntry.objects.filter(user=user, album=album).exists():
        return None

    def act():
        entry = AlbumEntry.objects.create(
            user=user,
            album=album,
            status=status,
            score=_decimal(score),
        )
        if status == COMPLETED:
            entry.hearings.create(heard_at=_now() if date is NOT_GIVEN else date)

    return _undoable(user, album, act)


@transaction.atomic
def change_album(user, album, data):
    """Apply the fields that came in the request to an album of the library."""
    entry = entry_of(user, album)

    def act():
        completing = data.get("status") == COMPLETED and entry.status != COMPLETED
        for name in ("status", "note", "favorite", "edition"):
            if name in data:
                setattr(entry, name, data[name])
        if "score" in data:
            entry.score = _decimal(data["score"])
        entry.changed_at = timezone.now()
        entry.save()
        if completing:
            date = data.get("date", NOT_GIVEN)
            entry.hearings.create(heard_at=_now() if date is NOT_GIVEN else date)
        if "tags" in data:
            _set_tags(user, album, data["tags"])

    return _undoable(user, album, act)


@transaction.atomic
def hear_again(user, album, date=NOT_GIVEN):
    """Record another time a heard album was heard."""
    entry = entry_of(user, album)
    if entry.status != COMPLETED:
        reason = "not_available"
        raise QuickActionError(reason)

    def act():
        entry.hearings.create(heard_at=_now() if date is NOT_GIVEN else date)
        entry.changed_at = timezone.now()
        entry.save(update_fields=["changed_at"])

    return _undoable(user, album, act)


@transaction.atomic
def remove_hearing(user, hearing_id):
    """Delete one time an album was heard. Return the album, None if not theirs."""
    hearing = AlbumHearing.objects.filter(pk=hearing_id, entry__user=user).first()
    if not hearing:
        return None
    album = hearing.entry.album
    hearing.delete()
    return album


@transaction.atomic
def remove_album(user, album):
    """Take an album out of the library.

    What was said of its tracks stays: a scored or kept song does not leave.
    """
    entry_of(user, album).delete()
    AlbumTag.objects.filter(tag__user=user, album=album).delete()
    _drop_unused_tags(user)


@transaction.atomic
def change_track(user, track, data):
    """Score, heart or keep a track, or take that back. Return the undo token."""
    before = _track_state(user, track)
    entry = TrackEntry.objects.filter(user=user, track=track).first()
    entry = entry or TrackEntry(user=user, track=track)
    for name in ("favorite", "kept"):
        if name in data:
            setattr(entry, name, data[name])
    if "score" in data:
        entry.score = _decimal(data["score"])
    if entry.score is None and not entry.favorite and not entry.kept:
        if entry.pk:
            entry.delete()
    else:
        entry.changed_at = timezone.now()
        entry.save()
    return _token(user, "track", track.id, before, _track_state(user, track))


@transaction.atomic
def set_extra(user, track, **fields):
    """Keep the user's own lyrics or video of a track; blank takes it away."""
    extra = TrackExtra.objects.filter(user=user, track=track).first()
    extra = extra or TrackExtra(user=user, track=track)
    for name, value in fields.items():
        setattr(extra, name, value)
    if extra.lyrics or extra.youtube_id:
        extra.save()
    elif extra.pk:
        extra.delete()


def _restore_album(user, album, state):
    entry = AlbumEntry.objects.filter(user=user, album=album).first()
    if state is None:
        if entry:
            remove_album(user, album)
        return
    entry = entry or AlbumEntry(user=user, album=album)
    for name, value in _restored(state["entry"]).items():
        setattr(entry, name, value)
    entry.save()
    entry.hearings.exclude(id__in=[one[0] for one in state["hearings"]]).delete()
    for hearing_id, heard_at, created_at in state["hearings"]:
        AlbumHearing.objects.update_or_create(
            id=hearing_id,
            defaults={
                "entry": entry,
                "heard_at": heard_at and datetime.fromisoformat(heard_at),
                "created_at": datetime.fromisoformat(created_at),
            },
        )
    _set_tags(user, album, state["tags"])


def _restore_track(user, track, state):
    if state is None:
        TrackEntry.objects.filter(user=user, track=track).delete()
    else:
        TrackEntry.objects.update_or_create(
            user=user,
            track=track,
            defaults=_restored(state),
        )


@transaction.atomic
def undo(user, token):
    """Reverse a change, only if nothing changed since."""
    try:
        change = signing.loads(token, salt=UNDO_SALT, max_age=UNDO_SECONDS)
    except signing.BadSignature as error:
        reason = "expired"
        raise QuickActionError(reason) from error

    if change["kind"] == "album":
        model, state, restore = MusicAlbum, _album_state, _restore_album
    else:
        model, state, restore = MusicTrack, _track_state, _restore_track
    record = model.objects.filter(pk=change["id"]).first()
    if (
        change["user"] != user.id
        or not record
        or state(user, record) != change["after"]
    ):
        reason = "changed"
        raise QuickActionError(reason)
    restore(user, record, change["before"])
