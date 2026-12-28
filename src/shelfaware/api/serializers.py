from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import serializers

from app.models import Status
from shelfaware import states
from shelfaware.api.music import PlacedSongSerializer, ScoreField
from shelfaware.catalogue import default_source
from shelfaware.completion import COLLECTION, EXPANSION, NEXT, SEQUEL
from shelfaware.details import EXTRAS
from shelfaware.discover import BASES, MEDIA, MODES, ORIGINS, TIMES
from shelfaware.gallery import KINDS
from shelfaware.library import (
    LIBRARY_TYPES,
    QUICK_ACTIONS,
    SORTS,
    enabled_types,
)
from shelfaware.music import shelf

OLDEST_YEAR = 1900
# Read by the schema settings too, to name the generated types.
SHELF_BASES = [base for base in BASES if base != "mixed"]


class MeSerializer(serializers.ModelSerializer):
    """The authenticated user."""

    media_types = serializers.SerializerMethodField()
    last_search_type = serializers.CharField(read_only=True)
    track_time = serializers.SerializerMethodField()
    music = serializers.SerializerMethodField()

    class Meta:
        """Meta options."""

        model = get_user_model()
        fields = [
            "id",
            "username",
            "media_types",
            "last_search_type",
            "track_time",
            "music",
        ]

    def get_track_time(self, _) -> bool:
        """Tell whether dates carry the time of day."""
        return settings.TRACK_TIME

    def get_media_types(self, user) -> list[str]:
        """Return the media types the user keeps enabled."""
        return enabled_types(user)

    def get_music(self, user) -> bool:
        """Tell whether the user keeps music shown."""
        return shelf.shown(user)


class LibraryQuerySerializer(serializers.Serializer):
    """Query string of the library endpoint."""

    media = serializers.ChoiceField(choices=LIBRARY_TYPES, required=False)
    limit = serializers.IntegerField(min_value=1, max_value=60, default=40)
    offset = serializers.IntegerField(min_value=0, default=0)
    sort = serializers.ChoiceField(choices=SORTS, default="touched")
    songs = serializers.BooleanField(
        default=False,
        help_text="Without `media`: the hearted and scored songs go among the titles.",
    )
    q = serializers.CharField(required=False, allow_blank=True, max_length=200)
    status = serializers.ListField(
        child=serializers.ChoiceField(choices=states.SHOWN),
        required=False,
    )
    min_score = serializers.FloatField(required=False, min_value=0, max_value=10)
    unrated = serializers.BooleanField(required=False)
    favorite = serializers.BooleanField(required=False)
    finished = serializers.BooleanField(
        required=False,
        help_text="Only titles with a finish date.",
    )
    list = serializers.IntegerField(
        required=False,
        min_value=1,
        help_text="Only titles on this list of the user's.",
    )
    tag = serializers.ListField(
        child=serializers.CharField(max_length=40),
        required=False,
        help_text="Titles must have every tag given.",
    )
    genre = serializers.ListField(
        child=serializers.CharField(max_length=100),
        required=False,
        help_text="Titles of any of these genres, named as the source names them.",
    )
    year_from = serializers.IntegerField(required=False, min_value=1500, max_value=2100)
    year_to = serializers.IntegerField(required=False, min_value=1500, max_value=2100)
    studio = serializers.ListField(
        child=serializers.CharField(max_length=200),
        required=False,
        help_text="Anime, films and series of any of these, however written.",
    )
    developer = serializers.ListField(
        child=serializers.CharField(max_length=200),
        required=False,
        help_text="Games developed by any of these.",
    )
    publisher = serializers.ListField(
        child=serializers.CharField(max_length=200),
        required=False,
        help_text="Games published by any of these.",
    )
    platform = serializers.ListField(
        child=serializers.CharField(max_length=100),
        required=False,
        help_text="Games that exist on any of these.",
    )
    played_on = serializers.ListField(
        child=serializers.CharField(max_length=100),
        required=False,
        help_text="Games marked as played on any of these.",
    )
    steam = serializers.BooleanField(
        required=False,
        help_text="Only the games on the user's Steam.",
    )


class FacetsQuerySerializer(serializers.Serializer):
    """Query string of what the library can be filtered by."""

    media = serializers.ChoiceField(choices=LIBRARY_TYPES, required=False)


class FacetsSerializer(serializers.Serializer):
    """What the user's titles can be filtered by."""

    genres = serializers.ListField(child=serializers.CharField())
    studios = serializers.ListField(child=serializers.CharField())
    developers = serializers.ListField(child=serializers.CharField())
    publishers = serializers.ListField(child=serializers.CharField())
    platforms = serializers.ListField(child=serializers.CharField())
    played_on = serializers.ListField(child=serializers.CharField())
    steam = serializers.BooleanField(help_text="Some of them are on their Steam.")
    first_year = serializers.IntegerField(allow_null=True)
    last_year = serializers.IntegerField(allow_null=True)


class CoverColorsSerializer(serializers.Serializer):
    """Colours taken from a cover, used to draw the book spine."""

    background = serializers.CharField()
    accent = serializers.CharField()
    text = serializers.CharField()


class AverageSerializer(serializers.Serializer):
    """A score calculated from what is under it (spec 0030)."""

    score = serializers.FloatField()
    count = serializers.IntegerField()
    of = serializers.ChoiceField(choices=["episodes", "seasons"])


class AnimeCardSerializer(serializers.Serializer):
    """What the card of an anime of several entries shows (spec 0020)."""

    key = serializers.CharField(help_text="Stays when the current entry changes.")
    name = serializers.CharField()
    image = serializers.URLField(allow_null=True)
    colors = CoverColorsSerializer(allow_null=True)
    score = serializers.FloatField(allow_null=True, help_text="Of its seasons.")
    averaged = serializers.BooleanField(
        required=False,
        help_text="No season was scored: it is all from episodes.",
    )
    favorite = serializers.BooleanField(
        help_text="Another entry of it is a favourite.",
    )
    position = serializers.IntegerField(
        allow_null=True,
        help_text="Which season the current entry is; null for a film or extra.",
    )
    seasons = serializers.IntegerField(help_text="Also those not in the library.")
    entries = serializers.IntegerField(help_text="Those in the library.")


class TitleSerializer(serializers.Serializer):
    """One title of the library."""

    id = serializers.IntegerField()
    media_type = serializers.ChoiceField(choices=LIBRARY_TYPES)
    source = serializers.CharField()
    media_id = serializers.CharField()
    title = serializers.CharField()
    english = serializers.CharField(
        required=False,
        help_text="Name in English when it is another; only when searching by name.",
    )
    image = serializers.URLField(allow_null=True)
    status = serializers.ChoiceField(choices=states.SHOWN)
    score = serializers.FloatField(allow_null=True, help_text="The user's.")
    average = AverageSerializer(
        required=False,
        help_text="Calculated from the episodes or seasons under it, when any.",
    )
    progress = serializers.IntegerField()
    finished_at = serializers.DateTimeField(allow_null=True)
    added_at = serializers.DateTimeField(help_text="When the latest entry was made.")
    quick_action = serializers.ChoiceField(
        choices=sorted(set(QUICK_ACTIONS.values())),
        allow_null=True,
    )
    yamtrack_url = serializers.CharField()
    colors = CoverColorsSerializer(allow_null=True)
    favorite = serializers.BooleanField()
    tags = serializers.ListField(child=serializers.CharField())
    played_on = serializers.ListField(
        child=serializers.CharField(),
        help_text="Games only: the platforms the user played it on.",
    )
    next_episode = serializers.IntegerField(
        required=False,
        help_text="Anime only: the episode after the highest one watched.",
    )
    on_steam = serializers.BooleanField(help_text="It is on the user's Steam.")
    steam_last_played = serializers.DateTimeField(
        allow_null=True,
        help_text="When Steam says it was last played.",
    )
    group = AnimeCardSerializer(
        required=False,
        help_text=(
            "Only in lists, for a card of several entries of one anime; the "
            "rest of the title is the current entry's."
        ),
    )
    moved = serializers.BooleanField(
        required=False,
        help_text="Only in lists: the user corrected which anime it goes with.",
    )


class LibrarySerializer(serializers.Serializer):
    """Response of the library endpoint."""

    results = TitleSerializer(many=True)
    songs = PlacedSongSerializer(many=True)
    total = serializers.IntegerField(help_text="Titles that pass the filters.")
    library_total = serializers.IntegerField(help_text="Titles without filters.")
    next_offset = serializers.IntegerField(allow_null=True)
    outside_list = serializers.IntegerField(
        allow_null=True,
        help_text="With `list`: its entries that are not in the library.",
    )
    media_types = serializers.ListField(
        child=serializers.ChoiceField(choices=LIBRARY_TYPES),
        help_text="Enabled types that have at least one title.",
    )


class SectionSerializer(serializers.Serializer):
    """One section of Início."""

    id = serializers.CharField(
        help_text='"continue", "releases", "planned", "recent", "favorites" '
        'or "list:<id>".',
    )
    name = serializers.CharField(allow_null=True, help_text="The name of a list.")


class HomeSectionsSerializer(serializers.Serializer):
    """The sections to keep on Início, in order."""

    sections = serializers.ListField(
        child=serializers.CharField(max_length=40),
        max_length=100,
    )

    def validate_sections(self, value):
        """Refuse a section named twice."""
        if len(set(value)) != len(value):
            msg = "a section is repeated"
            raise serializers.ValidationError(msg)
        return value


class HomeLayoutSerializer(serializers.Serializer):
    """The sections of Início."""

    sections = SectionSerializer(many=True, help_text="In the order they are shown.")
    available = SectionSerializer(many=True, help_text="Those that can be added.")
    songs = serializers.BooleanField(help_text="There are songs to show.")
    media_types = serializers.ListField(
        child=serializers.ChoiceField(choices=LIBRARY_TYPES),
        help_text="Enabled types that have at least one title.",
    )


class MediaQuerySerializer(serializers.Serializer):
    """The media chosen for a section of Início; all when absent."""

    media = serializers.ChoiceField(choices=LIBRARY_TYPES, required=False)


class MonthQuerySerializer(MediaQuerySerializer):
    """Query string of "Seu mês"."""

    month = serializers.DateField(
        required=False,
        input_formats=["%Y-%m"],
        help_text="YYYY-MM; the current month when absent.",
    )

    def validate_month(self, value):
        """Accept months already begun, of a reasonable past."""
        if value > timezone.localdate() or value.year < OLDEST_YEAR:
            msg = "no such month"
            raise serializers.ValidationError(msg)
        return value


class MonthPartSerializer(serializers.Serializer):
    """What one media type added to a day."""

    media_type = serializers.ChoiceField(choices=LIBRARY_TYPES)
    amount = serializers.IntegerField(
        help_text="Films or episodes; minutes of a game; chapters, pages or plays.",
    )
    minutes = serializers.IntegerField(
        help_text="Time spent, of what has a known duration.",
    )


class MonthDaySerializer(serializers.Serializer):
    """A day with something recorded."""

    day = serializers.IntegerField()
    parts = MonthPartSerializer(many=True)


class MonthNumbersSerializer(serializers.Serializer):
    """One month: its days and what cannot be read from them."""

    score = serializers.FloatField(
        allow_null=True,
        help_text="Average current score of the titles with activity.",
    )
    missing = serializers.IntegerField(
        help_text="Films and episodes counted without a known duration.",
    )
    days = MonthDaySerializer(many=True)


class MonthSerializer(serializers.Serializer):
    """The month asked for on "Seu mês" and the one before."""

    month = serializers.DateField(help_text="Its first day.")
    today = serializers.DateField(help_text="In the server's time zone.")
    current = MonthNumbersSerializer()
    previous = MonthNumbersSerializer()


class CalendarQuerySerializer(MediaQuerySerializer):
    """Query string of Calendário."""

    month = serializers.DateField(
        required=False,
        input_formats=["%Y-%m"],
        help_text="YYYY-MM; the current month when absent.",
    )

    def validate_month(self, value):
        """Accept any month of a reasonable past or future."""
        if not OLDEST_YEAR <= value.year <= timezone.localdate().year + 10:
            msg = "no such month"
            raise serializers.ValidationError(msg)
        return value


class CalendarTitleSerializer(serializers.Serializer):
    """What draws and opens one title of the calendar."""

    id = serializers.IntegerField()
    media_type = serializers.ChoiceField(choices=LIBRARY_TYPES)
    source = serializers.CharField()
    media_id = serializers.CharField()
    title = serializers.CharField()
    image = serializers.URLField(allow_null=True)
    colors = CoverColorsSerializer(allow_null=True)
    yamtrack_url = serializers.CharField()


class CalendarEpisodeSerializer(serializers.Serializer):
    """One episode watched."""

    season = serializers.IntegerField()
    number = serializers.IntegerField()


class CalendarDoneSerializer(serializers.Serializer):
    """What was consumed of one title on one day."""

    title = serializers.IntegerField(help_text="Its id in `titles`.")
    amount = serializers.IntegerField(
        help_text="Films or episodes; minutes for a game; chapters, pages or plays.",
    )
    minutes = serializers.IntegerField(allow_null=True)
    episodes = CalendarEpisodeSerializer(many=True, help_text="Of a series.")
    first = serializers.IntegerField(
        allow_null=True,
        help_text="With `last`: the numbers the progress went through.",
    )
    last = serializers.IntegerField(allow_null=True)
    numbers = serializers.ListField(
        child=serializers.IntegerField(),
        help_text="Anime only: the episodes watched, which may skip some.",
    )
    finished = serializers.BooleanField()
    score = serializers.FloatField(
        allow_null=True,
        help_text="Only on the day it was finished.",
    )


class CalendarReleaseSerializer(serializers.Serializer):
    """Something that comes out on one day."""

    title = serializers.IntegerField(help_text="Its id in `titles`.")
    season = serializers.IntegerField(allow_null=True)
    number = serializers.IntegerField(allow_null=True)
    time = serializers.DateTimeField(allow_null=True)
    seen = serializers.BooleanField()
    can_mark = serializers.BooleanField(
        help_text="A released episode that can be recorded from the calendar.",
    )
    status = serializers.ChoiceField(
        choices=states.SHOWN,
        allow_null=True,
        help_text="With `can_mark`: the title's status before marking.",
    )


class CalendarGoalSerializer(serializers.Serializer):
    """A goal that ends on the day."""

    id = serializers.IntegerField()
    name = serializers.CharField()


class CalendarDaySerializer(serializers.Serializer):
    """One day with something on it."""

    date = serializers.DateField()
    done = CalendarDoneSerializer(many=True)
    releases = CalendarReleaseSerializer(many=True)
    added = serializers.ListField(
        child=serializers.IntegerField(),
        help_text="Titles that entered the list to see.",
    )
    goals = CalendarGoalSerializer(many=True)


class CalendarSerializer(serializers.Serializer):
    """A month of Calendário."""

    month = serializers.DateField(help_text="Its first day.")
    today = serializers.DateField(help_text="In the server's time zone.")
    week_start = serializers.ChoiceField(choices=["monday", "sunday"])
    feed_url = serializers.CharField(
        help_text="The user's iCalendar address; it carries their secret token.",
    )
    titles = CalendarTitleSerializer(many=True)
    days = CalendarDaySerializer(many=True)


class ContinueQuerySerializer(MediaQuerySerializer):
    """Query string of "Continuar"."""

    keep = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        max_length=40,
        required=False,
        help_text="Titles already on screen: these come back, in this order.",
    )


# Named in SPECTACULAR_SETTINGS, as another field is called "state" too.
STEP_STATES = [
    (state, state) for state in ("next", "time_left", "up_to_date", "unknown", "done")
]


class NextStepSerializer(serializers.Serializer):
    """What comes next on a title, and how far the user is."""

    state = serializers.ChoiceField(choices=STEP_STATES)
    season = serializers.IntegerField(allow_null=True)
    number = serializers.IntegerField(
        allow_null=True,
        help_text=(
            "The one to watch or read; minutes to go on time_left; when "
            "unknown, the last one done."
        ),
    )
    ratio = serializers.FloatField(allow_null=True, help_text="From 0 to 1.")


class ContinueTitleSerializer(TitleSerializer):
    """A title on "Continuar"."""

    next = NextStepSerializer()


class ContinueSerializer(serializers.Serializer):
    """What to continue."""

    results = ContinueTitleSerializer(many=True)
    total = serializers.IntegerField(help_text="Including those left out.")


class ReleaseSerializer(serializers.Serializer):
    """The next release of one title."""

    title = TitleSerializer()
    date = serializers.DateField()
    time = serializers.DateTimeField(
        allow_null=True,
        help_text="Null when only the day is known.",
    )
    season = serializers.IntegerField(allow_null=True)
    number = serializers.IntegerField(
        allow_null=True,
        help_text="Episode, chapter or issue.",
    )
    part = serializers.CharField(
        allow_null=True,
        help_text="On a card of an anime, the entry the release is of.",
    )


class ReleasesSerializer(serializers.Serializer):
    """What comes out next."""

    results = ReleaseSerializer(many=True)
    today = serializers.DateField(help_text="In the server's time zone.")
    week_start = serializers.ChoiceField(choices=["monday", "sunday"])


class TitleChangeSerializer(serializers.Serializer):
    """What can be changed on a title; only the fields sent are touched."""

    status = serializers.ChoiceField(choices=states.SHOWN, required=False)
    score = serializers.FloatField(
        required=False,
        allow_null=True,
        min_value=0,
        max_value=10,
        help_text="Null removes the score.",
    )
    favorite = serializers.BooleanField(required=False)
    tags = serializers.ListField(
        child=serializers.CharField(max_length=40),
        max_length=20,
        required=False,
    )
    played_on = serializers.ListField(
        child=serializers.CharField(max_length=100),
        max_length=30,
        required=False,
        help_text="Games only: the platforms the user played it on.",
    )
    date = serializers.DateTimeField(
        required=False,
        allow_null=True,
        help_text="With a status of completed: when it was, null for unknown.",
    )

    def validate_score(self, value):
        """Keep one decimal, what Yamtrack stores."""
        return None if value is None else round(value, 1)


class ProgressSerializer(serializers.Serializer):
    """Body of a quick action."""

    amount = serializers.IntegerField(
        required=False,
        min_value=1,
        max_value=100_000,
        help_text="Minutes for games, pages for books; ignored by the others.",
    )
    date = serializers.DateTimeField(
        required=False,
        allow_null=True,
        help_text="When it was seen, null for unknown; absent means now.",
    )
    to = serializers.IntegerField(
        required=False,
        min_value=0,
        max_value=100_000,
        help_text="Anime only: the episode watched up to.",
    )


class RecordedSerializer(serializers.Serializer):
    """What a quick action did and how to reverse it."""

    title = TitleSerializer()
    season = serializers.IntegerField(required=False)
    episode = serializers.IntegerField(
        required=False,
        help_text="Also the chapter, issue or play reached.",
    )
    amount = serializers.IntegerField(
        required=False,
        help_text="Minutes or pages added.",
    )
    undo = serializers.CharField(help_text="Send back to reverse the action.")


class UndoSerializer(serializers.Serializer):
    """Body of an undo."""

    token = serializers.CharField()


class SearchQuerySerializer(serializers.Serializer):
    """Query string of the catalogue search."""

    media = serializers.ChoiceField(choices=LIBRARY_TYPES)
    q = serializers.CharField(max_length=200)
    page = serializers.IntegerField(min_value=1, max_value=500, default=1)


class SearchResultSerializer(serializers.Serializer):
    """A title found in the online catalogue."""

    media_type = serializers.ChoiceField(choices=LIBRARY_TYPES)
    source = serializers.CharField()
    media_id = serializers.CharField()
    title = serializers.CharField()
    english = serializers.CharField(required=False, help_text="When it is another.")
    year = serializers.IntegerField(required=False)
    unreleased = serializers.BooleanField(required=False)
    image = serializers.URLField(allow_null=True)
    item_id = serializers.IntegerField(allow_null=True)
    status = serializers.ChoiceField(
        choices=states.SHOWN,
        allow_null=True,
        help_text="Set when the title is already in the library.",
    )
    yamtrack_url = serializers.CharField()


class SearchSerializer(serializers.Serializer):
    """A page of catalogue results."""

    page = serializers.IntegerField()
    total_pages = serializers.IntegerField()
    results = SearchResultSerializer(many=True)


class AddSerializer(serializers.Serializer):
    """A title of the catalogue to put in the library."""

    media_type = serializers.ChoiceField(choices=LIBRARY_TYPES)
    source = serializers.CharField(max_length=20)
    # The id goes into the provider's address: letters and digits only.
    media_id = serializers.RegexField(r"^[A-Za-z0-9]+\Z", max_length=40)
    status = serializers.ChoiceField(choices=states.SHOWN, default=Status.PLANNING)
    score = serializers.IntegerField(
        min_value=1,
        max_value=10,
        required=False,
        allow_null=True,
    )
    date = serializers.DateTimeField(
        required=False,
        allow_null=True,
        help_text="When it was watched; null, unknown; absent, as usual.",
    )

    def validate_date(self, value):
        """Refuse a viewing that has not happened yet."""
        if value and value > timezone.now() + timedelta(days=1):
            msg = "in the future"
            raise serializers.ValidationError(msg)
        return value

    def validate(self, data):
        """Accept only the provider the search uses."""
        if data["source"] != default_source(data["media_type"]):
            raise serializers.ValidationError({"source": "not searched"})
        return data


class AddedSerializer(serializers.Serializer):
    """The title added, or the one that was already there."""

    title = TitleSerializer()
    entry_id = serializers.IntegerField(
        allow_null=True,
        help_text="Null when nothing was created, so there is nothing to undo.",
    )


class ListSerializer(serializers.Serializer):
    """One of the user's lists, seen from a title."""

    id = serializers.IntegerField()
    name = serializers.CharField()
    has_item = serializers.BooleanField()


class ListMembershipSerializer(serializers.Serializer):
    """The lists a title can be in."""

    results = ListSerializer(many=True)


class TagListSerializer(serializers.Serializer):
    """The user's tags."""

    results = serializers.ListField(child=serializers.CharField())


class ViewingSerializer(serializers.Serializer):
    """One entry of a title: one viewing or playthrough."""

    id = serializers.IntegerField()
    status = serializers.ChoiceField(choices=states.SHOWN)
    score = serializers.FloatField(allow_null=True)
    progress = serializers.IntegerField()
    start_date = serializers.DateTimeField(allow_null=True)
    end_date = serializers.DateTimeField(allow_null=True)
    notes = serializers.CharField(allow_blank=True)


class SessionSerializer(serializers.Serializer):
    """The last time a game was played."""

    date = serializers.DateTimeField()
    minutes = serializers.IntegerField()


class NumbersSerializer(serializers.Serializer):
    """What the user did with a title, summed up. Games count in minutes."""

    times = serializers.IntegerField(help_text="Completed viewings.")
    watched = serializers.IntegerField(
        help_text="Episodes, or minutes played, this time around.",
    )
    consumed = serializers.IntegerField(help_text="The same, repeats included.")
    first = serializers.DateTimeField(allow_null=True)
    last = serializers.DateTimeField(allow_null=True)
    this_week = serializers.IntegerField(allow_null=True)
    last_session = SessionSerializer(allow_null=True)


class AchievementSerializer(serializers.Serializer):
    """One achievement of a game on the user's Steam."""

    name_pt = serializers.CharField()
    name_en = serializers.CharField()
    description_pt = serializers.CharField(allow_blank=True)
    description_en = serializers.CharField(allow_blank=True)
    hidden = serializers.BooleanField(help_text="Secret until unlocked.")
    unlocked = serializers.BooleanField()
    unlocked_at = serializers.DateTimeField(allow_null=True)
    icon = serializers.URLField(allow_null=True)
    rarity = serializers.FloatField(
        allow_null=True,
        help_text="Percent of players with it.",
    )


class AchievementsSerializer(serializers.Serializer):
    """The achievements of a game, as last read from Steam."""

    unlocked = serializers.IntegerField()
    total = serializers.IntegerField()
    updated_at = serializers.DateTimeField()
    items = AchievementSerializer(
        many=True,
        help_text="Unlocked ones first, the latest first.",
    )


class TitleCardSerializer(serializers.Serializer):
    """A related title, with what the user already has of it."""

    media_type = serializers.ChoiceField(choices=LIBRARY_TYPES)
    source = serializers.CharField()
    media_id = serializers.CharField()
    title = serializers.CharField()
    image = serializers.URLField(allow_null=True)
    item_id = serializers.IntegerField(allow_null=True)
    status = serializers.ChoiceField(choices=states.SHOWN, allow_null=True)
    progress = serializers.IntegerField(allow_null=True)
    finished_at = serializers.DateTimeField(allow_null=True)
    release_date = serializers.CharField(allow_null=True)


class AnimeEntrySerializer(TitleCardSerializer):
    """An entry of an anime, in the selector of the title page."""

    part = serializers.ChoiceField(choices=["seasons", "films", "extras"])
    kind = serializers.CharField(allow_blank=True, help_text="MyAnimeList's format.")
    out = serializers.BooleanField(help_text="It was released.")
    score = serializers.FloatField(allow_null=True)
    averaged = serializers.BooleanField(
        required=False,
        help_text="The score is from its episodes, not given to it.",
    )


class AnimeGroupSerializer(serializers.Serializer):
    """The anime an entry is part of (spec 0020)."""

    key = serializers.CharField()
    name = serializers.CharField()
    score = serializers.FloatField(allow_null=True, help_text="Of its seasons.")
    averaged = serializers.BooleanField(
        required=False,
        help_text="No season was scored: it is all from episodes.",
    )
    entries = AnimeEntrySerializer(many=True, help_text="In the order of release.")


class TitleDataSerializer(serializers.Serializer):
    """What the user did with a title."""

    track_time = serializers.BooleanField(
        help_text="Whether dates carry a time of day.",
    )
    title = TitleSerializer(
        allow_null=True,
        help_text="Null when not in the library.",
    )
    viewings = ViewingSerializer(many=True, help_text="Latest first.")
    numbers = NumbersSerializer(allow_null=True)
    achievements = AchievementsSerializer(allow_null=True)
    group = AnimeGroupSerializer(
        allow_null=True,
        help_text="Null unless it is an anime of several entries.",
    )
    moved = serializers.BooleanField(
        help_text="The user corrected which anime it goes with.",
    )


class AnimeMoveSerializer(serializers.Serializer):
    """Body of a correction: the title to go with, or null for a card of its own."""

    def get_fields(self):
        """Name a field "with", which Python keeps for itself."""
        return {"with": serializers.IntegerField(allow_null=True, min_value=1)}


class AnimeMovedSerializer(serializers.Serializer):
    """A correction made, and what takes it back."""

    undo = serializers.CharField()


# Named in SPECTACULAR_SETTINGS, as another field is called "kind" too.
EXTRA_KINDS = [(kind, kind) for _, kind in EXTRAS]


class ExtraSerializer(TitleCardSerializer):
    """An expansion or another edition of a game."""

    kind = serializers.ChoiceField(choices=EXTRA_KINDS)


class SequenceSerializer(serializers.Serializer):
    """A collection or series of titles, in release order."""

    name = serializers.CharField()
    items = TitleCardSerializer(many=True)


class VideoSerializer(serializers.Serializer):
    """A trailer or another video of a title, on YouTube."""

    name = serializers.CharField(allow_blank=True)
    youtube_id = serializers.CharField()
    kind = serializers.ChoiceField(choices=KINDS)
    language = serializers.CharField(
        allow_null=True,
        help_text="pt or en; null when the provider does not say.",
    )


class PictureSerializer(serializers.Serializer):
    """A picture of a title, small and large."""

    small = serializers.URLField()
    large = serializers.URLField()
    upright = serializers.BooleanField(help_text="Taller than wide, as a cover.")


class GallerySerializer(serializers.Serializer):
    """Videos and pictures of a title."""

    videos = VideoSerializer(many=True)
    pictures = PictureSerializer(many=True)


class LinkSerializer(serializers.Serializer):
    """A page about the title elsewhere."""

    name = serializers.CharField()
    url = serializers.URLField()


class CastSerializer(serializers.Serializer):
    """Someone in the cast, or a character of an anime."""

    name = serializers.CharField(
        allow_blank=True,
        help_text="Blank for a character whose voice is not known.",
    )
    character = serializers.CharField(allow_blank=True)
    image = serializers.URLField(
        allow_null=True,
        help_text="Of the person; for an anime, of the character.",
    )


class EpisodeCreditsSerializer(serializers.Serializer):
    """What TMDB and IMDb say of one episode; empty lists where nothing is said."""

    score = serializers.FloatField(allow_null=True, help_text="IMDb's, of 10.")
    votes = serializers.IntegerField()
    score_url = serializers.URLField(allow_null=True)
    directors = serializers.ListField(child=serializers.CharField())
    writers = serializers.ListField(child=serializers.CharField())
    storyboard = serializers.ListField(child=serializers.CharField())
    animation = serializers.ListField(
        child=serializers.CharField(),
        help_text="Animation directors.",
    )
    cast = CastSerializer(many=True)
    guests = CastSerializer(many=True)
    pictures = PictureSerializer(many=True)
    videos = VideoSerializer(many=True)
    source_url = serializers.URLField(allow_null=True)


class CastSourceSerializer(serializers.Serializer):
    """Who has to be credited for the cast."""

    name = serializers.CharField()
    url = serializers.URLField()


class ServiceSerializer(serializers.Serializer):
    """A service where the title can be watched."""

    name = serializers.CharField()
    logo = serializers.URLField(allow_null=True)
    kinds = serializers.ListField(
        child=serializers.ChoiceField(
            choices=["subscription", "free", "rent", "buy"],
        ),
    )


class ProvidersSerializer(serializers.Serializer):
    """Where to watch; a null region means the user has not chosen one."""

    region = serializers.CharField(allow_null=True)
    services = ServiceSerializer(many=True)


class TimeToBeatSerializer(serializers.Serializer):
    """Minutes to finish a game."""

    story = serializers.IntegerField(allow_null=True)
    normal = serializers.IntegerField(allow_null=True)
    complete = serializers.IntegerField(allow_null=True)


class SeasonSerializer(serializers.Serializer):
    """A season and how much of it was watched."""

    number = serializers.IntegerField(help_text="0 holds the specials.")
    name = serializers.CharField(allow_blank=True)
    episodes = serializers.IntegerField()
    watched = serializers.IntegerField()
    first_air_date = serializers.CharField(allow_null=True)


class NextAiringSerializer(serializers.Serializer):
    """The next episode still to air."""

    season = serializers.IntegerField()
    episode = serializers.IntegerField()
    title = serializers.CharField(allow_blank=True)
    air_date = serializers.CharField(allow_null=True)


class UpNextSerializer(NextAiringSerializer):
    """The episode the quick action would record."""

    released = serializers.BooleanField()
    seen = serializers.BooleanField(help_text="Recording it would be a rewatch.")


class NextPartSerializer(TitleCardSerializer):
    """The movie that continues this one."""


class TitleInfoSerializer(serializers.Serializer):
    """What the provider says about a title."""

    title = serializers.CharField()
    image = serializers.URLField(allow_null=True)
    synopsis = serializers.CharField(allow_null=True)
    genres = serializers.ListField(child=serializers.CharField())
    score = serializers.FloatField(allow_null=True)
    score_count = serializers.IntegerField(allow_null=True)
    source_name = serializers.CharField()
    source_url = serializers.CharField(allow_null=True)
    external_links = LinkSerializer(many=True)
    release_date = serializers.CharField(allow_null=True)
    runtime_minutes = serializers.IntegerField(allow_null=True)
    episodes = serializers.IntegerField(allow_null=True)
    format = serializers.CharField(allow_null=True)
    airing_status = serializers.CharField(allow_null=True)
    studios = serializers.ListField(child=serializers.CharField())
    developers = serializers.ListField(child=serializers.CharField())
    publishers = serializers.ListField(child=serializers.CharField())
    languages = serializers.ListField(child=serializers.CharField())
    platforms = serializers.ListField(child=serializers.CharField())
    country = serializers.CharField(allow_null=True)
    cast = CastSerializer(many=True)
    cast_source = CastSourceSerializer(allow_null=True)
    sequence = SequenceSerializer(allow_null=True)
    extras = ExtraSerializer(many=True)
    gallery = GallerySerializer(
        allow_null=True,
        help_text="Null when there is none, or it is not a game.",
    )
    related = TitleCardSerializer(many=True)
    similar = TitleCardSerializer(many=True)
    providers = ProvidersSerializer(allow_null=True)
    time_to_beat = TimeToBeatSerializer(allow_null=True)
    seasons = SeasonSerializer(many=True)
    up_next = UpNextSerializer(allow_null=True)
    next_airing = NextAiringSerializer(allow_null=True)
    next_part = NextPartSerializer(allow_null=True)


class EpisodeViewingSerializer(serializers.Serializer):
    """One time an episode was watched."""

    id = serializers.IntegerField()
    end_date = serializers.DateTimeField(allow_null=True)


class EpisodeSerializer(serializers.Serializer):
    """An episode and the user's viewings of it, the latest first."""

    number = serializers.IntegerField()
    title = serializers.CharField(allow_blank=True)
    overview = serializers.CharField(allow_blank=True)
    air_date = serializers.CharField(allow_null=True)
    released = serializers.BooleanField(help_text="Counts as already out.")
    can_mark = serializers.BooleanField(
        help_text="Every episode but one announced for a later day.",
    )
    runtime_minutes = serializers.IntegerField(allow_null=True)
    image = serializers.URLField(allow_null=True)
    viewings = EpisodeViewingSerializer(many=True)
    code = serializers.CharField(help_text="How the address of its page names it.")
    score = serializers.FloatField(allow_null=True, help_text="The user's.")
    favorite = serializers.BooleanField()


class OrphanSerializer(serializers.Serializer):
    """Viewings of an episode the provider no longer lists."""

    number = serializers.IntegerField()
    viewings = EpisodeViewingSerializer(many=True)


class SeasonScoreSerializer(serializers.Serializer):
    """The score of a season of a series."""

    score = serializers.FloatField(allow_null=True, help_text="The user's.")
    average = AverageSerializer(allow_null=True, help_text="Of its episodes.")
    can_score = serializers.BooleanField(help_text="Something of it was watched.")


class SeasonScoreChangeSerializer(serializers.Serializer):
    """Give a season a score; null takes it away."""

    score = ScoreField()


class SeasonEpisodesSerializer(SeasonScoreSerializer):
    """The episodes of one season."""

    number = serializers.IntegerField()
    episodes = EpisodeSerializer(many=True)
    orphans = OrphanSerializer(many=True)


class AnimeEpisodeSerializer(EpisodeSerializer):
    """An episode of an anime, or a special of its series."""

    special = serializers.IntegerField(
        allow_null=True,
        help_text="The id of a special; null for an episode of the season.",
    )
    seen = serializers.BooleanField(
        help_text="Watched in the latest entry; `viewings` has those of all.",
    )


class AnimeEpisodesSerializer(serializers.Serializer):
    """The episodes of one anime of MyAnimeList."""

    episodes = AnimeEpisodeSerializer(many=True)
    specials = AnimeEpisodeSerializer(many=True)
    next = serializers.IntegerField(
        allow_null=True,
        help_text="The released episode after the highest one watched.",
    )
    failed = serializers.BooleanField(help_text="TheTVDB did not answer.")
    source_url = serializers.URLField(
        allow_null=True,
        help_text="Where the texts and pictures are from; its terms ask for the link.",
    )


class EpisodeRecordSerializer(serializers.Serializer):
    """What the user says of an episode."""

    score = serializers.FloatField(allow_null=True)
    note = serializers.CharField(allow_blank=True)
    favorite = serializers.BooleanField()


class EpisodeChangeSerializer(serializers.Serializer):
    """Change what is said of an episode; only what is sent changes."""

    score = ScoreField(required=False)
    note = serializers.CharField(required=False, allow_blank=True, max_length=5000)
    favorite = serializers.BooleanField(required=False)


class SiblingSerializer(serializers.Serializer):
    """One of the episodes beside the page's, in its season."""

    code = serializers.CharField()
    number = serializers.IntegerField()
    title = serializers.CharField(allow_blank=True)
    image = serializers.URLField(allow_null=True)
    seen = serializers.BooleanField()
    score = serializers.FloatField(allow_null=True, help_text="The user's.")


class EpisodePageSerializer(serializers.Serializer):
    """The page of one episode."""

    media_type = serializers.ChoiceField(choices=["tv", "anime"])
    source = serializers.CharField()
    media_id = serializers.CharField()
    title = serializers.CharField(allow_blank=True)
    image = serializers.CharField(allow_null=True)
    season = serializers.IntegerField(allow_null=True, help_text="Of a series.")
    episode = AnimeEpisodeSerializer()
    record = EpisodeRecordSerializer(
        allow_null=True,
        help_text="Null when the title is not in the library.",
    )
    can_record = serializers.BooleanField()
    siblings = SiblingSerializer(
        many=True,
        help_text="Of the season, this one too; a part of it when very long.",
    )
    previous = serializers.CharField(allow_null=True)
    next = serializers.CharField(allow_null=True)
    source_url = serializers.URLField(allow_null=True)
    failed = serializers.BooleanField(help_text="The source did not answer.")


class LanguageSerializer(serializers.Serializer):
    """The language of the screen."""

    lang = serializers.CharField(required=False, default="en", max_length=10)


class EpisodeDateSerializer(serializers.Serializer):
    """A corrected viewing date."""

    end_date = serializers.DateTimeField(allow_null=True)


class EntryChangeSerializer(serializers.Serializer):
    """What can be changed on one viewing; only the fields sent are touched."""

    start_date = serializers.DateTimeField(required=False, allow_null=True)
    end_date = serializers.DateTimeField(required=False, allow_null=True)
    notes = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=20_000,
        trim_whitespace=False,
    )
    progress = serializers.IntegerField(
        required=False,
        min_value=0,
        max_value=10_000_000,
        help_text="Games only: minutes played.",
    )


class WatchDateSerializer(serializers.Serializer):
    """When something was watched. Absent means now; null, an unknown date."""

    date = serializers.DateTimeField(required=False, allow_null=True)


class DashboardQuerySerializer(MediaQuerySerializer):
    """Query string of the Dashboard."""

    period = serializers.RegexField(
        r"^(all|\d{4})$",
        required=False,
        help_text='A year, or "all" for everything; the current year when absent.',
    )

    def validate_period(self, value):
        """Accept everything or a year already begun, of a reasonable past."""
        if value == "all":
            return value
        if not OLDEST_YEAR <= int(value) <= timezone.localdate().year:
            msg = "no such year"
            raise serializers.ValidationError(msg)
        return value

    def validate(self, attrs):
        """Turn the period into a year, or None for everything."""
        period = attrs.get("period")
        if period is None:
            attrs["period"] = timezone.localdate().year
        else:
            attrs["period"] = None if period == "all" else int(period)
        return attrs


class ScoreQuerySerializer(DashboardQuerySerializer):
    """Query string of the titles of one score."""

    score = serializers.IntegerField(min_value=0, max_value=10)


class MinutesPartSerializer(serializers.Serializer):
    """The time one media took."""

    media_type = serializers.ChoiceField(choices=LIBRARY_TYPES)
    minutes = serializers.IntegerField()


class ChartColumnSerializer(serializers.Serializer):
    """A month of a year, or a year of everything."""

    key = serializers.CharField(help_text="YYYY-MM or YYYY.")
    parts = MinutesPartSerializer(many=True)


class DashboardCountsSerializer(serializers.Serializer):
    """What was consumed in the period, in numbers."""

    movies = serializers.IntegerField()
    episodes = serializers.IntegerField(help_text="Of series and anime.")
    games_finished = serializers.IntegerField()
    games_played = serializers.IntegerField()
    series_finished = serializers.IntegerField()
    anime_finished = serializers.IntegerField()
    days = serializers.IntegerField(help_text="Days with something dated.")
    chapters = serializers.IntegerField()
    issues = serializers.IntegerField()
    pages = serializers.IntegerField()
    plays = serializers.IntegerField()


class ScoredTitleSerializer(CalendarTitleSerializer):
    """A title with the user's score."""

    score = serializers.FloatField()


class RunSerializer(serializers.Serializer):
    """Days in a row with consumption."""

    length = serializers.IntegerField()
    start = serializers.DateField(allow_null=True)
    end = serializers.DateField(allow_null=True)


class HabitDaySerializer(serializers.Serializer):
    """A day with consumption."""

    date = serializers.DateField()
    minutes = serializers.IntegerField(help_text="0 when no duration is known.")


class HabitSerializer(serializers.Serializer):
    """The days of one year."""

    year = serializers.IntegerField()
    end = serializers.DateField(help_text="Today, or the end of a past year.")
    days = HabitDaySerializer(many=True)
    elapsed = serializers.IntegerField()
    current = RunSerializer()
    longest = RunSerializer()
    last_length = serializers.IntegerField()
    weekdays = serializers.ListField(
        child=serializers.IntegerField(),
        help_text="Average minutes of each weekday, Monday first.",
    )


class GenreCountSerializer(serializers.Serializer):
    """How many titles have a genre."""

    name = serializers.CharField()
    count = serializers.IntegerField()


class MediaGenresSerializer(serializers.Serializer):
    """The most frequent genres of one media."""

    media_type = serializers.ChoiceField(choices=LIBRARY_TYPES)
    genres = GenreCountSerializer(many=True)


class ScoreCountSerializer(serializers.Serializer):
    """How many titles have a score."""

    score = serializers.IntegerField()
    count = serializers.IntegerField()


class RatingsSerializer(serializers.Serializer):
    """The scores of the period."""

    average = serializers.FloatField(allow_null=True)
    count = serializers.IntegerField()
    scores = ScoreCountSerializer(many=True)


class DashboardSerializer(serializers.Serializer):
    """A year, or everything."""

    period = serializers.CharField()
    today = serializers.DateField()
    week_start = serializers.ChoiceField(choices=["monday", "sunday"])
    years = serializers.ListField(child=serializers.IntegerField())
    empty = serializers.BooleanField()
    minutes = serializers.IntegerField()
    media_minutes = MinutesPartSerializer(many=True)
    previous_minutes = serializers.IntegerField(allow_null=True)
    undated_minutes = serializers.IntegerField()
    missing = serializers.IntegerField(help_text="Consumed with no known duration.")
    chart = ChartColumnSerializer(many=True)
    counts = DashboardCountsSerializer()
    best = ScoredTitleSerializer(many=True)
    habit = HabitSerializer()
    genres = MediaGenresSerializer(many=True)
    genres_missing = serializers.IntegerField()
    ratings = RatingsSerializer()


class ScoreTitlesSerializer(serializers.Serializer):
    """The titles of one score."""

    total = serializers.IntegerField()
    results = ScoredTitleSerializer(many=True)


class StatusCountSerializer(serializers.Serializer):
    """How many titles are in a status."""

    status = serializers.ChoiceField(choices=states.SHOWN)
    count = serializers.IntegerField()


class MediaStatusSerializer(serializers.Serializer):
    """The titles of one media by status."""

    media_type = serializers.ChoiceField(choices=LIBRARY_TYPES)
    statuses = StatusCountSerializer(many=True)


class BacklogSerializer(serializers.Serializer):
    """The time to clear what is planned."""

    planned = serializers.IntegerField()
    known = serializers.IntegerField(help_text="Over how many it can be said.")
    minutes = serializers.IntegerField()


class LibraryStatusSerializer(serializers.Serializer):
    """The library as it is today."""

    media = MediaStatusSerializer(many=True)
    backlog = BacklogSerializer()


RELATIONS = (COLLECTION, SEQUEL, NEXT, EXPANSION)


class SuggestionReasonSerializer(serializers.Serializer):
    """Why a title or a shelf is suggested."""

    kind = serializers.ChoiceField(
        choices=[
            "seen",
            "played",
            "favorite",
            "score",
            "popular",
            "variety",
            "queue_night",
            "queue_match",
            "queue_old",
        ],
    )
    title = serializers.CharField(allow_null=True)
    score = serializers.FloatField(allow_null=True)
    genre = serializers.CharField(allow_null=True)
    media_type = serializers.ChoiceField(choices=MEDIA, allow_null=True)


class SuggestionSerializer(serializers.Serializer):
    """A title suggested: new to the user, or waiting in the queue."""

    media_type = serializers.ChoiceField(choices=MEDIA)
    source = serializers.CharField()
    media_id = serializers.CharField()
    title = serializers.CharField()
    image = serializers.URLField(allow_null=True)
    year = serializers.IntegerField(allow_null=True)
    released = serializers.BooleanField(help_text="It can be said to be watched.")
    genres = serializers.ListField(child=serializers.CharField())
    minutes = serializers.IntegerField(
        allow_null=True,
        help_text="Of the film or of an episode; a game's time to beat.",
    )
    episodes = serializers.IntegerField(allow_null=True)
    synopsis = serializers.CharField(allow_blank=True)
    colors = CoverColorsSerializer(allow_null=True)
    item_id = serializers.IntegerField(allow_null=True)
    added_at = serializers.DateTimeField(allow_null=True)


class FeaturedSerializer(SuggestionSerializer):
    """One of the titles shown one at a time."""

    reason = SuggestionReasonSerializer()


class SuggestionShelfSerializer(serializers.Serializer):
    """Titles suggested for one reason."""

    base = serializers.ChoiceField(choices=SHELF_BASES)
    reason = SuggestionReasonSerializer()
    cards = SuggestionSerializer(many=True)


class ContinuedSerializer(serializers.Serializer):
    """The title of the user that another one continues."""

    media_type = serializers.ChoiceField(choices=MEDIA)
    source = serializers.CharField()
    media_id = serializers.CharField()
    title = serializers.CharField()
    image = serializers.URLField(allow_null=True)


class CompletionSerializer(SuggestionSerializer):
    """What continues something the user finished or liked."""

    release_date = serializers.DateField(allow_null=True)
    relation = serializers.ChoiceField(choices=RELATIONS)
    why = serializers.ChoiceField(choices=["favorite", "score", "finished"])
    score = serializers.FloatField(allow_null=True)
    start = ContinuedSerializer()


class PickedSerializer(SuggestionSerializer):
    """The title "Decidir por mim" drew."""

    total = serializers.IntegerField(
        allow_null=True,
        help_text="Minutes all of it takes.",
    )
    reason = SuggestionReasonSerializer(allow_null=True)
    status = serializers.ChoiceField(
        choices=states.SHOWN,
        required=False,
        help_text="Of a title of the library: the one starting it replaces.",
    )


class PickQuerySerializer(serializers.Serializer):
    """The answers given to "Decidir por mim"."""

    origin = serializers.ChoiceField(choices=ORIGINS, default="queue")
    time = serializers.ChoiceField(choices=TIMES, default="any")
    media = serializers.ChoiceField(choices=MEDIA, required=False)
    genre = serializers.CharField(max_length=80, required=False)
    seen = serializers.ListField(
        child=serializers.CharField(max_length=80),
        required=False,
        max_length=500,
        help_text="source:media_type:media_id already drawn, the latest last.",
    )


class PickSerializer(serializers.Serializer):
    """One title drawn, and what can still be chosen."""

    count = serializers.IntegerField(help_text="Titles that fit the answers.")
    genres = serializers.ListField(
        child=serializers.CharField(),
        help_text="Of this media and origin, at any time.",
    )
    restarted = serializers.BooleanField(help_text="All had been drawn.")
    pick = PickedSerializer(allow_null=True)


class SuggestedIdentitySerializer(serializers.Serializer):
    """Which title of a provider."""

    media_type = serializers.ChoiceField(choices=MEDIA)
    source = serializers.CharField(max_length=20)
    media_id = serializers.RegexField(r"^[A-Za-z0-9]+\Z", max_length=40)

    def validate(self, data):
        """Accept only the provider the suggestions come from."""
        if data["source"] != default_source(data["media_type"]):
            raise serializers.ValidationError({"source": "not suggested"})
        return data


class DismissedSerializer(SuggestedIdentitySerializer):
    """A title never to be suggested."""

    title = serializers.CharField(max_length=500)


class DismissSerializer(DismissedSerializer):
    """A title to leave out of the suggestions."""

    later = serializers.BooleanField(
        default=False,
        help_text="Only for a while, not for ever.",
    )


class DiscoverQuerySerializer(serializers.Serializer):
    """Query string of Descobrir."""

    media = serializers.ChoiceField(choices=LIBRARY_TYPES, required=False)
    base = serializers.ChoiceField(choices=BASES, default="mixed")
    page = serializers.IntegerField(min_value=0, max_value=10000, default=0)


class DiscoverSerializer(serializers.Serializer):
    """The featured suggestions, the shelves of one base and what to complete."""

    supported = serializers.BooleanField(help_text="False for a media not covered.")
    preparing = serializers.BooleanField(help_text="Nothing was fetched yet.")
    featured = FeaturedSerializer(many=True)
    renewable = serializers.BooleanField(help_text="There are other titles to feature.")
    shelves = SuggestionShelfSerializer(many=True)
    complete = CompletionSerializer(many=True)
    dismissed = DismissedSerializer(many=True)


class RankingQuerySerializer(serializers.Serializer):
    """Query string of "Em alta no mundo"."""

    media = serializers.ChoiceField(choices=MEDIA)
    mode = serializers.ChoiceField(choices=MODES, default="all")
    genre = serializers.ListField(
        child=serializers.CharField(max_length=80),
        required=False,
        max_length=40,
    )


class RankedSerializer(serializers.Serializer):
    """A popular title, with what the user already has of it."""

    position = serializers.IntegerField()
    media_type = serializers.ChoiceField(choices=MEDIA)
    source = serializers.CharField()
    media_id = serializers.CharField()
    title = serializers.CharField()
    image = serializers.URLField(allow_null=True)
    year = serializers.IntegerField(allow_null=True)
    genres = serializers.ListField(child=serializers.CharField())
    item_id = serializers.IntegerField(allow_null=True)
    status = serializers.ChoiceField(choices=states.SHOWN, allow_null=True)
    score = serializers.FloatField(allow_null=True)


class RankingSerializer(serializers.Serializer):
    """The ten most popular of a media."""

    preparing = serializers.BooleanField()
    genres = serializers.ListField(child=serializers.CharField())
    taste = serializers.ListField(child=serializers.CharField())
    results = RankedSerializer(many=True)


class UnplayedSerializer(serializers.Serializer):
    """The imported games never played that are still in the queue."""

    count = serializers.IntegerField()


class OwnedSerializer(serializers.Serializer):
    """Titles moved from the queue to owned, to be moved back."""

    items = serializers.ListField(child=serializers.IntegerField(), max_length=20_000)


class GivenBackSerializer(serializers.Serializer):
    """How many went back to the queue."""

    restored = serializers.IntegerField()
