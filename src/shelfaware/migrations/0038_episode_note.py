import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("shelfaware", "0037_released_on"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="EpisodeNote",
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
                ("season", models.PositiveIntegerField(blank=True, null=True)),
                ("number", models.PositiveIntegerField(blank=True, null=True)),
                ("special", models.PositiveBigIntegerField(blank=True, null=True)),
                (
                    "score",
                    models.DecimalField(
                        blank=True,
                        decimal_places=1,
                        max_digits=3,
                        null=True,
                    ),
                ),
                ("note", models.TextField(blank=True)),
                ("favorite", models.BooleanField(default=False)),
                ("changed_at", models.DateTimeField(default=django.utils.timezone.now)),
                (
                    "item",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="+",
                        to="app.item",
                    ),
                ),
                (
                    "user",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="+",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
        ),
        *(
            migrations.AddConstraint(
                model_name="episodenote",
                constraint=models.UniqueConstraint(
                    condition=models.Q(**condition),
                    fields=("user", "item", *fields),
                    name=f"shelfaware_episode_note_{name}",
                ),
            )
            for name, fields, condition in (
                ("of_season", ("season", "number"), {"season__isnull": False}),
                (
                    "of_number",
                    ("number",),
                    {"season__isnull": True, "special__isnull": True},
                ),
                ("of_special", ("special",), {"special__isnull": False}),
            )
        ),
    ]
