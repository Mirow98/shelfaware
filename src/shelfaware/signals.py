from celery.signals import task_postrun, task_prerun
from django.apps import apps
from django.db.models.signals import post_save
from django.dispatch import receiver

from app.models import Movie, Status
from shelfaware import states
from shelfaware.library import LIBRARY_TYPES
from shelfaware.models import DiaryEntry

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
