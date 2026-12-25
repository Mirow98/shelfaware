from django.db import migrations, models


def join(apps, schema_editor):
    """Drop the wanted mark: a planned title without one shows as wanted."""
    apps.get_model("shelfaware", "TitleState").objects.filter(state="Wanted").delete()
    for layout in apps.get_model("shelfaware", "HomeLayout").objects.all():
        if "wanted" in layout.sections:
            renamed = ["planned" if one == "wanted" else one for one in layout.sections]
            layout.sections = list(dict.fromkeys(renamed))
            layout.save()


class Migration(migrations.Migration):
    """One status for what is wanted, instead of a queue and a wish."""

    dependencies = [
        ("shelfaware", "0014_iteminfo_detailed_iteminfo_platforms_iteminfo_year"),
    ]

    operations = [
        migrations.RunPython(join, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="titlestate",
            name="state",
            field=models.CharField(choices=[("Owned", "Owned")], max_length=10),
        ),
    ]
