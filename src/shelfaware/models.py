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
