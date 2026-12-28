from django.db import migrations, models
from django.db.models import Q


def ask_again(apps, _):
    """Have what may still come out asked once more, to learn its date."""
    apps.get_model("shelfaware", "ItemInfo").objects.filter(
        Q(year__gte=2026) | Q(year__isnull=True),
    ).update(detailed=False)


class Migration(migrations.Migration):
    dependencies = [("shelfaware", "0036_other_names")]

    operations = [
        migrations.AddField(
            model_name="iteminfo",
            name="released_on",
            field=models.CharField(blank=True, max_length=10),
        ),
        migrations.RunPython(ask_again, migrations.RunPython.noop),
    ]
