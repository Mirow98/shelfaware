import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models

from shelfaware import import_history


def first_copy(apps, schema_editor):
    """Bring the imports Celery still holds."""
    database = schema_editor.connection.alias
    records = apps.get_model("shelfaware", "ImportRecord")
    users = apps.get_model(*settings.AUTH_USER_MODEL.split("."))
    results = apps.get_model("django_celery_results", "TaskResult")
    mine = results.objects.using(database).filter(
        task_name__in=import_history.SOURCES,
    )
    for task in mine.iterator():
        import_history.keep(task, records, users)


class Migration(migrations.Migration):

    dependencies = [
        ('django_celery_results', '0014_alter_taskresult_status'),
        ('shelfaware', '0030_drop_album_records'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='ImportRecord',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('task_id', models.CharField(max_length=255, unique=True)),
                ('source', models.CharField(max_length=20)),
                ('date', models.DateTimeField()),
                ('state', models.CharField(choices=[('waiting', 'Waiting'), ('running', 'Running'), ('done', 'Done'), ('failed', 'Failed')], max_length=10)),
                ('summary', models.TextField(blank=True)),
                ('warnings', models.TextField(blank=True)),
                ('user', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'ordering': ['-date', '-id'],
                'indexes': [models.Index(fields=['user', '-date'], name='shelfaware_import_user')],
            },
        ),
        migrations.RunPython(first_copy, migrations.RunPython.noop),
    ]
