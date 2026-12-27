"""The song holds the record: what is new (spec 0024, part B2)."""

import django.db.models.deletion
import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):
    """Status, note, dates and tags of a song, and lyrics with times."""

    dependencies = [
        ("shelfaware", "0027_lyrics_video"),
    ]

    operations = [
        migrations.AddField(
            model_name="musictrack",
            name="timed_lyrics",
            field=models.TextField(blank=True, default=""),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name="trackextra",
            name="lyrics_shift",
            field=models.IntegerField(default=0),
        ),
        migrations.AddField(
            model_name="trackentry",
            name="status",
            field=models.CharField(default="Completed", max_length=20),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name="trackentry",
            name="note",
            field=models.TextField(blank=True, default=""),
            preserve_default=False,
        ),
        migrations.CreateModel(
            name="TrackHearing",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("heard_at", models.DateTimeField(blank=True, null=True)),
                (
                    "created_at",
                    models.DateTimeField(default=django.utils.timezone.now),
                ),
                (
                    "entry",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="hearings",
                        to="shelfaware.trackentry",
                    ),
                ),
            ],
        ),
        migrations.CreateModel(
            name="TrackTag",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                (
                    "tag",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="track_tags",
                        to="shelfaware.tag",
                    ),
                ),
                (
                    "track",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="tags",
                        to="shelfaware.musictrack",
                    ),
                ),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(
                        fields=("tag", "track"),
                        name="shelfaware_track_tag_unique",
                    ),
                ],
            },
        ),
    ]
