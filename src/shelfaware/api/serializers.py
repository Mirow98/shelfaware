from django.contrib.auth import get_user_model
from rest_framework import serializers

from app.models import Status
from shelfaware.library import (
    LIBRARY_TYPES,
    QUICK_ACTIONS,
    SORTS,
    enabled_types,
)


class MeSerializer(serializers.ModelSerializer):
    """The authenticated user."""

    media_types = serializers.SerializerMethodField()

    class Meta:
        """Meta options."""

        model = get_user_model()
        fields = ["id", "username", "media_types"]

    def get_media_types(self, user) -> list[str]:
        """Return the media types the user keeps enabled."""
        return enabled_types(user)


class LibraryQuerySerializer(serializers.Serializer):
    """Query string of the library endpoint."""

    media = serializers.ChoiceField(choices=LIBRARY_TYPES, required=False)
    limit = serializers.IntegerField(min_value=1, max_value=60, default=40)
    offset = serializers.IntegerField(min_value=0, default=0)
    sort = serializers.ChoiceField(choices=SORTS, default="shelf")
    q = serializers.CharField(required=False, allow_blank=True, max_length=200)
    status = serializers.ListField(
        child=serializers.ChoiceField(choices=Status.values),
        required=False,
    )
    min_score = serializers.FloatField(required=False, min_value=0, max_value=10)
    unrated = serializers.BooleanField(required=False)
    favorite = serializers.BooleanField(required=False)
    tag = serializers.ListField(
        child=serializers.CharField(max_length=40),
        required=False,
        help_text="Titles must have every tag given.",
    )


class CoverColorsSerializer(serializers.Serializer):
    """Colours taken from a cover, used to draw the book spine."""

    background = serializers.CharField()
    accent = serializers.CharField()
    text = serializers.CharField()


class TitleSerializer(serializers.Serializer):
    """One title of the library."""

    id = serializers.IntegerField()
    media_type = serializers.ChoiceField(choices=LIBRARY_TYPES)
    title = serializers.CharField()
    image = serializers.URLField(allow_null=True)
    status = serializers.ChoiceField(choices=Status.values)
    score = serializers.FloatField(allow_null=True)
    progress = serializers.IntegerField()
    finished_at = serializers.DateTimeField(allow_null=True)
    quick_action = serializers.ChoiceField(
        choices=sorted(set(QUICK_ACTIONS.values())),
        allow_null=True,
    )
    yamtrack_url = serializers.CharField()
    colors = CoverColorsSerializer(allow_null=True)
    favorite = serializers.BooleanField()
    tags = serializers.ListField(child=serializers.CharField())


class LibrarySerializer(serializers.Serializer):
    """Response of the library endpoint."""

    results = TitleSerializer(many=True)
    total = serializers.IntegerField(help_text="Titles that pass the filters.")
    library_total = serializers.IntegerField(help_text="Titles without filters.")
    next_offset = serializers.IntegerField(allow_null=True)
    media_types = serializers.ListField(
        child=serializers.ChoiceField(choices=LIBRARY_TYPES),
        help_text="Enabled types that have at least one title.",
    )


class TitleChangeSerializer(serializers.Serializer):
    """What can be changed on a title; only the fields sent are touched."""

    status = serializers.ChoiceField(choices=Status.values, required=False)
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
