"""The endpoints of "Sincronização": imports, review and the files sent.

All of them are for the logged-in browser, and limited to what is theirs.
"""

from django.contrib.auth.decorators import login_not_required
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.urls import path
from django.utils.decorators import method_decorator
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from app.models import MediaTypes, Sources
from app.providers import services
from shelfaware.api.paging import limit_of
from shelfaware.library import LIBRARY_TYPES
from shelfaware.models import (
    StreamingTitle,
    StreamingViewing,
    SyncBatch,
    SyncMark,
)
from shelfaware.streaming import (
    decisions,
    intake,
    netflix_file,
    picks,
    processing,
    summary,
    tmdb_data,
)

# What a name of a service can be chosen to be; anime follows from these.
CHOICES = (MediaTypes.MOVIE.value, MediaTypes.TV.value)
NETFLIX = "netflix"
LANGUAGES = ["pt-BR", "en"]
# How many titles a search of the catalogue shows.
SEARCH_RESULTS = 8
# Named in SPECTACULAR_SETTINGS, as two fields use it.
DATE_ORDERS = [("dmy", "dmy"), ("mdy", "mdy")]


class CountsSerializer(serializers.Serializer):
    """Viewings of an import by what became of them."""

    total = serializers.IntegerField()
    ready = serializers.IntegerField()
    recorded = serializers.IntegerField()
    present = serializers.IntegerField()
    rewatch = serializers.IntegerField()
    dated = serializers.IntegerField()
    review = serializers.IntegerField()
    unfinished = serializers.IntegerField()
    ignored = serializers.IntegerField()
    disabled = serializers.IntegerField()
    series = serializers.IntegerField(help_text="Listed, never recorded.")
    wanted = serializers.IntegerField(help_text="Of the watchlist.")
    movies = serializers.IntegerField(help_text="Of the ready ones.")
    recorded_movies = serializers.IntegerField()


class SyncProgressSerializer(serializers.Serializer):
    """How far the job is."""

    done = serializers.IntegerField()
    total = serializers.IntegerField()


class BatchSerializer(serializers.Serializer):
    """One import."""

    id = serializers.IntegerField()
    service = serializers.CharField()
    origin = serializers.ChoiceField(choices=SyncBatch.Origin.values)
    stage = serializers.ChoiceField(choices=SyncBatch.State.values)
    error = serializers.CharField(help_text="Empty while all is well.")
    created_at = serializers.DateTimeField()
    confirmed = serializers.BooleanField()
    approval = serializers.CharField(
        allow_blank=True,
        help_text='"auto": recorded without asking. "dates" or "series": why not.',
    )
    restorable = serializers.BooleanField(
        help_text="Undone, and it can be brought back.",
    )
    trusted = serializers.BooleanField(
        help_text="Of a service whose clean syncs record by themselves.",
    )
    repeated = serializers.IntegerField()
    invalid = serializers.IntegerField()
    counts = CountsSerializer()
    progress = SyncProgressSerializer()
    doubts = serializers.IntegerField(
        help_text="How many titles have something to be answered.",
    )


class BatchListSerializer(serializers.Serializer):
    """The imports, newest first."""

    results = BatchSerializer(many=True)
    more = serializers.BooleanField()


class SyncTitleSerializer(serializers.Serializer):
    """A title as the service names it and what it was recognised as."""

    id = serializers.IntegerField()
    name = serializers.CharField()
    named_kind = serializers.ChoiceField(choices=StreamingTitle.Kind.values)
    match = serializers.ChoiceField(choices=StreamingTitle.State.values)
    media_type = serializers.CharField(allow_null=True)
    media_id = serializers.CharField(allow_null=True)
    matched_title = serializers.CharField(allow_blank=True)
    matched_year = serializers.IntegerField(allow_null=True)
    image = serializers.CharField(allow_null=True)


class BatchDaySerializer(serializers.Serializer):
    """What a title has on one date of an import."""

    day = serializers.DateField()
    count = serializers.IntegerField(help_text="To be recorded.")
    left_out = serializers.IntegerField()


class DayAnswerSerializer(serializers.Serializer):
    """Whether what a title has on one date is recorded."""

    title = serializers.IntegerField()
    day = serializers.DateField()
    record = serializers.BooleanField()


class BatchTitleSerializer(SyncTitleSerializer):
    """A title of an import, with its counts."""

    ready = serializers.IntegerField()
    recorded = serializers.IntegerField()
    present = serializers.IntegerField()
    rewatch = serializers.IntegerField()
    dated = serializers.IntegerField()
    review = serializers.IntegerField()
    unfinished = serializers.IntegerField()
    ignored = serializers.IntegerField()
    disabled = serializers.IntegerField()
    series = serializers.IntegerField()
    wanted = serializers.IntegerField()
    status_change = serializers.CharField(
        allow_null=True,
        help_text="The status in the library that recording will change.",
    )
    days = BatchDaySerializer(many=True)


class BatchDetailSerializer(BatchSerializer):
    """One import and its titles."""

    titles = BatchTitleSerializer(many=True)


EPISODE_SOURCES = [(picks.TMDB, picks.TMDB), (picks.MAL, picks.MAL)]


class PickedEpisodeSerializer(serializers.Serializer):
    """One episode of a series or anime, as the picker shows it."""

    source = serializers.ChoiceField(choices=EPISODE_SOURCES)
    media_id = serializers.CharField()
    season = serializers.IntegerField(allow_null=True)
    number = serializers.IntegerField()
    show = serializers.CharField(help_text="The name of the series or anime.")
    name = serializers.CharField(allow_blank=True)
    image = serializers.CharField(allow_null=True)
    air_date = serializers.CharField(allow_null=True)


class ListedShowSerializer(serializers.Serializer):
    """A series or anime the picker can list."""

    source = serializers.ChoiceField(choices=EPISODE_SOURCES)
    media_id = serializers.CharField()
    title = serializers.CharField()


class SeasonNameSerializer(serializers.Serializer):
    """A season of a series."""

    number = serializers.IntegerField()
    name = serializers.CharField(allow_blank=True)


class EpisodeListSerializer(ListedShowSerializer):
    """The episodes of one season or anime, and what else to offer."""

    seasons = SeasonNameSerializer(many=True)
    season = serializers.IntegerField(allow_null=True)
    episodes = PickedEpisodeSerializer(many=True)
    related = ListedShowSerializer(many=True, help_text="Anime of the same story.")


class EpisodeQuerySerializer(serializers.Serializer):
    """Which episodes to list."""

    source = serializers.ChoiceField(choices=EPISODE_SOURCES)
    media_id = serializers.RegexField(r"^[0-9]{1,18}\Z")
    season = serializers.IntegerField(min_value=0, max_value=1000, required=False)
    language = serializers.ChoiceField(choices=LANGUAGES, required=False)


class LanguageQuerySerializer(serializers.Serializer):
    """The language of the screen."""

    language = serializers.ChoiceField(choices=LANGUAGES, required=False)


class CandidateSerializer(serializers.Serializer):
    """A title of the catalogue that a name may be."""

    media_type = serializers.ChoiceField(choices=LIBRARY_TYPES)
    media_id = serializers.CharField()
    title = serializers.CharField()
    original_title = serializers.CharField(allow_blank=True)
    year = serializers.IntegerField(allow_null=True)
    image = serializers.CharField(allow_null=True)


class DoubtSerializer(SyncTitleSerializer):
    """A title waiting for the user to say which it is."""

    amount = serializers.IntegerField()
    candidates = CandidateSerializer(many=True)


class SyncViewingSerializer(serializers.Serializer):
    """A viewing waiting for an answer."""

    id = serializers.IntegerField()
    day = serializers.DateField(allow_null=True)
    season_name = serializers.CharField(allow_blank=True)
    episode_name = serializers.CharField(allow_blank=True)
    season = serializers.IntegerField(allow_null=True)
    episode = serializers.IntegerField(allow_null=True)


class TitleViewingsSerializer(SyncTitleSerializer):
    """Viewings waiting under one title."""

    viewings = SyncViewingSerializer(many=True)


class PickViewingSerializer(serializers.Serializer):
    """A viewing that can be answered, and what is offered for it."""

    id = serializers.IntegerField()
    day = serializers.DateField(allow_null=True)
    season_name = serializers.CharField(allow_blank=True)
    episode_name = serializers.CharField(allow_blank=True)
    season = serializers.IntegerField(allow_null=True)
    episode = serializers.IntegerField(allow_null=True)
    state = serializers.ChoiceField(choices=StreamingViewing.State.values)
    opens_season = serializers.IntegerField(
        allow_null=True,
        help_text="Season of the title's series the list opens on.",
    )
    current = PickedEpisodeSerializer(
        allow_null=True,
        help_text="Where a recognised one goes.",
    )
    suggestion = PickedEpisodeSerializer(allow_null=True)
    reason = serializers.ChoiceField(
        choices=["", picks.CHOSEN, picks.NAME, picks.DATE, picks.NUMBER],
        allow_blank=True,
    )


class PickViewingsSerializer(SyncTitleSerializer):
    """A title of an import with the viewings to choose episodes for."""

    pickable = serializers.BooleanField(
        help_text="False without a series to list: they can only be left out.",
    )
    viewings = PickViewingSerializer(many=True)


class ReviewSerializer(serializers.Serializer):
    """Everything that waits for an answer."""

    titles = DoubtSerializer(many=True)
    episodes = TitleViewingsSerializer(many=True)
    ignored = SyncTitleSerializer(many=True)


class TitleAnswerSerializer(serializers.Serializer):
    """Which title a name is, or that it is left out."""

    action = serializers.ChoiceField(choices=["choose", "ignore", "restore"])
    media_type = serializers.ChoiceField(choices=LIBRARY_TYPES, required=False)
    media_id = serializers.RegexField(r"^[0-9]+\Z", max_length=20, required=False)

    def validate(self, data):
        """Ask for the movie or series when one is being chosen."""
        if data["action"] != "choose":
            return data
        if not (data.get("media_type") and data.get("media_id")):
            raise serializers.ValidationError({"media_id": "required"})
        if data["media_type"] not in CHOICES:
            raise serializers.ValidationError({"media_type": "not a movie or series"})
        return data


class SearchQuerySerializer(serializers.Serializer):
    """What to look for in the catalogue."""

    media = serializers.ChoiceField(
        choices=[*CHOICES, MediaTypes.ANIME.value],
        help_text="anime only to choose an episode: a title is movie or tv.",
    )
    q = serializers.CharField(max_length=200)
    language = serializers.ChoiceField(choices=LANGUAGES, required=False)


class CandidateListSerializer(serializers.Serializer):
    """Titles of the catalogue, the most relevant first."""

    results = CandidateSerializer(many=True)


class ViewingPickSerializer(serializers.Serializer):
    """The episode one viewing is."""

    id = serializers.IntegerField()
    source = serializers.ChoiceField(choices=EPISODE_SOURCES)
    media_id = serializers.RegexField(r"^[0-9]{1,18}\Z")
    season = serializers.IntegerField(
        min_value=0,
        max_value=1000,
        required=False,
        allow_null=True,
        help_text="Of a series of TMDB; an anime has none.",
    )
    episode = serializers.IntegerField(min_value=1, max_value=100000)

    def validate(self, data):
        """Ask for the season of a series."""
        if data["source"] == picks.MAL:
            data["season"] = None
        elif data.get("season") is None:
            raise serializers.ValidationError({"season": "required"})
        return data


class ViewingsAnswerSerializer(serializers.Serializer):
    """What to do with viewings in doubt."""

    action = serializers.ChoiceField(
        choices=["episode", "skip", "pick"],
        help_text=(
            "pick says which episode each one is; episode gives all the same "
            "numbers in their own series; skip leaves them out."
        ),
    )
    picks = ViewingPickSerializer(many=True, required=False, max_length=5000)
    ids = serializers.ListField(
        child=serializers.IntegerField(),
        required=False,
        max_length=5000,
        help_text="Left out, every viewing waiting for this answer.",
    )
    season = serializers.IntegerField(min_value=0, max_value=1000, required=False)
    episode = serializers.IntegerField(min_value=1, max_value=100000, required=False)

    def validate(self, data):
        """Ask for the episode, and for which viewings it is."""
        if data["action"] == "pick" and not data.get("picks"):
            raise serializers.ValidationError({"picks": "required"})
        if data["action"] == "episode" and not (
            data.get("ids") and "season" in data and "episode" in data
        ):
            raise serializers.ValidationError({"episode": "required"})
        return data


class UploadSerializer(serializers.Serializer):
    """A history file of Netflix and what the user was asked about it."""

    file = serializers.FileField()
    profiles = serializers.ListField(
        child=serializers.CharField(max_length=200),
        required=False,
        max_length=20,
    )
    date_order = serializers.ChoiceField(choices=DATE_ORDERS, required=False)
    language = serializers.ChoiceField(
        choices=LANGUAGES,
        required=False,
        help_text="The language of the app, used when the file does not show one.",
    )


class DateExampleSerializer(serializers.Serializer):
    """A date as written and as it would be read."""

    written = serializers.CharField()
    date = serializers.CharField(allow_blank=True)


class DateOrderSerializer(serializers.Serializer):
    """One way of reading the dates."""

    value = serializers.ChoiceField(choices=DATE_ORDERS)
    examples = DateExampleSerializer(many=True)


class UploadedSerializer(serializers.Serializer):
    """The import started, or what has to be said before."""

    batch = BatchSerializer(allow_null=True)
    needs = serializers.ChoiceField(
        choices=["profiles", "date_order"],
        allow_null=True,
    )
    profiles = serializers.ListField(child=serializers.CharField())
    date_orders = DateOrderSerializer(many=True)
    unreadable_lines = serializers.ListField(child=serializers.IntegerField())


class UndoneSerializer(serializers.Serializer):
    """The result of taking an import back."""

    kept = serializers.IntegerField(help_text="Later edits left as they are.")


def _batch(user, batch_id):
    return get_object_or_404(SyncBatch, pk=batch_id, user=user)


def _not_available():
    return Response({"detail": "not_available"}, status=409)


def _provider_down():
    return Response({"detail": "provider_unavailable"}, status=503)


@method_decorator(login_not_required, name="dispatch")
class BatchesView(APIView):
    """The imports of the user."""

    @extend_schema(
        operation_id="shelfaware_sync_batches_list",
        parameters=[OpenApiParameter("limit", int)],
        responses=BatchListSerializer,
    )
    def get(self, request):
        """Return the latest imports, and the older ones that still wait."""
        batches, more = summary.listed(request.user, limit_of(request))
        data = {
            "results": [summary.batch_summary(batch) for batch in batches],
            "more": more,
        }
        return Response(BatchListSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class BatchView(APIView):
    """One import."""

    @extend_schema(responses=BatchDetailSerializer)
    def get(self, request, batch_id):
        """Return the import and its titles."""
        batch = _batch(request.user, batch_id)
        data = summary.batch_summary(batch)
        data["titles"] = summary.batch_titles(batch)
        return Response(BatchDetailSerializer(data).data)

    # A DELETE is documented as having no body unless the status is named.
    @extend_schema(responses={200: UndoneSerializer})
    def delete(self, request, batch_id):
        """Take the whole import back."""
        try:
            kept = decisions.undo(_batch(request.user, batch_id))
        except decisions.NotAvailableError:
            return _not_available()
        return Response(UndoneSerializer({"kept": kept}).data)


@method_decorator(login_not_required, name="dispatch")
class ConfirmView(APIView):
    """The end of the preview."""

    @extend_schema(request=None, responses=BatchSerializer)
    def post(self, request, batch_id):
        """Record what was recognised."""
        batch = _batch(request.user, batch_id)
        try:
            decisions.confirm(batch)
        except decisions.NotAvailableError:
            return _not_available()
        batch.refresh_from_db()
        return Response(BatchSerializer(summary.batch_summary(batch)).data)


@method_decorator(login_not_required, name="dispatch")
class DaysView(APIView):
    """One date of a title in a preview."""

    @extend_schema(request=DayAnswerSerializer, responses={204: None})
    def post(self, request, batch_id):
        """Leave it out of this import, or put it back."""
        batch = _batch(request.user, batch_id)
        body = DayAnswerSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        asked = body.validated_data
        title = get_object_or_404(StreamingTitle, pk=asked["title"], user=request.user)
        try:
            decisions.leave_day(batch, title, asked["day"], out=not asked["record"])
        except decisions.NotAvailableError:
            return _not_available()
        return Response(status=204)


class RestoreSerializer(serializers.Serializer):
    """How to bring an import back."""

    auto = serializers.BooleanField(
        required=False,
        default=False,
        help_text="Record by itself if nothing looks wrong.",
    )


@method_decorator(login_not_required, name="dispatch")
class RestoreView(APIView):
    """An undone import of the extension, brought back."""

    @extend_schema(request=RestoreSerializer, responses=BatchSerializer)
    def post(self, request, batch_id):
        """Recognise again what it received; it waits, unless asked to approve."""
        batch = _batch(request.user, batch_id)
        body = RestoreSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            decisions.restore(batch, auto=body.validated_data["auto"])
        except decisions.NotAvailableError:
            return _not_available()
        batch.refresh_from_db()
        return Response(BatchSerializer(summary.batch_summary(batch)).data)


class PendingSerializer(serializers.Serializer):
    """How much waits for the user, for the menu."""

    count = serializers.IntegerField(
        help_text="Imports to check and titles in doubt.",
    )


@method_decorator(login_not_required, name="dispatch")
class PendingView(APIView):
    """The number on the menu."""

    @extend_schema(responses=PendingSerializer)
    def get(self, request):
        """Return how much waits for an answer."""
        return Response({"count": summary.pending(request.user)})


@method_decorator(login_not_required, name="dispatch")
class ReviewView(APIView):
    """What waits for an answer."""

    @extend_schema(responses=ReviewSerializer)
    def get(self, request):
        """Return the doubts and what is ignored."""
        return Response(ReviewSerializer(summary.review(request.user)).data)


@method_decorator(login_not_required, name="dispatch")
class BatchReviewView(APIView):
    """What one import waits to be answered."""

    @extend_schema(responses=ReviewSerializer)
    def get(self, request, batch_id):
        """Return its doubts, and what is ignored."""
        batch = _batch(request.user, batch_id)
        data = summary.review(request.user, batch)
        return Response(ReviewSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class SyncTitleView(APIView):
    """One name of a service."""

    @extend_schema(request=TitleAnswerSerializer, responses=SyncTitleSerializer)
    def post(self, request, title_id):
        """Choose which title it is, ignore it or bring it back."""
        title = get_object_or_404(StreamingTitle, pk=title_id, user=request.user)
        body = TitleAnswerSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        asked = body.validated_data
        try:
            if asked["action"] == "choose":
                self._choose(title, asked["media_type"], asked["media_id"])
            elif asked["action"] == "ignore":
                decisions.ignore(title)
            else:
                decisions.bring_back(title)
        except decisions.NotAvailableError:
            return _not_available()
        except processing.PROVIDER_ERRORS:
            return _provider_down()
        return Response(SyncTitleSerializer(summary.title_data(title)).data)

    def _choose(self, title, media_type, media_id):
        # Also checks that the id exists, before anything is changed.
        data = services.get_media_metadata(media_type, media_id, Sources.TMDB.value)
        details = data.get("details") or {}
        date = str(details.get("release_date") or details.get("first_air_date") or "")
        decisions.choose(
            title,
            {
                "media_type": media_type,
                "source": Sources.TMDB.value,
                "media_id": media_id,
                "title": data["title"],
                "year": int(date[:4]) if date[:4].isdigit() else None,
                "image": data["image"],
            },
        )


@method_decorator(login_not_required, name="dispatch")
class CatalogueView(APIView):
    """The search for the title a name is.

    Yamtrack's search gives neither year nor original name, which tell apart two
    titles of the same name.
    """

    @extend_schema(
        parameters=[SearchQuerySerializer],
        responses=CandidateListSerializer,
    )
    def get(self, request):
        """Return the movies, series or anime a name finds."""
        query = SearchQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        asked = query.validated_data
        language = tmdb_data.languages(asked.get("language", ""))[0]
        anime = asked["media"] == MediaTypes.ANIME.value
        if anime and not request.user.anime_enabled:
            return Response(CandidateListSerializer({"results": []}).data)
        try:
            if anime:
                found = picks.search_anime(asked["q"])
            else:
                found = tmdb_data.search(asked["media"], asked["q"], language)
        except processing.PROVIDER_ERRORS:
            return _provider_down()
        data = {"results": found[:SEARCH_RESULTS]}
        return Response(CandidateListSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class ViewingsAnswerView(APIView):
    """Viewings in doubt, one or many at once."""

    @extend_schema(request=ViewingsAnswerSerializer, responses={204: None})
    def post(self, request):
        """Say which episode viewings are, or leave them out."""
        body = ViewingsAnswerSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        asked = body.validated_data
        if asked["action"] == "pick":
            return self._pick(request.user, asked["picks"])
        viewings = StreamingViewing.objects.filter(title__user=request.user)
        if "ids" in asked:
            viewings = viewings.filter(pk__in=asked["ids"])
        if asked["action"] == "episode":
            decisions.answer_episodes(
                viewings,
                season=asked["season"],
                episode=asked["episode"],
            )
        else:
            decisions.answer_episodes(viewings, named="ids" in asked)
        return Response(status=204)

    def _pick(self, user, asked):
        chosen = {
            one["id"]: (
                one["source"],
                one["media_id"],
                one["season"],
                one["episode"],
            )
            for one in asked
        }
        if not user.anime_enabled and any(
            one[0] == picks.MAL for one in chosen.values()
        ):
            return Response({"detail": "anime_disabled"}, status=400)
        language = LANGUAGES[0]
        try:
            # Checked before anything is changed: each episode exists.
            for source, media_id, season, episode in set(chosen.values()):
                if not picks.episode_of(source, media_id, season, episode, language):
                    return Response({"detail": "no_such_episode"}, status=400)
            decisions.pick_episodes(user, chosen)
        except decisions.NotAvailableError:
            return _not_available()
        except processing.PROVIDER_ERRORS:
            return _provider_down()
        return Response(status=204)


@method_decorator(login_not_required, name="dispatch")
class TitleViewingsView(APIView):
    """The viewings of one title of an import, to choose their episodes."""

    @extend_schema(
        parameters=[LanguageQuerySerializer],
        responses=PickViewingsSerializer,
    )
    def get(self, request, batch_id, title_id):
        """Return each with its episode or the one suggested, and why."""
        batch = _batch(request.user, batch_id)
        title = get_object_or_404(StreamingTitle, pk=title_id, user=request.user)
        query = LanguageQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        language = query.validated_data.get("language", "")
        try:
            viewings = picks.title_viewings(batch, title, language)
        except processing.PROVIDER_ERRORS:
            return _provider_down()
        data = summary.title_data(title) | {
            "pickable": picks.pickable(title),
            "viewings": viewings,
        }
        return Response(PickViewingsSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class EpisodesView(APIView):
    """The episodes to choose from."""

    @extend_schema(
        parameters=[EpisodeQuerySerializer],
        responses=EpisodeListSerializer,
    )
    def get(self, request):
        """Return a season of a series, or an anime."""
        query = EpisodeQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        asked = query.validated_data
        if asked["source"] == picks.MAL and not request.user.anime_enabled:
            return Response(status=404)
        try:
            data = picks.episode_list(
                request.user,
                asked["source"],
                asked["media_id"],
                asked.get("season"),
                asked.get("language", ""),
            )
        except processing.PROVIDER_ERRORS:
            return _provider_down()
        return Response(EpisodeListSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class DataView(APIView):
    """Everything received from services."""

    @extend_schema(responses={204: None})
    @transaction.atomic
    def delete(self, request):
        """Erase it all; what was recorded in the library stays."""
        SyncBatch.objects.filter(user=request.user).delete()
        # So that what was erased can be sent again.
        SyncMark.objects.filter(user=request.user).delete()
        StreamingTitle.objects.filter(user=request.user).delete()
        return Response(status=204)


@method_decorator(login_not_required, name="dispatch")
class NetflixFileView(APIView):
    """A history file of Netflix."""

    parser_classes = (MultiPartParser,)

    @extend_schema(
        request={"multipart/form-data": UploadSerializer},
        responses=UploadedSerializer,
    )
    def post(self, request):
        """Read the file and start its import; the file itself is not kept."""
        body = UploadSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        asked = body.validated_data
        sent = asked["file"]
        answer = {
            "batch": None,
            "needs": None,
            "profiles": [],
            "date_orders": [],
            "unreadable_lines": [],
        }
        if sent.size > netflix_file.MAX_BYTES:
            return Response({"detail": "too_large"}, status=400)
        try:
            reading = netflix_file.read(
                sent.read(),
                profiles=asked.get("profiles", ()),
                date_order=asked.get("date_order", ""),
            )
        except netflix_file.BadFileError as error:
            return Response({"detail": error.reason}, status=400)
        except netflix_file.ChoiceNeededError as question:
            answer["needs"] = question.what
            key = "profiles" if question.what == "profiles" else "date_orders"
            answer[key] = question.options
            return Response(UploadedSerializer(answer).data)

        with transaction.atomic():
            batch = intake.receive(
                request.user,
                NETFLIX,
                SyncBatch.Origin.FILE,
                reading.entries,
                language=reading.language or asked.get("language", ""),
            )
            batch.invalid += reading.unreadable
            batch.save(update_fields=["invalid", "updated_at"])
            decisions.process(batch)
        batch.refresh_from_db()
        answer["batch"] = summary.batch_summary(batch)
        answer["unreadable_lines"] = reading.examples
        return Response(UploadedSerializer(answer).data, status=201)


urlpatterns = [
    path("pending/", PendingView.as_view(), name="shelfaware_api_sync_pending"),
    path("batches/", BatchesView.as_view(), name="shelfaware_api_sync_batches"),
    path(
        "batches/<int:batch_id>/",
        BatchView.as_view(),
        name="shelfaware_api_sync_batch",
    ),
    path(
        "batches/<int:batch_id>/confirm/",
        ConfirmView.as_view(),
        name="shelfaware_api_sync_confirm",
    ),
    path(
        "batches/<int:batch_id>/days/",
        DaysView.as_view(),
        name="shelfaware_api_sync_days",
    ),
    path(
        "batches/<int:batch_id>/restore/",
        RestoreView.as_view(),
        name="shelfaware_api_sync_restore",
    ),
    path(
        "batches/<int:batch_id>/review/",
        BatchReviewView.as_view(),
        name="shelfaware_api_sync_batch_review",
    ),
    path(
        "batches/<int:batch_id>/titles/<int:title_id>/viewings/",
        TitleViewingsView.as_view(),
        name="shelfaware_api_sync_title_viewings",
    ),
    path("episodes/", EpisodesView.as_view(), name="shelfaware_api_sync_episodes"),
    path("review/", ReviewView.as_view(), name="shelfaware_api_sync_review"),
    path("search/", CatalogueView.as_view(), name="shelfaware_api_sync_search"),
    path(
        "titles/<int:title_id>/",
        SyncTitleView.as_view(),
        name="shelfaware_api_sync_title",
    ),
    path(
        "viewings/",
        ViewingsAnswerView.as_view(),
        name="shelfaware_api_sync_viewings",
    ),
    path("data/", DataView.as_view(), name="shelfaware_api_sync_data"),
    path(
        "files/netflix/",
        NetflixFileView.as_view(),
        name="shelfaware_api_sync_netflix",
    ),
]
