import datetime

from django.db import migrations, models

LONG_AGO = datetime.datetime(2000, 1, 1, tzinfo=datetime.UTC)


def ask_again(apps, _):
    """Have what is stored asked once more, to learn the other names."""
    ItemInfo = apps.get_model("shelfaware", "ItemInfo")
    ItemInfo.objects.filter(
        item__source__in=("tmdb", "igdb"),
        item__media_type__in=("movie", "tv", "game"),
    ).update(detailed=False)
    # An update does not touch auto_now, so these come out as long overdue.
    apps.get_model("shelfaware", "AnimeEntry").objects.update(checked_at=LONG_AGO)


class Migration(migrations.Migration):
    dependencies = [("shelfaware", "0035_sync_result")]

    operations = [
        *(
            migrations.AddField(model_name=model, name=name, field=field)
            for model in ("animeentry", "iteminfo")
            for name, field in (
                ("english", models.CharField(blank=True, max_length=500)),
                ("names", models.JSONField(blank=True, default=list)),
            )
        ),
        migrations.RunPython(ask_again, migrations.RunPython.noop),
    ]
