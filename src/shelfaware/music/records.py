"""What a user records about music, and how to take it back.

The song holds the record: status, dates, score, note, heart and tags. Of an
album there is only the heart and the edition to list.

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
from shelfaware.actions import NOT_GIVEN, UNDO_SECONDS, QuickActionError
from shelfaware.models import (
    AlbumEntry,
    MusicAlbum,
    MusicTrack,
    Tag,
    TrackEntry,
    TrackExtra,
    TrackHearing,
    TrackTag,
)
from shelfaware.text import fold

UNDO_SALT = "shelfaware.music-undo"
TO_HEAR = Status.PLANNING.value
HEARD = Status.COMPLETED.value
# A song takes minutes: nobody pauses or drops one.
STATUSES = (TO_HEAR, HEARD)
ALBUM_FIELDS = ("favorite", "edition")
TRACK_FIELDS = ("status", "score", "note", "favorite")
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
    if values.get("score") is not None:
        values["score"] = Decimal(values["score"])
    for name in DATE_FIELDS:
        values[name] = datetime.fromisoformat(values[name])
    return values


def _refuse():
    reason = "not_available"
    raise QuickActionError(reason)


# --- What there is, before and after ------------------------------------------


def _album_state(user, album):
    entry = AlbumEntry.objects.filter(user=user, album=album).first()
    return _fields(entry, ALBUM_FIELDS) if entry else None


def _track_states(user, tracks):
    """Return what is recorded of each of these tracks, by ID."""
    ids = [track.id for track in tracks]
    tags = {}
    tagged = TrackTag.objects.filter(tag__user=user, track_id__in=ids)
    for track_id, name in tagged.order_by("tag__key").values_list(
        "track_id",
        "tag__name",
    ):
        tags.setdefault(track_id, []).append(name)
    found = dict.fromkeys(ids)
    entries = TrackEntry.objects.filter(user=user, track_id__in=ids)
    for entry in entries.prefetch_related("hearings"):
        found[entry.track_id] = {
            "entry": _fields(entry, TRACK_FIELDS),
            "hearings": sorted(
                [one.id, _written(one.heard_at), _written(one.created_at)]
                for one in entry.hearings.all()
            ),
            "tags": tags.get(entry.track_id, []),
        }
    return found


def _token(user, kind, before, after):
    change = {"user": user.id, "kind": kind, "before": before, "after": after}
    return signing.dumps(change, salt=UNDO_SALT, compress=True)


def _undoable(user, tracks, act):
    """Run a change to these tracks and return the token that reverses it."""
    before = _track_states(user, tracks)
    act()
    after = _track_states(user, tracks)
    changed = [key for key in before if before[key] != after[key]]
    return _token(
        user,
        "tracks",
        [[key, before[key]] for key in changed],
        [[key, after[key]] for key in changed],
    )


# --- Tags -----------------------------------------------------------------------


def _set_tags(user, track, names):
    """Make these the tags of a song; the tags are the user's usual ones."""
    wanted = {}
    for name in names:
        clean = " ".join(name.split())
        if clean:
            wanted.setdefault(fold(clean), clean)
    tags = [
        Tag.objects.get_or_create(user=user, key=key, defaults={"name": name})[0]
        for key, name in wanted.items()
    ]
    TrackTag.objects.filter(tag__user=user, track=track).exclude(tag__in=tags).delete()
    for tag in tags:
        TrackTag.objects.get_or_create(tag=tag, track=track)
    _drop_unused_tags(user)


def _drop_unused_tags(user):
    Tag.objects.filter(
        user=user,
        tagged__isnull=True,
        track_tags__isnull=True,
    ).delete()


# --- Songs ----------------------------------------------------------------------


@transaction.atomic
def hear(user, tracks, date=NOT_GIVEN):
    """Record that these songs were heard, now unless a date is told.

    Return the undo token. None is a day nobody knows.
    """
    now = timezone.now()
    heard_at = _now() if date is NOT_GIVEN else date

    def act():
        for track in tracks:
            entry, created = TrackEntry.objects.get_or_create(
                user=user,
                track=track,
                defaults={"status": HEARD, "created_at": now, "changed_at": now},
            )
            if not created:
                entry.status = HEARD
                entry.changed_at = now
                entry.save(update_fields=["status", "changed_at"])
            entry.hearings.create(heard_at=heard_at, created_at=now)

    return _undoable(user, tracks, act)


@transaction.atomic
def want(user, tracks):
    """Put these songs in the library, to hear; the ones there do not change.

    Return the undo token, None when they all were.
    """
    there = TrackEntry.objects.filter(user=user, track__in=tracks)
    mine = set(there.values_list("track_id", flat=True))
    missing = [track for track in tracks if track.id not in mine]
    if not missing:
        return None
    now = timezone.now()

    def act():
        TrackEntry.objects.bulk_create(
            TrackEntry(
                user=user,
                track=track,
                status=TO_HEAR,
                created_at=now,
                changed_at=now,
            )
            for track in missing
        )

    return _undoable(user, missing, act)


@transaction.atomic
def change_track(user, track, data):
    """Apply the fields that came in the request to a song.

    A score or a heart puts it in the library as heard, on no known day. The rest
    is said only of a song that is there.
    """
    entry = TrackEntry.objects.filter(user=user, track=track).first()
    scored = data.get("score") is not None
    if not entry and not (scored or data.get("favorite") or data.get("status")):
        _refuse()

    def act():
        one = entry or TrackEntry(user=user, track=track, status=HEARD)
        for name in ("status", "note", "favorite"):
            if name in data:
                setattr(one, name, data[name])
        if "score" in data:
            one.score = _decimal(data["score"])
        if scored and "status" not in data:
            one.status = HEARD
        one.changed_at = timezone.now()
        one.save()
        if "tags" in data:
            _set_tags(user, track, data["tags"])

    return _undoable(user, [track], act)


@transaction.atomic
def remove_track(user, track):
    """Take a song out of the library, with everything that was said of it."""
    entry = TrackEntry.objects.filter(user=user, track=track).first()
    if not entry:
        _refuse()

    def act():
        entry.delete()
        TrackTag.objects.filter(tag__user=user, track=track).delete()
        _drop_unused_tags(user)

    return _undoable(user, [track], act)


def hearing_of(user, hearing_id):
    """Return one time a song was heard, None when it is not theirs."""
    found = TrackHearing.objects.filter(pk=hearing_id, entry__user=user)
    return found.select_related("entry__track").first()


def last_hearing(user, track):
    """Return the ID of the hearing recorded last."""
    found = TrackHearing.objects.filter(entry__user=user, entry__track=track)
    return found.order_by("-id").values_list("id", flat=True).first()


def not_heard(user, tracks):
    """Return the ones of these songs that were not heard yet."""
    heard = set(
        TrackEntry.objects.filter(
            user=user,
            track__in=tracks,
            status=HEARD,
        ).values_list("track_id", flat=True),
    )
    return [track for track in tracks if track.id not in heard]


@transaction.atomic
def move_hearing(user, hearing, date):
    """Change the day of a hearing; None is a day nobody knows."""

    def act():
        hearing.heard_at = date
        hearing.save(update_fields=["heard_at"])

    return _undoable(user, [hearing.entry.track], act)


@transaction.atomic
def remove_hearing(user, hearing):
    """Delete one time a song was heard. It stays heard, even if it was the last."""
    return _undoable(user, [hearing.entry.track], hearing.delete)


@transaction.atomic
def set_extra(user, track, **fields):
    """Keep the user's own lyrics or video of a track; blank takes it away."""
    extra = TrackExtra.objects.filter(user=user, track=track).first()
    extra = extra or TrackExtra(user=user, track=track)
    if fields.get("youtube_id", extra.youtube_id) != extra.youtube_id:
        # How late the lines come is of the video that was there.
        extra.lyrics_shift = 0
    for name, value in fields.items():
        setattr(extra, name, value)
    if extra.lyrics or extra.youtube_id:
        extra.save()
    elif extra.pk:
        extra.delete()


def shift_lyrics(user, track, shift):
    """Move the lines of the lyrics in the video linked. Tell whether there is one."""
    linked = TrackExtra.objects.filter(user=user, track=track).exclude(youtube_id="")
    return bool(linked.update(lyrics_shift=shift))


# --- Albums ---------------------------------------------------------------------


@transaction.atomic
def change_album(user, album, data):
    """Heart an album or choose its edition. Return the undo token."""
    before = _album_state(user, album)
    entry = AlbumEntry.objects.filter(user=user, album=album).first()
    entry = entry or AlbumEntry(user=user, album=album)
    for name in ALBUM_FIELDS:
        if name in data:
            setattr(entry, name, data[name])
    if entry.favorite or entry.edition:
        entry.changed_at = timezone.now()
        entry.save()
    elif entry.pk:
        entry.delete()
    after = _album_state(user, album)
    return _token(user, "album", [[album.id, before]], [[album.id, after]])


# --- Undo -----------------------------------------------------------------------


def _restore_album(user, album, state):
    if state is None:
        AlbumEntry.objects.filter(user=user, album=album).delete()
    else:
        AlbumEntry.objects.update_or_create(
            user=user,
            album=album,
            defaults=_restored(state),
        )


def _restore_track(user, track, state):
    if state is None:
        TrackEntry.objects.filter(user=user, track=track).delete()
        _set_tags(user, track, [])
        return
    entry, _ = TrackEntry.objects.update_or_create(
        user=user,
        track=track,
        defaults=_restored(state["entry"]),
    )
    entry.hearings.exclude(id__in=[one[0] for one in state["hearings"]]).delete()
    for hearing_id, heard_at, created_at in state["hearings"]:
        TrackHearing.objects.update_or_create(
            id=hearing_id,
            defaults={
                "entry": entry,
                "heard_at": heard_at and datetime.fromisoformat(heard_at),
                "created_at": datetime.fromisoformat(created_at),
            },
        )
    _set_tags(user, track, state["tags"])


@transaction.atomic
def undo(user, token):
    """Reverse a change, only if nothing changed since."""
    try:
        change = signing.loads(token, salt=UNDO_SALT, max_age=UNDO_SECONDS)
    except signing.BadSignature as error:
        reason = "expired"
        raise QuickActionError(reason) from error

    model, restore = {
        "album": (MusicAlbum, _restore_album),
        "tracks": (MusicTrack, _restore_track),
    }[change["kind"]]
    after = dict(change["after"])
    records = list(model.objects.filter(pk__in=after))
    now = (
        {one.id: _album_state(user, one) for one in records}
        if model is MusicAlbum
        else _track_states(user, records)
    )
    if change["user"] != user.id or now != after:
        reason = "changed"
        raise QuickActionError(reason)
    before = dict(change["before"])
    for record in records:
        restore(user, record, before[record.id])
