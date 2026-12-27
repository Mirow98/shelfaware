"""Give the songs what was said of their albums (spec 0024, part B2)."""

from django.db import migrations

HEARD = "Completed"
TO_HEAR = "Planning"


def convert(apps, schema_editor):
    """Move status, dates, tags and note of each album to its songs.

    The score of an album is not moved: from now on it is the mean of its songs.
    """
    get = apps.get_model
    entries = get("shelfaware", "TrackEntry").objects
    hearings = get("shelfaware", "TrackHearing").objects
    tags = get("shelfaware", "TrackTag").objects
    positions = get("shelfaware", "MusicPosition").objects
    album_hearings = get("shelfaware", "AlbumHearing").objects
    album_tags = get("shelfaware", "AlbumTag").objects

    # A song on its own: only kept is to hear, scored or hearted was heard.
    entries.filter(score=None, favorite=False).update(status=TO_HEAR)

    for album in get("shelfaware", "AlbumEntry").objects.select_related("album"):
        songs = list(
            dict.fromkeys(
                positions.filter(
                    album=album.album,
                    edition=album.edition or album.album.edition,
                )
                .order_by("disc", "number")
                .values_list("track_id", flat=True),
            ),
        )
        days = list(
            album_hearings.filter(entry=album)
            .order_by("id")
            .values_list("heard_at", "created_at"),
        )
        named = list(
            album_tags.filter(album=album.album, tag__user_id=album.user_id)
            .values_list("tag_id", flat=True),
        )
        for at, song in enumerate(songs):
            entry, _ = entries.get_or_create(
                user_id=album.user_id,
                track_id=song,
                defaults={
                    "status": TO_HEAR,
                    "created_at": album.created_at,
                    "changed_at": album.changed_at,
                },
            )
            if album.status == HEARD:
                entry.status = HEARD
            if at == 0 and album.note:
                entry.note = "\n\n".join(filter(None, [entry.note, album.note]))
            entry.save()
            for heard_at, created_at in days:
                hearings.create(entry=entry, heard_at=heard_at, created_at=created_at)
            for tag in named:
                tags.get_or_create(tag_id=tag, track_id=song)
        if not album.favorite and not album.edition:
            album.delete()

    # Asked for once more: the times of the lines used to be thrown away.
    get("shelfaware", "MusicTrack").objects.filter(lyrics_state="found").update(
        lyrics_checked_at=None,
    )


class Migration(migrations.Migration):
    """There is no way back but the backup: the next step drops the source."""

    dependencies = [
        ("shelfaware", "0028_song_records"),
    ]

    operations = [migrations.RunPython(convert)]
