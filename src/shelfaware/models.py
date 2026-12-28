from django.conf import settings
from django.db import models
from django.utils import timezone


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
    """What says what a title is: genres, episodes, year, platforms and who made it.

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
    # Of release; of the first episode for a series.
    year = models.PositiveSmallIntegerField(null=True, blank=True)
    # As the source writes it: "2027", "2027-10" or the day (spec 0029).
    released_on = models.CharField(max_length=10, blank=True)
    # The name in English, and every other name to search by (spec 0029).
    english = models.CharField(max_length=500, blank=True)
    names = models.JSONField(default=list, blank=True)
    # Of a game only.
    platforms = models.JSONField(default=list, blank=True)
    # Who made it: of a game, who developed and who published it; of the rest,
    # the studios.
    studios = models.JSONField(default=list, blank=True)
    developers = models.JSONField(default=list, blank=True)
    publishers = models.JSONField(default=list, blank=True)
    # False in what was stored before all of this was asked for.
    detailed = models.BooleanField(default=False)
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


class PlayedPlatform(models.Model):
    """A platform the user played a game on, by the name the provider gives it."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    item = models.ForeignKey(
        "app.Item",
        on_delete=models.CASCADE,
        related_name="shelfaware_platforms",
    )
    name = models.CharField(max_length=100)

    class Meta:
        """A game has each platform once for each user."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "item", "name"],
                name="shelfaware_played_platform_unique",
            ),
        ]

    def __str__(self):
        """Return the platform and the game."""
        return f"{self.name}: {self.item}"


class TitleState(models.Model):
    """Which planned title is only owned, not wanted (see `states`)."""

    class State(models.TextChoices):
        """The status of our own."""

        OWNED = "Owned"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    item = models.ForeignKey(
        "app.Item",
        on_delete=models.CASCADE,
        related_name="shelfaware_states",
    )
    state = models.CharField(max_length=10, choices=State)
    since = models.DateTimeField(auto_now=True)

    class Meta:
        """A title has one status."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "item"],
                name="shelfaware_title_state_unique",
            ),
        ]

    def __str__(self):
        """Return the status and the title."""
        return f"{self.state}: {self.item}"


class ImportRecord(models.Model):
    """One of Yamtrack's imports, kept after Celery forgets it (spec 0025)."""

    class State(models.TextChoices):
        """How it is."""

        WAITING = "waiting"
        RUNNING = "running"
        DONE = "done"
        FAILED = "failed"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    task_id = models.CharField(max_length=255, unique=True)
    source = models.CharField(max_length=20)
    # When it last changed, which is when it ended for one that did.
    date = models.DateTimeField()
    state = models.CharField(max_length=10, choices=State)
    # Yamtrack's own texts, in English.
    summary = models.TextField(blank=True)
    warnings = models.TextField(blank=True)

    class Meta:
        """Newest first."""

        ordering = ["-date", "-id"]
        indexes = [models.Index(fields=["user", "-date"], name="shelfaware_import_user")]

    def __str__(self):
        """Return where it came from and how it ended."""
        return f"{self.user}: {self.source} ({self.state})"


class SyncBatch(models.Model):
    """One arrival of viewings from a streaming service: a file or a sync."""

    class Origin(models.TextChoices):
        """Where the viewings came from."""

        FILE = "file"
        EXTENSION = "extension"

    class State(models.TextChoices):
        """How far the batch is."""

        # A sync of the extension with parts still to come.
        RECEIVING = "receiving"
        RECOGNISING = "recognising"
        # The first import of a service waits for the user here.
        PREVIEW = "preview"
        RECORDING = "recording"
        DONE = "done"
        UNDOING = "undoing"
        UNDONE = "undone"

    class Approval(models.TextChoices):
        """How the batch went past recognising (spec 0027); empty before."""

        # Recorded without asking.
        AUTO = "auto"
        # Waits for the user, as any first import does.
        WAITED = "waited"
        # Waits: finished episodes too close together.
        DATES = "dates"
        # Waits: an episode would open a series beside its anime.
        SERIES = "series"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    service = models.CharField(max_length=20)
    origin = models.CharField(max_length=10, choices=Origin)
    state = models.CharField(
        max_length=12,
        choices=State,
        default=State.RECOGNISING,
    )
    # The language the service names things in, to search and compare with.
    language = models.CharField(max_length=10, blank=True)
    # Of a sync of the extension: who sends it, which sync the parts are of, and
    # the latest viewing seen in them.
    link = models.ForeignKey(
        "ExtensionLink",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    sync_id = models.CharField(max_length=64, blank=True)
    latest_at = models.DateTimeField(null=True, blank=True)
    repeated = models.PositiveIntegerField(default=0)
    # Sent again but undone before: they do not come back by themselves.
    undone = models.PositiveIntegerField(default=0, db_default=0)
    invalid = models.PositiveIntegerField(default=0)
    # Brought back after being undone: it waits in the preview once more.
    asks_first = models.BooleanField(default=False, db_default=False)
    # Kept once decided: answering a doubt must not record a preview by itself.
    approval = models.CharField(
        max_length=8,
        choices=Approval,
        blank=True,
        db_default="",
    )
    # Why the job stopped, as a short code; empty while all is well.
    error = models.CharField(max_length=40, blank=True)
    # What was added to the library or changed in it, so it can be undone.
    changes = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        """Newest first."""

        ordering = ["-created_at", "-id"]

    def __str__(self):
        """Return who imported from where, and how far it is."""
        return f"{self.user}: {self.service} ({self.state})"


class SyncMark(models.Model):
    """The latest viewing a service profile has sent to an account.

    Kept apart from the connected browsers: one connected again goes on from
    where the others stopped.
    """

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    service = models.CharField(max_length=20)
    profile = models.CharField(max_length=64, blank=True)
    last_viewing_at = models.DateTimeField()

    class Meta:
        """One for each profile of a service."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "service", "profile"],
                name="shelfaware_sync_mark_unique",
            ),
        ]

    def __str__(self):
        """Return who, where and until when."""
        return f"{self.user}: {self.service} ({self.last_viewing_at})"


class StreamingTitle(models.Model):
    """A movie or series as a service names it, and what it is here.

    Kept for good: it is also the memory of the answers given.
    """

    class Kind(models.TextChoices):
        """What the service says it is."""

        MOVIE = "movie"
        SERIES = "series"
        UNKNOWN = "unknown"

    class State(models.TextChoices):
        """Whether it is known which title of the catalogue it is."""

        NEW = "new"
        MATCHED = "matched"
        REVIEW = "review"
        IGNORED = "ignored"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    service = models.CharField(max_length=20)
    # The service's own id, when the source gives one.
    external_id = models.CharField(max_length=100, blank=True)
    name = models.CharField(max_length=500)
    # The name without case, accents and punctuation, to find it again.
    key = models.CharField(max_length=500)
    kind = models.CharField(max_length=10, choices=Kind)
    year = models.PositiveSmallIntegerField(null=True, blank=True)
    state = models.CharField(max_length=10, choices=State, default=State.NEW)
    # The title of the catalogue, once matched.
    media_type = models.CharField(max_length=10, blank=True)
    source = models.CharField(max_length=20, blank=True)
    media_id = models.CharField(max_length=20, blank=True)
    # As the catalogue shows it, to be checked against the name of the service.
    matched_title = models.CharField(max_length=500, blank=True)
    matched_year = models.PositiveSmallIntegerField(null=True, blank=True)
    image = models.TextField(blank=True)
    # What the user can choose from while in review.
    candidates = models.JSONField(default=list, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        """One row per name of a service for each user."""

        ordering = ["key", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "service", "kind", "key", "external_id"],
                name="shelfaware_streaming_title_unique",
            ),
        ]

    def __str__(self):
        """Return the name and what became of it."""
        return f"{self.service}: {self.name} ({self.state})"


class StreamingViewing(models.Model):
    """One viewing as it came, and what was done with it."""

    class State(models.TextChoices):
        """Where the viewing is."""

        # Waiting to be recognised, or for the title to be answered.
        PENDING = "pending"
        # Recognised and new: to be recorded.
        READY = "ready"
        RECORDED = "recorded"
        # The library already has it.
        PRESENT = "present"
        # The library has it from before: to be recorded as one more viewing.
        AGAIN = "again"
        # The library has it with no date: it takes this one.
        DATING = "dating"
        # A series a service only says was watched: listed, never recorded.
        SERIES = "series"
        # Left out of this import by the user, by its date.
        LEFT = "left_out"
        # The episode was not found.
        REVIEW = "review"
        UNFINISHED = "unfinished"
        IGNORED = "ignored"
        # The user turned this media type off.
        DISABLED = "disabled"
        # Sent by the extension and undone: it does not come back by itself.
        UNDONE = "undone"

    batch = models.ForeignKey(
        SyncBatch,
        on_delete=models.CASCADE,
        related_name="viewings",
    )
    title = models.ForeignKey(
        StreamingTitle,
        on_delete=models.CASCADE,
        related_name="viewings",
    )
    # What tells one episode of the title from another; empty for a movie.
    item_key = models.CharField(max_length=500, blank=True)
    external_id = models.CharField(max_length=100, blank=True)
    # Empty when the service does not say when.
    watched_at = models.DateTimeField(null=True, blank=True)
    day = models.DateField(null=True, blank=True)
    season = models.PositiveSmallIntegerField(null=True, blank=True)
    episode = models.PositiveIntegerField(null=True, blank=True)
    # How many episodes the service says the season has.
    season_size = models.PositiveSmallIntegerField(null=True, blank=True)
    # The day the episode first aired, to find it when its name does not.
    air_date = models.DateField(null=True, blank=True)
    # The season and number above were said by the user, not by the service.
    answered = models.BooleanField(default=False)
    season_name = models.CharField(max_length=200, blank=True)
    episode_name = models.CharField(max_length=500, blank=True)
    # How much was watched, as a percentage or as time; empty when not said.
    progress = models.PositiveSmallIntegerField(null=True, blank=True)
    seconds_watched = models.PositiveIntegerField(null=True, blank=True)
    state = models.CharField(max_length=10, choices=State, default=State.PENDING)
    # What it is recorded as: "movie", "tv" or "anime", and where.
    media_type = models.CharField(max_length=10, blank=True)
    media_id = models.CharField(max_length=20, blank=True)
    season_number = models.PositiveSmallIntegerField(null=True, blank=True)
    episode_number = models.PositiveIntegerField(null=True, blank=True)
    # The record this viewing created, to take it back.
    entry_type = models.CharField(max_length=10, blank=True)
    entry_id = models.PositiveBigIntegerField(null=True, blank=True)
    # The episode the user chose for this viewing, of any series or anime
    # (spec 0025): "tmdb" with a season, or "mal" without one. Empty for none.
    picked_source = models.CharField(max_length=10, blank=True, db_default="")
    picked_media_id = models.CharField(max_length=20, blank=True, db_default="")
    picked_season = models.PositiveSmallIntegerField(null=True, blank=True)
    picked_episode = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        """The same item on the same day arrives once."""

        ordering = ["watched_at", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["title", "item_key", "day"],
                name="shelfaware_streaming_viewing_unique",
            ),
            # Without a date, the same item arrives once.
            models.UniqueConstraint(
                fields=["title", "item_key"],
                condition=models.Q(day__isnull=True),
                name="shelfaware_streaming_viewing_undated_unique",
            ),
        ]
        indexes = [models.Index(fields=["batch", "state"])]

    def __str__(self):
        """Return the title, the day and the state."""
        return f"{self.title.name} on {self.day} ({self.state})"


class LetterboxdFilm(models.Model):
    """What Letterboxd says of a film besides when it was watched."""

    title = models.OneToOneField(
        StreamingTitle,
        on_delete=models.CASCADE,
        related_name="letterboxd",
    )
    # The latest import that brought it.
    batch = models.ForeignKey(
        SyncBatch,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="letterboxd_films",
    )
    # The day it was marked as watched, when the diary does not confirm it.
    marked = models.DateField(null=True, blank=True)
    # From 0.5 to 5.
    rating = models.DecimalField(
        null=True,
        blank=True,
        max_digits=2,
        decimal_places=1,
    )
    liked = models.BooleanField(default=False)
    watchlist = models.BooleanField(default=False)
    note = models.TextField(blank=True)
    # Chosen in the preview.
    fix_date = models.BooleanField(default=False)
    take_rating = models.BooleanField(default=False)

    def __str__(self):
        """Return the film."""
        return str(self.title)


class ExtensionLink(models.Model):
    """A browser connected to an account, or the code waiting to connect one.

    Neither the code nor the key is kept, only their digests.
    """

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    name = models.CharField(max_length=100, blank=True)
    code_digest = models.CharField(max_length=64, blank=True)
    code_expires_at = models.DateTimeField(null=True, blank=True)
    key_digest = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        """Oldest first; no two with the same code or key."""

        ordering = ["created_at", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["code_digest"],
                condition=~models.Q(code_digest=""),
                name="shelfaware_link_code_unique",
            ),
            models.UniqueConstraint(
                fields=["key_digest"],
                condition=~models.Q(key_digest=""),
                name="shelfaware_link_key_unique",
            ),
        ]

    def __str__(self):
        """Return whose browser it is."""
        return f"{self.user}: {self.name or 'browser'}"


class ServiceState(models.Model):
    """How a service is for one connected browser, and where its sync stopped."""

    class State(models.TextChoices):
        """What the extension last said."""

        OK = "ok"
        NEEDS_LOGIN = "needs_login"
        OTHER_PROFILE = "other_profile"
        # The service answers in a way the extension does not know.
        CHANGED = "changed"
        REFUSED = "refused"

    link = models.ForeignKey(
        ExtensionLink,
        on_delete=models.CASCADE,
        related_name="services",
    )
    service = models.CharField(max_length=20)
    profile = models.CharField(max_length=64, blank=True)
    state = models.CharField(max_length=13, choices=State, default=State.OK)
    checked_at = models.DateTimeField()
    # The latest viewing of the syncs that ended: the next one can stop there.
    last_viewing_at = models.DateTimeField(null=True, blank=True)
    # What the last sync that ended found (spec 0028).
    synced_at = models.DateTimeField(null=True, blank=True)
    new = models.PositiveIntegerField(default=0, db_default=0)
    undone = models.PositiveIntegerField(default=0, db_default=0)
    # The import it left, if it brought anything; a number, as it may be gone.
    batch_id = models.PositiveBigIntegerField(null=True, blank=True)

    class Meta:
        """One row per service and profile of a browser."""

        ordering = ["service", "profile"]
        constraints = [
            models.UniqueConstraint(
                fields=["link", "service", "profile"],
                name="shelfaware_service_state_unique",
            ),
        ]

    def __str__(self):
        """Return the service and what was said of it."""
        return f"{self.service} ({self.state})"


class CatalogTitle(models.Model):
    """What a provider says of a title nobody has to own, for the suggestions.

    Kept apart from Yamtrack's Item, which belongs to what is tracked and asks
    for release events. Shared by every user of the instance.
    """

    source = models.CharField(max_length=20)
    media_type = models.CharField(max_length=10)
    media_id = models.CharField(max_length=40)
    title = models.TextField()
    image = models.TextField(blank=True)
    release_date = models.DateField(null=True)
    genres = models.JSONField(default=list)
    # A film's length, an episode's, or the time to beat of a game.
    minutes = models.PositiveIntegerField(null=True)
    episodes = models.PositiveIntegerField(null=True)
    synopsis = models.TextField(blank=True)
    # Never suggested: adult games, and Japanese animation listed as a series.
    hidden = models.BooleanField(default=False)
    # Empty colours mean the cover could not be read.
    background = models.CharField(max_length=7, blank=True)
    accent = models.CharField(max_length=7, blank=True)
    text = models.CharField(max_length=7, blank=True)
    checked_at = models.DateTimeField()

    class Meta:
        """Meta options for the model."""

        constraints = [
            models.UniqueConstraint(
                fields=["source", "media_type", "media_id"],
                name="shelfaware_catalog_title_unique",
            ),
        ]

    def __str__(self):
        """Return the title."""
        return self.title


class CatalogList(models.Model):
    """A list a provider answered: what resembles a title, or what is popular."""

    RECOMMENDATIONS = "recommendations"
    RANKING = "ranking"
    CONTINUATION = "continuation"

    kind = models.CharField(max_length=20)
    source = models.CharField(max_length=20)
    media_type = models.CharField(max_length=10)
    # The title the list starts from; empty for a ranking.
    media_id = models.CharField(max_length=40, blank=True)
    # [{"media_id", "title", "image"}], in the provider's order; a continuation's
    # entries also say the "relation" to the title it starts from.
    entries = models.JSONField(default=list)
    fetched_at = models.DateTimeField()

    class Meta:
        """Meta options for the model."""

        constraints = [
            models.UniqueConstraint(
                fields=["kind", "source", "media_type", "media_id"],
                name="shelfaware_catalog_list_unique",
            ),
        ]

    def __str__(self):
        """Return what the list is of."""
        return f"{self.kind} {self.source} {self.media_type} {self.media_id}"


class Dismissed(models.Model):
    """A title a user asked not to be suggested, for a while or ever."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="shelfaware_dismissed",
    )
    source = models.CharField(max_length=20)
    media_type = models.CharField(max_length=10)
    media_id = models.CharField(max_length=40)
    title = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)
    # "Agora não": out until then. Empty: never again.
    until = models.DateTimeField(null=True, blank=True)

    class Meta:
        """Meta options for the model."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "source", "media_type", "media_id"],
                name="shelfaware_dismissed_unique",
            ),
        ]

    def __str__(self):
        """Return the title."""
        return self.title


class SteamAccount(models.Model):
    """The Steam account a user connected, with their own key (spec 0015)."""

    class Problem(models.TextChoices):
        """Why the last update did not work."""

        NONE = ""
        # Refused by Steam, or no longer readable here.
        KEY = "key"
        # The account does not show its games.
        HIDDEN = "hidden"
        BUSY = "busy"
        DOWN = "down"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="shelfaware_steam",
    )
    # Encrypted; never sent back nor logged.
    key = models.TextField()
    steam_id = models.CharField(max_length=20)
    profile_name = models.CharField(max_length=100, blank=True)
    connected_at = models.DateTimeField(auto_now_add=True)
    asked_at = models.DateTimeField(null=True, blank=True)
    tried_at = models.DateTimeField(null=True, blank=True)
    # The last time the games were read.
    updated_at = models.DateTimeField(null=True, blank=True)
    problem = models.CharField(max_length=10, blank=True, choices=Problem)
    # Games are still to be recognised.
    pending = models.BooleanField(default=True)

    def __str__(self):
        """Return whose account it is."""
        return f"Steam: {self.user}"


class SteamGame(models.Model):
    """One game of a user's Steam, and what of it the library has had."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    app_id = models.PositiveBigIntegerField()
    name = models.CharField(max_length=200)
    # None until it is recognised.
    item = models.ForeignKey(
        "app.Item",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="shelfaware_steam",
    )
    matched_at = models.DateTimeField(null=True, blank=True)
    # Still in the Steam library.
    owned = models.BooleanField(default=True)
    # Minutes Steam said last, and how many of them the library has had; none
    # while the game is not in it.
    total = models.PositiveIntegerField(default=0)
    applied = models.PositiveIntegerField(null=True, blank=True)
    last_played = models.DateTimeField(null=True, blank=True)
    # Minutes of the last two weeks: the only old ones Steam places in time.
    recent = models.PositiveIntegerField(default=0)
    # Not in the library yet: it is brought, once. Removed there, it stays out.
    to_bring = models.BooleanField(default=True)
    # Bought after connecting: all its hours were played since.
    bought = models.BooleanField(default=False)
    # "PC" was marked as played on; if the user unmarks it, it stays so.
    pc_marked = models.BooleanField(default=False)

    class Meta:
        """One row per game of a user."""

        ordering = ["name", "app_id"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "app_id"],
                name="shelfaware_steam_game_unique",
            ),
        ]

    def __str__(self):
        """Return the game's name on Steam."""
        return self.name


class SteamAchievement(models.Model):
    """One achievement a Steam game has: the same for everyone (spec 0015)."""

    app_id = models.PositiveBigIntegerField()
    api_name = models.CharField(max_length=200)
    name_pt = models.CharField(max_length=200, blank=True)
    name_en = models.CharField(max_length=200, blank=True)
    description_pt = models.TextField(blank=True)
    description_en = models.TextField(blank=True)
    hidden = models.BooleanField(default=False)
    icon = models.CharField(max_length=300, blank=True)
    icon_locked = models.CharField(max_length=300, blank=True)
    # Share of players with it, in percent.
    rarity = models.FloatField(null=True, blank=True)

    class Meta:
        """One row per achievement of a game."""

        constraints = [
            models.UniqueConstraint(
                fields=["app_id", "api_name"],
                name="shelfaware_steam_achievement_unique",
            ),
        ]

    def __str__(self):
        """Return its name."""
        return self.name_en or self.api_name


class SteamUnlock(models.Model):
    """An achievement a user unlocked, and when."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    achievement = models.ForeignKey(SteamAchievement, on_delete=models.CASCADE)
    unlocked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        """One row per user and achievement."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "achievement"],
                name="shelfaware_steam_unlock_unique",
            ),
        ]

    def __str__(self):
        """Return who unlocked what."""
        return f"{self.user}: {self.achievement}"


class SteamAchievementCheck(models.Model):
    """When a user's achievements of a game were last asked."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    app_id = models.PositiveBigIntegerField()
    # Minutes played when Steam last answered; more than this asks again.
    minutes = models.PositiveIntegerField(null=True, blank=True)
    tried_at = models.DateTimeField()
    # The date of what is stored.
    updated_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        """One row per game of a user."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "app_id"],
                name="shelfaware_steam_check_unique",
            ),
        ]

    def __str__(self):
        """Return whose game it is."""
        return f"{self.user}: {self.app_id}"


class SteamWishlist(models.Model):
    """How the last reading of an account's wishlist went."""

    class State(models.TextChoices):
        """What came."""

        OK = ""
        # An empty list, or a hidden one: Steam answers the same.
        EMPTY = "empty"
        MISSING = "missing"

    account = models.OneToOneField(
        SteamAccount,
        on_delete=models.CASCADE,
        related_name="wishlist",
    )
    state = models.CharField(max_length=10, blank=True, choices=State)
    # The titles that left the library the last time any did.
    left = models.JSONField(default=list, blank=True)
    left_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        """Return whose list it is."""
        return f"Wishlist: {self.account}"


class SteamWish(models.Model):
    """One game on a user's Steam wishlist."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    app_id = models.PositiveBigIntegerField()
    item = models.ForeignKey(
        "app.Item",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="shelfaware_wished",
    )
    matched_at = models.DateTimeField(null=True, blank=True)
    # Dealt with once: removed from the library, it does not come back.
    handled = models.BooleanField(default=False)
    # The entry the list created; none when the title was already there.
    entry_id = models.PositiveBigIntegerField(null=True, blank=True)

    class Meta:
        """One row per game of a user."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "app_id"],
                name="shelfaware_steam_wish_unique",
            ),
        ]

    # The list brings no names: a title comes named by IGDB.
    name = ""

    def __str__(self):
        """Return the Steam number."""
        return str(self.app_id)


class AnimeEntry(models.Model):
    """An anime of MyAnimeList and how it relates to the others (spec 0020).

    Public data, the same for every user, also of the ones no library has. A
    blank title means MyAnimeList has no such entry.
    """

    media_id = models.CharField(max_length=20, unique=True)
    title = models.CharField(max_length=500, blank=True)
    image = models.URLField(max_length=500, blank=True)
    # MyAnimeList's own names: "tv", "movie", "ova"...
    kind = models.CharField(max_length=20, blank=True)
    episodes = models.PositiveIntegerField(null=True, blank=True)
    # The name in English, and every other name to search by (spec 0029).
    english = models.CharField(max_length=500, blank=True)
    names = models.JSONField(default=list, blank=True)
    # "2019", "2019-04" or "2019-04-07".
    start_date = models.CharField(max_length=10, blank=True)
    airing_status = models.CharField(max_length=20, blank=True)
    # [[media_id, relation]], of every kind.
    relations = models.JSONField(default=list, blank=True)
    # The entry that stands for the group, and whether this one is of its main
    # line; worked out from all the relations.
    group = models.CharField(max_length=20, blank=True, db_index=True)
    trunk = models.BooleanField(default=False)
    checked_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        """Return the title."""
        return self.title or f"anime {self.media_id}"


class AnimePlace(models.Model):
    """A user's correction of where one anime goes (spec 0020).

    It wins over what MyAnimeList says. The anchor is the anime whose card this
    one goes with; itself means a card of its own.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="+",
    )
    media_id = models.CharField(max_length=20)
    anchor = models.CharField(max_length=20)

    class Meta:
        """Meta options."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "media_id"],
                name="shelfaware_anime_place_once",
            ),
        ]

    def __str__(self):
        """Return the two ids."""
        return f"{self.media_id} with {self.anchor}"


class AnimeViewing(models.Model):
    """One time an episode of an anime was watched (spec 0021).

    The entry's progress in Yamtrack is the number of different episodes marked.
    A special of TheTVDB has no number on MyAnimeList and counts in no progress.
    """

    entry = models.ForeignKey(
        "app.Anime",
        on_delete=models.CASCADE,
        related_name="shelfaware_viewings",
    )
    number = models.PositiveIntegerField(null=True, blank=True)
    # The id of the episode in TheTVDB.
    special = models.PositiveBigIntegerField(null=True, blank=True)
    # Empty means watched on an unknown day.
    watched_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        """Meta options."""

        constraints = [
            models.CheckConstraint(
                condition=models.Q(number__isnull=False, special__isnull=True)
                | models.Q(number__isnull=True, special__isnull=False),
                name="shelfaware_anime_viewing_one_kind",
            ),
        ]
        indexes = [models.Index(fields=["entry", "number"])]

    def __str__(self):
        """Return the entry and the episode."""
        what = self.number if self.special is None else f"special {self.special}"
        return f"{self.entry_id}: {what}"


# --- Music (spec 0024) -------------------------------------------------------
# Yamtrack's Item cannot take a new media type without changing its code, so
# music has tables of its own. The catalogue is one for the instance, taken from
# MusicBrainz; what a person records points to it.


class MusicArtist(models.Model):
    """A person or group of the public catalogue."""

    mbid = models.CharField(max_length=36, unique=True)
    name = models.TextField()
    # "Person", "Group" and so on; empty when the catalogue does not say.
    kind = models.CharField(max_length=20, blank=True)
    # When their albums were last listed; empty when only named by a credit.
    albums_checked_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        """Return the name of the artist."""
        return self.name


class MusicAlbum(models.Model):
    """An album, whatever its editions: a release group of MusicBrainz."""

    class Kind(models.TextChoices):
        """What sort of release it is."""

        ALBUM = "album"
        SINGLE = "single"
        EP = "ep"
        LIVE = "live"
        COMPILATION = "compilation"
        SOUNDTRACK = "soundtrack"
        OTHER = "other"

    mbid = models.CharField(max_length=36, unique=True)
    title = models.TextField()
    kind = models.CharField(max_length=12, choices=Kind, default=Kind.ALBUM)
    # The first release: "2019-03-01", "2019-03", "2019" or unknown.
    released = models.CharField(max_length=10, blank=True)
    # Address of the cover; empty when the catalogue has none.
    image = models.TextField(blank=True)
    background = models.CharField(max_length=7, blank=True)
    accent = models.CharField(max_length=7, blank=True)
    text = models.CharField(max_length=7, blank=True)
    colors_checked_at = models.DateTimeField(null=True, blank=True)
    # The edition whose tracks are shown unless the user chooses another.
    edition = models.CharField(max_length=36, blank=True)
    editions = models.JSONField(default=list, blank=True)
    # When the tracks were fetched; empty for an album only listed or named.
    checked_at = models.DateTimeField(null=True, blank=True)
    artists = models.ManyToManyField(
        MusicArtist,
        through="MusicCredit",
        through_fields=("album", "artist"),
        related_name="albums",
    )

    def __str__(self):
        """Return the title of the album."""
        return self.title


class MusicTrack(models.Model):
    """A recording: the same one may be on several albums."""

    mbid = models.CharField(max_length=36, unique=True)
    title = models.TextField()
    length_ms = models.PositiveIntegerField(null=True, blank=True)
    # The album it is shown with when it is in no album of the user's.
    album = models.ForeignKey(
        MusicAlbum,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="home_tracks",
    )
    # As LRCLIB had them. The state is empty until asked, then "found", "none"
    # or "instrumental".
    lyrics = models.TextField(blank=True)
    # The same words with the time of each line, when LRCLIB has them.
    timed_lyrics = models.TextField(blank=True)
    lyrics_state = models.CharField(max_length=12, blank=True)
    lyrics_checked_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        """Return the title of the track."""
        return self.title


class MusicCredit(models.Model):
    """One artist of an album or of a track, in the order they are named."""

    album = models.ForeignKey(
        MusicAlbum,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="credits",
    )
    track = models.ForeignKey(
        MusicTrack,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="credits",
    )
    artist = models.ForeignKey(
        MusicArtist,
        on_delete=models.CASCADE,
        related_name="credits",
    )
    position = models.PositiveSmallIntegerField()
    # The name as written on this release.
    name = models.TextField()
    # What comes between this name and the next: " & ", " feat. ".
    joined = models.CharField(max_length=40, blank=True)

    class Meta:
        """A credit is of an album or of a track, one for each place."""

        ordering = ["position"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(album__isnull=True) ^ models.Q(track__isnull=True),
                name="shelfaware_credit_of_one",
            ),
            models.UniqueConstraint(
                fields=["album", "position"],
                name="shelfaware_album_credit_unique",
            ),
            models.UniqueConstraint(
                fields=["track", "position"],
                name="shelfaware_track_credit_unique",
            ),
        ]

    def __str__(self):
        """Return the name as credited."""
        return self.name


class MusicPosition(models.Model):
    """Where a track is in one edition of an album."""

    album = models.ForeignKey(
        MusicAlbum,
        on_delete=models.CASCADE,
        related_name="positions",
    )
    edition = models.CharField(max_length=36)
    disc = models.PositiveSmallIntegerField()
    number = models.PositiveSmallIntegerField()
    track = models.ForeignKey(
        MusicTrack,
        on_delete=models.CASCADE,
        related_name="positions",
    )

    class Meta:
        """One track in each place."""

        ordering = ["disc", "number"]
        constraints = [
            models.UniqueConstraint(
                fields=["album", "edition", "disc", "number"],
                name="shelfaware_position_unique",
            ),
        ]

    def __str__(self):
        """Return the place and the track."""
        return f"{self.disc}.{self.number} {self.track}"


class AlbumEntry(models.Model):
    """What a user said of an album itself: a heart, or the edition to list.

    Everything else is said of its songs. It exists only while it says something.
    """

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    album = models.ForeignKey(
        MusicAlbum,
        on_delete=models.CASCADE,
        related_name="entries",
    )
    favorite = models.BooleanField(default=False)
    # The edition chosen; empty follows the album's own.
    edition = models.CharField(max_length=36, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    changed_at = models.DateTimeField(default=timezone.now)

    class Meta:
        """One record of an album for each user."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "album"],
                name="shelfaware_album_entry_unique",
            ),
        ]

    def __str__(self):
        """Return the album."""
        return str(self.album)


class TrackEntry(models.Model):
    """A song in a user's library."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    track = models.ForeignKey(
        MusicTrack,
        on_delete=models.CASCADE,
        related_name="entries",
    )
    # Planning (to hear) or Completed (heard).
    status = models.CharField(max_length=20)
    score = models.DecimalField(
        null=True,
        blank=True,
        max_digits=3,
        decimal_places=1,
    )
    note = models.TextField(blank=True)
    favorite = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)
    changed_at = models.DateTimeField(default=timezone.now)

    class Meta:
        """A song is in a library once."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "track"],
                name="shelfaware_track_entry_unique",
            ),
        ]

    def __str__(self):
        """Return the track and its status."""
        return f"{self.track}: {self.status}"


class TrackHearing(models.Model):
    """One time a song was heard, told by hand; the day may be unknown."""

    entry = models.ForeignKey(
        TrackEntry,
        on_delete=models.CASCADE,
        related_name="hearings",
    )
    heard_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    def __str__(self):
        """Return the track and the day."""
        return f"{self.entry.track}: {self.heard_at or 'no date'}"


class TrackTag(models.Model):
    """A tag of the user's on a song."""

    tag = models.ForeignKey(Tag, on_delete=models.CASCADE, related_name="track_tags")
    track = models.ForeignKey(
        MusicTrack,
        on_delete=models.CASCADE,
        related_name="tags",
    )

    class Meta:
        """A song has each tag once."""

        constraints = [
            models.UniqueConstraint(
                fields=["tag", "track"],
                name="shelfaware_track_tag_unique",
            ),
        ]

    def __str__(self):
        """Return the tag and the track."""
        return f"{self.tag}: {self.track}"


class TrackExtra(models.Model):
    """A user's own lyrics and video of a track.

    Apart from TrackEntry: having them does not put the track in the library.
    """

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    track = models.ForeignKey(
        MusicTrack,
        on_delete=models.CASCADE,
        related_name="extras",
    )
    lyrics = models.TextField(blank=True)
    # The ID alone, never the address that was pasted.
    youtube_id = models.CharField(max_length=11, blank=True)
    # How much later than the video says the lines come, in milliseconds: a clip
    # may start before the song. Of this video alone.
    lyrics_shift = models.IntegerField(default=0)

    class Meta:
        """One for each user and track."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "track"],
                name="shelfaware_track_extra_unique",
            ),
        ]

    def __str__(self):
        """Return the track."""
        return str(self.track)


class MusicPreference(models.Model):
    """Whether a user wants music at all.

    The other media are switched off in Yamtrack's own table of users.
    """

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    hidden = models.BooleanField(default=False)

    def __str__(self):
        """Return the user and the choice."""
        return f"{self.user}: {'hidden' if self.hidden else 'shown'}"


class EpisodeChoice(models.Model):
    """A season of a service that the user found somewhere else (spec 0025).

    Offered again for the next episodes, never applied by itself.
    """

    title = models.ForeignKey(
        StreamingTitle,
        on_delete=models.CASCADE,
        related_name="episode_choices",
    )
    # The season as the service says it: its name, or else its number.
    season_key = models.CharField(max_length=200, blank=True)
    source = models.CharField(max_length=10)
    media_id = models.CharField(max_length=20)
    season = models.PositiveSmallIntegerField(null=True, blank=True)
    # What is added to the service's episode number; empty when it has none.
    offset = models.IntegerField(null=True, blank=True)

    class Meta:
        """One per title and season."""

        constraints = [
            models.UniqueConstraint(
                fields=["title", "season_key"],
                name="shelfaware_episode_choice_unique",
            ),
        ]

    def __str__(self):
        """Return the title and where its season goes."""
        return f"{self.title}: {self.source} {self.media_id}"


class ListDetails(models.Model):
    """What a list of Yamtrack's has here beside its titles (spec 0026)."""

    class Front(models.TextChoices):
        """Which titles are shown on the card of the list."""

        FIRST = "first"
        NEXT = "next"

    custom_list = models.OneToOneField(
        "lists.CustomList",
        on_delete=models.CASCADE,
        related_name="shelfaware",
    )
    # A goal has both dates; a plain list, neither.
    goal_start = models.DateField(null=True, blank=True)
    goal_end = models.DateField(null=True, blank=True)
    # What was completed before the start counts too.
    count_before = models.BooleanField(default=False)
    # The filters of a list that fills itself; null for one filled by hand.
    rules = models.JSONField(null=True, blank=True)
    front = models.CharField(max_length=5, choices=Front, default=Front.FIRST)

    def __str__(self):
        """Return the list."""
        return f"{self.custom_list}"


class ListSection(models.Model):
    """A part of a list, such as "Fase 1"."""

    custom_list = models.ForeignKey(
        "lists.CustomList",
        on_delete=models.CASCADE,
        related_name="shelfaware_sections",
    )
    name = models.CharField(max_length=100, blank=True)
    position = models.PositiveIntegerField()

    class Meta:
        """In the order given."""

        ordering = ["position", "id"]

    def __str__(self):
        """Return the list and the section."""
        return f"{self.custom_list}: {self.name}"


class ListPlace(models.Model):
    """Where a title stands in a list ordered by hand."""

    list_item = models.OneToOneField(
        "lists.CustomListItem",
        on_delete=models.CASCADE,
        related_name="shelfaware_place",
    )
    section = models.ForeignKey(
        ListSection,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="places",
    )
    position = models.PositiveIntegerField()

    def __str__(self):
        """Return the title and its position."""
        return f"{self.list_item}: {self.position}"


class ListFavorite(models.Model):
    """A list a person marked as favourite."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    custom_list = models.ForeignKey(
        "lists.CustomList",
        on_delete=models.CASCADE,
        related_name="shelfaware_favorites",
    )

    class Meta:
        """One mark per person and list."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "custom_list"],
                name="shelfaware_list_favorite_unique",
            ),
        ]

    def __str__(self):
        """Return who favourited what."""
        return f"{self.user}: {self.custom_list}"


class ListCounted(models.Model):
    """A title a person counted by hand for a goal."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    custom_list = models.ForeignKey(
        "lists.CustomList",
        on_delete=models.CASCADE,
        related_name="shelfaware_counted",
    )
    item = models.ForeignKey(
        "app.Item",
        on_delete=models.CASCADE,
        related_name="shelfaware_counted",
    )
    day = models.DateField()

    class Meta:
        """Once per person, list and title."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "custom_list", "item"],
                name="shelfaware_list_counted_unique",
            ),
        ]

    def __str__(self):
        """Return the title and the list."""
        return f"{self.item}: {self.custom_list}"


class EpisodeNote(models.Model):
    """What the user says of one episode (spec 0030): one, however often watched."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="+",
    )
    # The series, or the anime entry's title.
    item = models.ForeignKey("app.Item", on_delete=models.CASCADE, related_name="+")
    # Of a series only; an anime counts its own episodes, or names a special.
    season = models.PositiveIntegerField(null=True, blank=True)
    number = models.PositiveIntegerField(null=True, blank=True)
    # TheTVDB's id of a special of an anime.
    special = models.PositiveBigIntegerField(null=True, blank=True)
    score = models.DecimalField(
        null=True,
        blank=True,
        max_digits=3,
        decimal_places=1,
    )
    note = models.TextField(blank=True)
    favorite = models.BooleanField(default=False)
    changed_at = models.DateTimeField(default=timezone.now)

    class Meta:
        """One per person and episode."""

        constraints = [
            models.UniqueConstraint(
                fields=["user", "item", "season", "number"],
                condition=models.Q(season__isnull=False),
                name="shelfaware_episode_note_of_season",
            ),
            models.UniqueConstraint(
                fields=["user", "item", "number"],
                condition=models.Q(season__isnull=True, special__isnull=True),
                name="shelfaware_episode_note_of_number",
            ),
            models.UniqueConstraint(
                fields=["user", "item", "special"],
                condition=models.Q(special__isnull=False),
                name="shelfaware_episode_note_of_special",
            ),
        ]

    def __str__(self):
        """Return the title and the episode."""
        return f"{self.item} {self.season}x{self.number or self.special}"
