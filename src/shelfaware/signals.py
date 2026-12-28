import logging

from celery.signals import task_postrun, task_prerun
from django.apps import apps
from django.contrib.auth import get_user_model
from django.db import DatabaseError, transaction
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver
from django.utils import timezone
from django_celery_results.models import TaskResult

from app.models import Anime, MediaTypes, Movie, Status
from shelfaware import anime_marks, import_history, states
from shelfaware.library import LIBRARY_TYPES
from shelfaware.models import DiaryEntry, EpisodeNote, ImportRecord

logger = logging.getLogger(__name__)

# Yamtrack's Steam import, and the games each running one started with.
STEAM_IMPORT = "Import from Steam"
_before_import = {}


@receiver(post_save, sender=Movie)
def log_completed_movie(sender, instance, **kwargs):  # noqa: ARG001
    """Canary: react to a Yamtrack model being saved, without editing it."""
    if instance.status == Status.COMPLETED.value:
        DiaryEntry.objects.get_or_create(user=instance.user, item=instance.item)


def keep_state(sender, instance, created, **kwargs):  # noqa: ARG001
    """A status given anywhere replaces the one of our own."""
    states.saved(instance, created=created)


@receiver(post_save, sender=Anime, dispatch_uid="shelfaware_anime_marks")
def keep_marks(sender, instance, created, raw, **kwargs):  # noqa: ARG001
    """A progress changed on a screen of Yamtrack carries to the episodes."""
    # A new entry stands for its first episodes, undated, without being told.
    if not created and not raw:
        anime_marks.progress_saved(
            instance,
            timezone.now().replace(second=0, microsecond=0),
        )


@receiver(post_save, sender=TaskResult, dispatch_uid="shelfaware_import_record")
def keep_import(sender, instance, raw, **kwargs):  # noqa: ARG001
    """Copy each of Yamtrack's imports as Celery writes it down."""
    if raw:
        return
    try:
        with transaction.atomic():
            import_history.keep(instance, ImportRecord, get_user_model())
    except DatabaseError:
        # The result of the task is Celery's to store, whatever happens here.
        logger.exception("Could not keep the import %s", instance.task_id)


def forget_episodes(sender, instance, **kwargs):  # noqa: ARG001
    """Taking a series or anime out of the library erases its episode notes."""
    left = sender.objects.filter(user_id=instance.user_id, item_id=instance.item_id)
    if not left.exists():
        EpisodeNote.objects.filter(
            user_id=instance.user_id,
            item_id=instance.item_id,
        ).delete()


for media_type in (MediaTypes.TV.value, MediaTypes.ANIME.value):
    post_delete.connect(
        forget_episodes,
        sender=apps.get_model("app", media_type),
        dispatch_uid=f"shelfaware_episode_notes_{media_type}",
    )

for media_type in LIBRARY_TYPES:
    post_save.connect(
        keep_state,
        sender=apps.get_model("app", media_type),
        dispatch_uid=f"shelfaware_state_{media_type}",
    )


@task_prerun.connect
def note_games(task_id, task, args, kwargs, **_):
    """Note what was there before a Steam import."""
    if task.name != STEAM_IMPORT:
        return
    user_id = kwargs["user_id"] if "user_id" in kwargs else args[1]
    _before_import[task_id] = (user_id, states.games_of(user_id))


@task_postrun.connect
def own_imported_games(task_id, **_):
    """Games Steam added and never played are owned, not next in the queue."""
    if task_id in _before_import:
        states.own_new_games(*_before_import.pop(task_id))
