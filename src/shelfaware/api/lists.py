"""The screen "Listas" and its goals (spec 0026)."""

import requests
from django.contrib.auth.decorators import login_not_required
from django.urls import path
from django.utils.decorators import method_decorator
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from app.providers.services import ProviderAPIError
from shelfaware import lists, states
from shelfaware.api.serializers import CoverColorsSerializer
from shelfaware.catalogue import default_source
from shelfaware.library import LIBRARY_TYPES
from shelfaware.models import ListDetails

# A title of a list can also be a season or an episode, which Yamtrack allows.
LISTED_TYPES = [*LIBRARY_TYPES, "season", "episode"]
MOST_ITEMS = 2000
MOST_SECTIONS = 50
# Which covers stand on the front of the card.
FRONTS = ListDetails.Front.values


class RulesSerializer(serializers.Serializer):
    """The filters of a list that fills itself; what is absent is any."""

    media = serializers.ChoiceField(choices=LIBRARY_TYPES, required=False)
    status = serializers.ChoiceField(choices=states.SHOWN, required=False)
    min_score = serializers.FloatField(required=False, min_value=0, max_value=10)
    max_minutes = serializers.IntegerField(required=False, min_value=1)
    genres = serializers.ListField(
        child=serializers.CharField(max_length=100),
        required=False,
    )
    year_from = serializers.IntegerField(required=False, min_value=1500, max_value=2100)
    year_to = serializers.IntegerField(required=False, min_value=1500, max_value=2100)
    tags = serializers.ListField(
        child=serializers.CharField(max_length=40),
        required=False,
    )
    platforms = serializers.ListField(
        child=serializers.CharField(max_length=100),
        required=False,
    )


class GoalSerializer(serializers.Serializer):
    """The deadline of a list."""

    start = serializers.DateField()
    end = serializers.DateField()
    count_before = serializers.BooleanField(
        default=False,
        help_text="What was completed before the start counts too.",
    )


class ListTitleSerializer(serializers.Serializer):
    """A title as a list shows it."""

    id = serializers.IntegerField()
    media_type = serializers.ChoiceField(choices=LISTED_TYPES)
    source = serializers.CharField()
    media_id = serializers.CharField()
    title = serializers.CharField()
    image = serializers.URLField(allow_null=True)
    colors = CoverColorsSerializer(allow_null=True)
    yamtrack_url = serializers.CharField()
    season_number = serializers.IntegerField(allow_null=True)
    episode_number = serializers.IntegerField(allow_null=True)


class ListItemSerializer(ListTitleSerializer):
    """A title of one list, and where it stands for the person asking."""

    in_library = serializers.BooleanField()
    status = serializers.ChoiceField(choices=states.SHOWN, allow_null=True)
    done = serializers.BooleanField()
    done_on = serializers.DateField(allow_null=True)
    in_period = serializers.BooleanField(help_text="Done within the goal.")
    counted = serializers.BooleanField(help_text="Counted by hand.")
    finished_before = serializers.BooleanField(
        help_text="Completed, at a time the goal does not count.",
    )
    finished_before_on = serializers.DateField(allow_null=True)
    minutes = serializers.IntegerField(allow_null=True)
    minutes_left = serializers.IntegerField(allow_null=True)
    unreleased = serializers.BooleanField(help_text="Not out yet.")
    release_date = serializers.CharField(
        allow_blank=True,
        help_text="As the source writes it: a year, a month or a day.",
    )
    ends_late = serializers.BooleanField(
        help_text="One episode a week would end after the goal.",
    )


class ListCardSerializer(serializers.Serializer):
    """A list, with its progress for the person asking."""

    id = serializers.IntegerField()
    name = serializers.CharField()
    description = serializers.CharField(allow_blank=True)
    owner = serializers.CharField()
    is_owner = serializers.BooleanField()
    collaborators = serializers.ListField(child=serializers.CharField())
    favorite = serializers.BooleanField()
    automatic = serializers.BooleanField()
    rules = RulesSerializer(allow_null=True)
    front_mode = serializers.ChoiceField(choices=FRONTS)
    goal = GoalSerializer(allow_null=True)
    closed = serializers.BooleanField()
    total = serializers.IntegerField()
    waiting = serializers.IntegerField(help_text="Left out of a goal: not out yet.")
    waiting_within = serializers.IntegerField(
        help_text="Of those waiting, the ones that come out within the goal.",
    )
    done = serializers.IntegerField()
    done_in_period = serializers.IntegerField()
    minutes_left = serializers.IntegerField()
    without_time = serializers.IntegerField(
        help_text="Titles left whose duration is unknown.",
    )
    media_types = serializers.ListField(child=serializers.CharField())
    front = ListTitleSerializer(many=True, help_text="The covers on the card.")
    front_total = serializers.IntegerField()
    last_added = serializers.DateTimeField(allow_null=True)


class ListIndexSerializer(serializers.Serializer):
    """Every list of the person."""

    today = serializers.DateField(help_text="In the server's time zone.")
    results = ListCardSerializer(many=True)


class ListSectionSerializer(serializers.Serializer):
    """A part of a list, with its titles in order."""

    id = serializers.IntegerField(allow_null=True)
    name = serializers.CharField(allow_blank=True)
    items = ListItemSerializer(many=True)


class ListDetailSerializer(ListCardSerializer):
    """A list opened."""

    today = serializers.DateField()
    sections = ListSectionSerializer(many=True)


class CatalogueTitleSerializer(serializers.Serializer):
    """A title of the catalogue, not necessarily in the library."""

    media_type = serializers.ChoiceField(choices=LIBRARY_TYPES)
    source = serializers.CharField(max_length=20)
    # The id goes into the provider's address: letters and digits only.
    media_id = serializers.RegexField(r"^[A-Za-z0-9]+\Z", max_length=40)

    def validate(self, data):
        """Accept only the provider the search uses."""
        if data["source"] != default_source(data["media_type"]):
            raise serializers.ValidationError({"source": "not searched"})
        return data


class ListChangeSerializer(serializers.Serializer):
    """What can be changed in a list. A null goal or rules takes it away."""

    name = serializers.CharField(max_length=255, required=False)
    description = serializers.CharField(
        max_length=5000,
        required=False,
        allow_blank=True,
    )
    collaborators = serializers.ListField(
        child=serializers.CharField(max_length=150),
        required=False,
        max_length=50,
    )
    goal = GoalSerializer(required=False, allow_null=True)
    rules = RulesSerializer(required=False, allow_null=True)
    front = serializers.ChoiceField(choices=FRONTS, required=False)


class ListCreateSerializer(ListChangeSerializer):
    """A new list."""

    name = serializers.CharField(max_length=255)
    items = serializers.ListField(
        child=serializers.IntegerField(),
        required=False,
        max_length=MOST_ITEMS,
    )
    copy_from = serializers.IntegerField(required=False)
    copy_left = serializers.BooleanField(
        default=False,
        help_text="Copy only what is not done.",
    )


class ListCreatedSerializer(serializers.Serializer):
    """The new list."""

    id = serializers.IntegerField()


class ListAddSerializer(serializers.Serializer):
    """A title to put in a list: by item, or from the catalogue."""

    item_id = serializers.IntegerField(required=False)
    title = CatalogueTitleSerializer(required=False)
    section = serializers.IntegerField(required=False, allow_null=True)

    def validate(self, data):
        """Ask for one of the two."""
        if ("item_id" in data) == ("title" in data):
            msg = "item_id or title"
            raise serializers.ValidationError(msg)
        return data


class ListAddedSerializer(serializers.Serializer):
    """The title put in the list."""

    item_id = serializers.IntegerField()


class ArrangedSectionSerializer(serializers.Serializer):
    """A section and the order of its titles."""

    id = serializers.IntegerField(required=False, allow_null=True)
    name = serializers.CharField(max_length=100, required=False, allow_blank=True)
    items = serializers.ListField(
        child=serializers.IntegerField(),
        max_length=MOST_ITEMS,
    )


class ArrangeSerializer(serializers.Serializer):
    """The whole arrangement of a list."""

    sections = ArrangedSectionSerializer(many=True, max_length=MOST_SECTIONS)


class ListPreviewSerializer(serializers.Serializer):
    """What the filters hold today."""

    count = serializers.IntegerField()
    sample = ListTitleSerializer(many=True)


def _answer(act, status=204):
    """Run a change; answer a refusal with its reason."""
    try:
        done = act()
    except lists.ListError as error:
        return Response({"detail": error.reason}, status=409)
    return Response(done, status=status)


@method_decorator(login_not_required, name="dispatch")
class ListsView(APIView):
    """All the lists of the person."""

    @extend_schema(responses=ListIndexSerializer)
    def get(self, request):
        """Return each list with its progress."""
        return Response(ListIndexSerializer(lists.index(request.user)).data)

    @extend_schema(
        request=ListCreateSerializer,
        responses={201: ListCreatedSerializer},
    )
    def post(self, request):
        """Make a list."""
        body = ListCreateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        return _answer(
            lambda: {"id": lists.create(request.user, body.validated_data).id},
            status=201,
        )


@method_decorator(login_not_required, name="dispatch")
class ListPreviewView(APIView):
    """What an automatic list would hold."""

    @extend_schema(request=RulesSerializer, responses=ListPreviewSerializer)
    def post(self, request):
        """Return how many titles pass the filters, and a few of them."""
        body = RulesSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = lists.preview(request.user, body.validated_data)
        return Response(ListPreviewSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class ListView(APIView):
    """One list."""

    @extend_schema(operation_id="lists_read", responses=ListDetailSerializer)
    def get(self, request, list_id):
        """Return the list with its titles."""
        data = lists.detail(request.user, list_id)
        return Response(ListDetailSerializer(data).data)

    @extend_schema(request=ListChangeSerializer, responses={204: None})
    def patch(self, request, list_id):
        """Change the list."""
        body = ListChangeSerializer(data=request.data, partial=True)
        body.is_valid(raise_exception=True)
        return _answer(
            lambda: lists.change(request.user, list_id, body.validated_data),
        )

    @extend_schema(responses={204: None})
    def delete(self, request, list_id):
        """Delete the list; the titles stay in the library."""
        return _answer(lambda: lists.delete(request.user, list_id))


@method_decorator(login_not_required, name="dispatch")
class ListFavoriteView(APIView):
    """The favourite mark of a list."""

    @extend_schema(request=None, responses={204: None})
    def put(self, request, list_id):
        """Mark it."""
        return _answer(
            lambda: lists.set_favorite(request.user, list_id, favorite=True),
        )

    @extend_schema(responses={204: None})
    def delete(self, request, list_id):
        """Unmark it."""
        return _answer(
            lambda: lists.set_favorite(request.user, list_id, favorite=False),
        )


@method_decorator(login_not_required, name="dispatch")
class ListItemsView(APIView):
    """The titles of a list."""

    @extend_schema(request=ListAddSerializer, responses=ListAddedSerializer)
    def post(self, request, list_id):
        """Put a title in the list."""
        body = ListAddSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            return _answer(
                lambda: {
                    "item_id": lists.add(request.user, list_id, **body.validated_data),
                },
                status=200,
            )
        except (ProviderAPIError, requests.RequestException):
            return Response({"detail": "provider_unavailable"}, status=503)


@method_decorator(login_not_required, name="dispatch")
class ListItemView(APIView):
    """One title of a list."""

    @extend_schema(responses={204: None})
    def delete(self, request, list_id, item_id):
        """Take it out."""
        return _answer(lambda: lists.remove(request.user, list_id, item_id))


@method_decorator(login_not_required, name="dispatch")
class ListCountedView(APIView):
    """A title counted by hand for a goal."""

    @extend_schema(request=None, responses={204: None})
    def put(self, request, list_id, item_id):
        """Count it."""
        return _answer(
            lambda: lists.count(request.user, list_id, item_id, counted=True),
        )

    @extend_schema(responses={204: None})
    def delete(self, request, list_id, item_id):
        """Stop counting it."""
        return _answer(
            lambda: lists.count(request.user, list_id, item_id, counted=False),
        )


@method_decorator(login_not_required, name="dispatch")
class ListOrderView(APIView):
    """The sections and the order of a list."""

    @extend_schema(request=ArrangeSerializer, responses={204: None})
    def put(self, request, list_id):
        """Keep them."""
        body = ArrangeSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        return _answer(
            lambda: lists.arrange(
                request.user,
                list_id,
                body.validated_data["sections"],
            ),
        )


urlpatterns = [
    path("", ListsView.as_view(), name="shelfaware_api_lists"),
    path("preview/", ListPreviewView.as_view(), name="shelfaware_api_lists_preview"),
    path("<int:list_id>/", ListView.as_view(), name="shelfaware_api_list"),
    path(
        "<int:list_id>/favorite/",
        ListFavoriteView.as_view(),
        name="shelfaware_api_list_favorite",
    ),
    path(
        "<int:list_id>/items/",
        ListItemsView.as_view(),
        name="shelfaware_api_list_items",
    ),
    path(
        "<int:list_id>/items/<int:item_id>/",
        ListItemView.as_view(),
        name="shelfaware_api_list_item",
    ),
    path(
        "<int:list_id>/items/<int:item_id>/counted/",
        ListCountedView.as_view(),
        name="shelfaware_api_list_counted",
    ),
    path(
        "<int:list_id>/order/",
        ListOrderView.as_view(),
        name="shelfaware_api_list_order",
    ),
]
