from django.apps import AppConfig


class ShelfawareConfig(AppConfig):
    """Shelfaware app configuration."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "shelfaware"

    def ready(self):
        """Register signal handlers."""
        # Plex, Jellyfin and Emby mark only the episode they report (spec 0021).
        from integrations.webhooks.anime import AnimeWebhookMixin  # noqa: PLC0415
        from shelfaware import (
            anime_webhook,
            signals,  # noqa: F401
        )

        AnimeWebhookMixin._handle_anime = anime_webhook.handle
