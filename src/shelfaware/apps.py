from django.apps import AppConfig


class ShelfawareConfig(AppConfig):
    """Shelfaware app configuration."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "shelfaware"

    def ready(self):
        """Register signal handlers."""
        from shelfaware import signals  # noqa: F401, PLC0415
