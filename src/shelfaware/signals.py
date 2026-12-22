from django.db.models.signals import post_save
from django.dispatch import receiver

from app.models import Movie, Status
from shelfaware.models import DiaryEntry


@receiver(post_save, sender=Movie)
def log_completed_movie(sender, instance, **kwargs):  # noqa: ARG001
    """Canary: react to a Yamtrack model being saved, without editing it."""
    if instance.status == Status.COMPLETED.value:
        DiaryEntry.objects.get_or_create(user=instance.user, item=instance.item)
