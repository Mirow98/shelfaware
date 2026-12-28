import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('shelfaware', '0031_import_record'),
    ]

    operations = [
        migrations.AddField(
            model_name='streamingviewing',
            name='picked_episode',
            field=models.PositiveIntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='streamingviewing',
            name='picked_media_id',
            field=models.CharField(blank=True, db_default='', max_length=20),
        ),
        migrations.AddField(
            model_name='streamingviewing',
            name='picked_season',
            field=models.PositiveSmallIntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='streamingviewing',
            name='picked_source',
            field=models.CharField(blank=True, db_default='', max_length=10),
        ),
        migrations.CreateModel(
            name='EpisodeChoice',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('season_key', models.CharField(blank=True, max_length=200)),
                ('source', models.CharField(max_length=10)),
                ('media_id', models.CharField(max_length=20)),
                ('season', models.PositiveSmallIntegerField(blank=True, null=True)),
                ('offset', models.IntegerField(blank=True, null=True)),
                ('title', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='episode_choices', to='shelfaware.streamingtitle')),
            ],
            options={
                'constraints': [models.UniqueConstraint(fields=('title', 'season_key'), name='shelfaware_episode_choice_unique')],
            },
        ),
    ]
