from django.conf import settings
from django.db import models


class DiaryEntry(models.Model):
    """Canary model: links to Yamtrack models without touching them."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    item = models.ForeignKey("app.Item", on_delete=models.CASCADE)
    logged_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        """Meta options for the model."""

        ordering = ["-logged_at"]


class ItemLook(models.Model):
    """How a title looks on the shelf: the colours read from its cover.

    Kept in a table of our own, linked to Yamtrack's Item. Empty colours mean
    the cover could not be read; a later run tries again.
    """

    item = models.OneToOneField(
        "app.Item",
        on_delete=models.CASCADE,
        related_name="shelfaware_look",
    )
    image = models.TextField(help_text="Cover address the colours came from.")
    background = models.CharField(max_length=7, blank=True)
    accent = models.CharField(max_length=7, blank=True)
    text = models.CharField(max_length=7, blank=True)
    computed_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        """Return the item and its background colour."""
        return f"{self.item}: {self.background or 'unreadable'}"
