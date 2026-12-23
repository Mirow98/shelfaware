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


class ItemDuration(models.Model):
    """How long a title or an episode takes, which Yamtrack does not store.

    The runtime of a movie or episode (for an anime, of one episode), or a
    game's normal time to beat. Empty means the provider does not know.
    """

    item = models.OneToOneField(
        "app.Item",
        on_delete=models.CASCADE,
        related_name="shelfaware_duration",
    )
    minutes = models.PositiveIntegerField(null=True, blank=True)
    checked_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        """Return the item and its minutes."""
        return f"{self.item}: {self.minutes or 'unknown'}"


class ItemInfo(models.Model):
    """The genres of a title and how many episodes it has, for the Dashboard.

    Yamtrack shows them but does not store them. Empty means the provider does
    not know.
    """

    item = models.OneToOneField(
        "app.Item",
        on_delete=models.CASCADE,
        related_name="shelfaware_info",
    )
    genres = models.JSONField(default=list)
    episodes = models.PositiveIntegerField(null=True, blank=True)
    checked_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        """Return the item and its genres."""
        return f"{self.item}: {', '.join(self.genres) or 'no genre'}"


class Favorite(models.Model):
    """A title the user marked as favourite. Yamtrack has no such thing."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    item = models.ForeignKey(
        "app.Item",
        on_delete=models.CASCADE,
        related_name="shelfaware_favorites",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        """One mark per user and title."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "item"],
                name="shelfaware_favorite_unique",
            ),
        ]

    def __str__(self):
        """Return who favourited what."""
        return f"{self.user}: {self.item}"


class HomeLayout(models.Model):
    """The sections a user keeps on Início, in order. No row means the default."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="shelfaware_home",
    )
    sections = models.JSONField(default=list)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        """Return whose layout this is."""
        return f"{self.user}: {', '.join(self.sections)}"


class Tag(models.Model):
    """A label the user invented; private to them."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    name = models.CharField(max_length=40)
    # The name without case and accents, so "Rever" and "rever" are one tag.
    key = models.CharField(max_length=80)

    class Meta:
        """One tag per name for each user."""

        ordering = ["key"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "key"],
                name="shelfaware_tag_unique",
            ),
        ]

    def __str__(self):
        """Return the name of the tag."""
        return self.name


class TaggedItem(models.Model):
    """A tag on a title (on the title itself, not on one viewing of it)."""

    tag = models.ForeignKey(Tag, on_delete=models.CASCADE, related_name="tagged")
    item = models.ForeignKey(
        "app.Item",
        on_delete=models.CASCADE,
        related_name="shelfaware_tags",
    )

    class Meta:
        """A title has each tag once."""

        constraints = [
            models.UniqueConstraint(
                fields=["tag", "item"],
                name="shelfaware_tagged_item_unique",
            ),
        ]

    def __str__(self):
        """Return the tag and the title."""
        return f"{self.tag}: {self.item}"
