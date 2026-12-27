"""Drop what the songs hold now (spec 0024, part B2)."""

from django.db import migrations


class Migration(migrations.Migration):
    """Status, score, note, dates and tags of an album, and the kept song."""

    dependencies = [
        ("shelfaware", "0029_album_records_to_songs"),
    ]

    operations = [
        migrations.DeleteModel(name="AlbumHearing"),
        migrations.DeleteModel(name="AlbumTag"),
        migrations.RemoveField(model_name="albumentry", name="status"),
        migrations.RemoveField(model_name="albumentry", name="score"),
        migrations.RemoveField(model_name="albumentry", name="note"),
        migrations.RemoveField(model_name="trackentry", name="kept"),
    ]
