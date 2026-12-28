from http import HTTPStatus

import requests
from django.contrib.auth.decorators import login_not_required
from django.core.cache import cache
from django.http import Http404
from django.urls import reverse
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from app.models import MediaTypes, Sources
from app.providers.services import ProviderAPIError
from events import tasks as event_tasks
from shelfaware import (
    actions,
    agenda,
    anime_episodes,
    catalogue,
    details,
    discover,
    episode_credits,
    episode_page,
    episodes,
    home,
    states,
    stats,
)
from shelfaware.api.serializers import (
    EpisodeChangeSerializer,
    EpisodeCreditsSerializer,
    EpisodePageSerializer,
    EpisodeRecordSerializer,
    AddedSerializer,
    AddSerializer,
    AnimeEpisodesSerializer,
    AnimeMovedSerializer,
    AnimeMoveSerializer,
    CalendarQuerySerializer,
    CalendarSerializer,
    ContinueQuerySerializer,
    ContinueSerializer,
    DashboardQuerySerializer,
    DashboardSerializer,
    DiscoverQuerySerializer,
    DiscoverSerializer,
    DismissSerializer,
    EntryChangeSerializer,
    EpisodeDateSerializer,
    FacetsQuerySerializer,
    FacetsSerializer,
    GivenBackSerializer,
    HomeLayoutSerializer,
    HomeSectionsSerializer,
    LanguageSerializer,
    LibraryQuerySerializer,
    LibrarySerializer,
    LibraryStatusSerializer,
    ListMembershipSerializer,
    MediaQuerySerializer,
    MeSerializer,
    MonthQuerySerializer,
    MonthSerializer,
    OwnedSerializer,
    PickQuerySerializer,
    PickSerializer,
    ProgressSerializer,
    RankingQuerySerializer,
    RankingSerializer,
    RecordedSerializer,
    ReleasesSerializer,
    ScoreQuerySerializer,
    ScoreTitlesSerializer,
    SearchQuerySerializer,
    SearchSerializer,
    SeasonEpisodesSerializer,
    SeasonScoreChangeSerializer,
    SeasonScoreSerializer,
    SuggestedIdentitySerializer,
    TagListSerializer,
    TitleChangeSerializer,
    TitleDataSerializer,
    TitleInfoSerializer,
    TitleSerializer,
    UndoSerializer,
    UnplayedSerializer,
    WatchDateSerializer,
)
from shelfaware.library import describe, facets, library, types_with_titles
from shelfaware.tasks import fill_suggestions

PROVIDER_ERRORS = (ProviderAPIError, requests.RequestException)
# Between two requests to prepare the suggestions out of turn.
FILL_AGAIN = 10 * 60
# How the address says each filter by company, and the filter.
COMPANIES = {"studio": "studios", "developer": "developers", "publisher": "publishers"}


def _provider_down(error=None):
    # Nothing was saved: every change is one transaction.
    body = {"detail": "provider_unavailable"}
    provider = getattr(error, "provider", None)
    if provider in Sources.values:
        body["provider"] = Sources(provider).label
    return Response(body, status=503)


def _title(user, item_id):
    """Return the title as the library shows it now."""
    return describe(user, [actions.entry_for(user, item_id)])[0]


def _series_of(user, item_id):
    """Return the user's series of this title, or raise Http404."""
    entry = actions.entry_for(user, item_id)
    if entry.item.media_type != MediaTypes.TV.value:
        msg = "series not found"
        raise Http404(msg)
    return entry


def _watched_on(request):
    """Return the date sent with a viewing; now when none was."""
    body = WatchDateSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    return body.validated_data.get("date", episodes.now())


def _refused(error):
    return Response({"detail": error.reason}, status=409)


def _recorded(user, item_id, act):
    """Answer a change that can be undone: what happened and the title now."""
    try:
        done = act()
    except actions.QuickActionError as error:
        return _refused(error)
    except PROVIDER_ERRORS as error:
        return _provider_down(error)
    done["title"] = _title(user, item_id)
    return Response(RecordedSerializer(done).data)


# Yamtrack's LoginRequiredMiddleware would redirect API calls to the login
# page; API views opt out and let DRF answer 401/403 instead.
@method_decorator(login_not_required, name="dispatch")
class MeView(APIView):
    """Who is logged in."""

    @extend_schema(responses=MeSerializer)
    def get(self, request):
        """Return the authenticated user."""
        return Response(MeSerializer(request.user).data)


@method_decorator(login_not_required, name="dispatch")
class LibraryView(APIView):
    """Titles of the logged user's library."""

    @extend_schema(parameters=[LibraryQuerySerializer], responses=LibrarySerializer)
    def get(self, request):
        """Return a page of titles, filtered and sorted."""
        query = LibraryQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        asked = dict(query.validated_data)
        asked["tags"] = asked.pop("tag", None)
        asked["genres"] = asked.pop("genre", None)
        asked["platforms"] = asked.pop("platform", None)
        for one, many in COMPANIES.items():
            asked[many] = asked.pop(one, None)
        data = library(request.user, **asked)
        data["media_types"] = types_with_titles(request.user)
        return Response(LibrarySerializer(data).data)

    @extend_schema(request=AddSerializer, responses=AddedSerializer)
    def post(self, request):
        """Add a title found in the catalogue."""
        body = AddSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            item, media = actions.add(request.user, **body.validated_data)
        except PROVIDER_ERRORS as error:
            return _provider_down(error)
        data = {
            "title": _title(request.user, item.id),
            "entry_id": media.id if media else None,
        }
        return Response(AddedSerializer(data).data, status=201 if media else 200)


@method_decorator(login_not_required, name="dispatch")
class HomeLayoutView(APIView):
    """The sections of Início."""

    @extend_schema(responses=HomeLayoutSerializer)
    def get(self, request):
        """Return the sections in their order."""
        return Response(HomeLayoutSerializer(home.layout(request.user)).data)

    @extend_schema(request=HomeSectionsSerializer, responses=HomeLayoutSerializer)
    def put(self, request):
        """Save the sections and their order."""
        body = HomeSectionsSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        sections = body.validated_data["sections"]
        if home.unknown_sections(request.user, sections):
            return Response({"detail": "unknown_section"}, status=400)
        home.save_layout(request.user, sections)
        return self.get(request)

    @extend_schema(responses=HomeLayoutSerializer)
    def delete(self, request):
        """Restore the default sections."""
        home.restore_layout(request.user)
        return self.get(request)


@method_decorator(login_not_required, name="dispatch")
class ContinueView(APIView):
    """What to continue."""

    @extend_schema(parameters=[ContinueQuerySerializer], responses=ContinueSerializer)
    def get(self, request):
        """Return what is in progress and then what is paused."""
        query = ContinueQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = home.continuing(request.user, **query.validated_data)
        return Response(ContinueSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class MonthView(APIView):
    """Serve "Seu mês" on Início."""

    @extend_schema(parameters=[MonthQuerySerializer], responses=MonthSerializer)
    def get(self, request):
        """Return the numbers of a month and of the one before."""
        query = MonthQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = home.month(request.user, **query.validated_data)
        return Response(MonthSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class CalendarView(APIView):
    """A month of Calendário."""

    @extend_schema(parameters=[CalendarQuerySerializer], responses=CalendarSerializer)
    def get(self, request):
        """Return the days of a month that have releases or consumption."""
        query = CalendarQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = agenda.month(request.user, **query.validated_data)
        data["feed_url"] = request.build_absolute_uri(
            reverse("download_calendar", args=[request.user.token]),
        )
        return Response(CalendarSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class CalendarRefreshView(APIView):
    """Ask Yamtrack to fetch the release dates again."""

    @extend_schema(request=None, responses={202: None})
    def post(self, request):
        """Queue the refresh; it takes a while."""
        event_tasks.reload_calendar.delay(request.user)
        return Response(status=202)


@method_decorator(login_not_required, name="dispatch")
class DashboardView(APIView):
    """A year, or everything, in numbers."""

    @extend_schema(
        parameters=[DashboardQuerySerializer],
        responses=DashboardSerializer,
    )
    def get(self, request):
        """Return the numbers of the period."""
        query = DashboardQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = stats.dashboard(request.user, **query.validated_data)
        return Response(DashboardSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class DashboardScoresView(APIView):
    """The titles behind a bar of "Minhas notas"."""

    @extend_schema(
        parameters=[ScoreQuerySerializer],
        responses=ScoreTitlesSerializer,
    )
    def get(self, request):
        """Return the titles of one score in the period."""
        query = ScoreQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = stats.scores(request.user, **query.validated_data)
        return Response(ScoreTitlesSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class DashboardLibraryView(APIView):
    """The library as it is today, whatever the period."""

    @extend_schema(
        parameters=[MediaQuerySerializer],
        responses=LibraryStatusSerializer,
    )
    def get(self, request):
        """Return titles per status and media, and the time of the planned."""
        query = MediaQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = stats.library_status(request.user, **query.validated_data)
        return Response(LibraryStatusSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class ReleasesView(APIView):
    """What comes out next."""

    @extend_schema(parameters=[MediaQuerySerializer], responses=ReleasesSerializer)
    def get(self, request):
        """Return the next release of each title followed."""
        query = MediaQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = home.releases(request.user, **query.validated_data)
        return Response(ReleasesSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class EntryView(APIView):
    """One viewing of a title."""

    @extend_schema(request=EntryChangeSerializer, responses={204: None})
    def patch(self, request, media_type, entry_id):
        """Change dates, note or hours."""
        body = EntryChangeSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            actions.edit_entry(
                request.user,
                media_type,
                entry_id,
                body.validated_data,
            )
        except actions.QuickActionError as error:
            return _refused(error)
        return Response(status=204)

    @extend_schema(responses={204: None})
    def delete(self, request, media_type, entry_id):
        """Delete a viewing, or undo an addition."""
        actions.remove_entry(request.user, media_type, entry_id)
        return Response(status=204)


@method_decorator(login_not_required, name="dispatch")
class SearchView(APIView):
    """The online catalogue of one media type."""

    @extend_schema(parameters=[SearchQuerySerializer], responses=SearchSerializer)
    def get(self, request):
        """Search the default provider of the media type."""
        query = SearchQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        asked = query.validated_data
        try:
            data = catalogue.search(
                request.user,
                asked["media"],
                asked["q"],
                asked["page"],
            )
        except PROVIDER_ERRORS as error:
            return _provider_down(error)
        return Response(SearchSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class TitleView(APIView):
    """One title of the logged user's library."""

    @extend_schema(request=TitleChangeSerializer, responses=TitleSerializer)
    def patch(self, request, item_id):
        """Change the status, score, mark or tags of a title."""
        entry = actions.entry_for(request.user, item_id)
        change = TitleChangeSerializer(data=request.data)
        change.is_valid(raise_exception=True)
        try:
            actions.change(request.user, entry, change.validated_data)
        except PROVIDER_ERRORS:
            return _provider_down()
        return Response(TitleSerializer(_title(request.user, item_id)).data)

    @extend_schema(responses={204: None})
    def delete(self, request, item_id):
        """Take the title out of the library, with all that was recorded."""
        actions.remove_title(request.user, item_id)
        return Response(status=204)


@method_decorator(login_not_required, name="dispatch")
class ProgressView(APIView):
    """The quick action of a title."""

    @extend_schema(request=ProgressSerializer, responses=RecordedSerializer)
    def post(self, request, item_id):
        """Record the next step: an episode, hours, pages..."""
        entry = actions.entry_for(request.user, item_id)
        body = ProgressSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        amount = body.validated_data.get("amount")
        number = body.validated_data.get("to")
        date = body.validated_data.get("date", actions.NOT_GIVEN)
        return _recorded(
            request.user,
            item_id,
            lambda: (
                actions.record(request.user, entry, amount, date)
                if number is None
                else actions.set_progress(request.user, entry, number, date)
            ),
        )


@method_decorator(login_not_required, name="dispatch")
class UndoView(APIView):
    """Reverse a quick action."""

    @extend_schema(request=UndoSerializer, responses=TitleSerializer)
    def post(self, request, item_id):
        """Put progress, status and dates back."""
        entry = actions.entry_for(request.user, item_id)
        body = UndoSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            actions.undo(request.user, entry, body.validated_data["token"])
        except actions.QuickActionError as error:
            return Response({"detail": error.reason}, status=409)
        except PROVIDER_ERRORS:
            return _provider_down()
        return Response(TitleSerializer(_title(request.user, item_id)).data)


def _moved(act):
    """Answer a correction of which anime a title goes with."""
    try:
        token = act()
    except actions.QuickActionError as error:
        return _refused(error)
    return Response(AnimeMovedSerializer({"undo": token}).data)


@method_decorator(login_not_required, name="dispatch")
class AnimeGroupView(APIView):
    """Which anime a title goes with (spec 0020)."""

    @extend_schema(request=AnimeMoveSerializer, responses=AnimeMovedSerializer)
    def put(self, request, item_id):
        """Join it, with all that goes with it, to another; or separate it."""
        item = actions.entry_for(request.user, item_id).item
        body = AnimeMoveSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        if (other := body.validated_data["with"]) is None:
            return _moved(lambda: actions.separate_anime(request.user, item))
        target = actions.entry_for(request.user, other).item
        return _moved(lambda: actions.join_anime(request.user, item, target))

    @extend_schema(responses=AnimeMovedSerializer)
    def delete(self, request, item_id):
        """Give it back to where MyAnimeList puts it."""
        item = actions.entry_for(request.user, item_id).item
        return _moved(lambda: actions.restore_anime(request.user, item))


@method_decorator(login_not_required, name="dispatch")
class AnimeGroupUndoView(APIView):
    """Take back a correction."""

    @extend_schema(request=UndoSerializer, responses={204: None})
    def post(self, request, item_id):
        """Put the corrections back as they were."""
        actions.entry_for(request.user, item_id)
        body = UndoSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            actions.undo_anime_move(request.user, body.validated_data["token"])
        except actions.QuickActionError as error:
            return _refused(error)
        return Response(status=204)


@method_decorator(login_not_required, name="dispatch")
class TitleDataView(APIView):
    """What the user did with a title, in the library or not."""

    @extend_schema(responses=TitleDataSerializer)
    def get(self, request, media_type, source, media_id):
        """Return viewings and numbers; reads the database only."""
        data = details.title_data(request.user, media_type, source, media_id)
        return Response(TitleDataSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class TitleInfoView(APIView):
    """What the provider says about a title."""

    @extend_schema(responses=TitleInfoSerializer)
    def get(self, request, media_type, source, media_id):
        """Return facts, synopsis and related titles."""
        try:
            data = details.info(request.user, media_type, source, media_id)
        except PROVIDER_ERRORS as error:
            if getattr(error, "status_code", None) == HTTPStatus.NOT_FOUND:
                return Response({"detail": "not_found"}, status=HTTPStatus.NOT_FOUND)
            return _provider_down(error)
        return Response(TitleInfoSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class SeasonView(APIView):
    """The episodes of one season of a series."""

    @extend_schema(responses=SeasonEpisodesSerializer)
    def get(self, request, media_type, source, media_id, number):
        """Return the episodes and when the user watched each."""
        try:
            data = details.season(request.user, media_type, source, media_id, number)
        except PROVIDER_ERRORS as error:
            return _provider_down(error)
        episode_page.mark_rows(request.user, media_type, media_id, data, number)
        if media_type == MediaTypes.TV.value:
            data |= episode_page.season_record(request.user, media_id, number)
        return Response(SeasonEpisodesSerializer(data).data)

    @extend_schema(
        request=SeasonScoreChangeSerializer,
        responses=SeasonScoreSerializer,
    )
    def patch(self, request, media_type, source, media_id, number):
        """Give the season a score, or take it away."""
        if media_type != MediaTypes.TV.value or source != Sources.TMDB.value:
            msg = "season not found"
            raise Http404(msg)
        change = SeasonScoreChangeSerializer(data=request.data)
        change.is_valid(raise_exception=True)
        data = episode_page.save_season_score(
            request.user,
            media_id,
            number,
            change.validated_data["score"],
        )
        return Response(SeasonScoreSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class EpisodePageView(APIView):
    """One episode of a series or anime: its page and what is said of it."""

    @extend_schema(
        parameters=[LanguageSerializer],
        responses=EpisodePageSerializer,
        operation_id="episode_page",
    )
    def get(self, request, media_type, source, media_id, code):
        """Return the episode, the ones around it and the user's record."""
        query = LanguageSerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        try:
            data = episode_page.page(
                request.user,
                media_type,
                source,
                media_id,
                code,
                query.validated_data["lang"],
            )
        except PROVIDER_ERRORS as error:
            return _provider_down(error)
        return Response(EpisodePageSerializer(data).data)

    @extend_schema(
        parameters=[LanguageSerializer],
        request=EpisodeChangeSerializer,
        responses=EpisodeRecordSerializer,
    )
    def patch(self, request, media_type, source, media_id, code):
        """Change the score, the note or the favourite mark."""
        query = LanguageSerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        change = EpisodeChangeSerializer(data=request.data)
        change.is_valid(raise_exception=True)
        try:
            data = episode_page.save(
                request.user,
                media_type,
                source,
                media_id,
                code,
                change.validated_data,
                query.validated_data["lang"],
            )
        except actions.QuickActionError as error:
            return _refused(error)
        except PROVIDER_ERRORS as error:
            return _provider_down(error)
        return Response(EpisodeRecordSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class EpisodeCreditsView(APIView):
    """What TMDB says of one episode, asked apart from its page."""

    @extend_schema(responses=EpisodeCreditsSerializer)
    def get(self, request, media_type, source, media_id, code):
        """Return who made the episode and what the public thinks of it."""
        try:
            data = episode_credits.of(request.user, media_type, source, media_id, code)
        except episode_credits.FAILURES:
            episode_credits.logger.warning(
                "TMDB episode of %s %s %s not available",
                media_type,
                media_id,
                code,
                exc_info=True,
            )
            return Response(status=HTTPStatus.SERVICE_UNAVAILABLE)
        return Response(EpisodeCreditsSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class ViewingsView(APIView):
    """Watching or playing a title again."""

    @extend_schema(request=WatchDateSerializer, responses=AddedSerializer)
    def post(self, request, item_id):
        """Add a new viewing of a completed title."""
        entry = actions.entry_for(request.user, item_id)
        when = _watched_on(request)
        try:
            media = actions.watch_again(request.user, entry, when)
        except actions.QuickActionError as error:
            return _refused(error)
        except PROVIDER_ERRORS as error:
            return _provider_down(error)
        data = {"title": _title(request.user, item_id), "entry_id": media.id}
        return Response(AddedSerializer(data).data, status=201)


@method_decorator(login_not_required, name="dispatch")
class EpisodeView(APIView):
    """One episode of a series in the library."""

    @extend_schema(request=WatchDateSerializer, responses=RecordedSerializer)
    def post(self, request, item_id, season, episode):
        """Record one viewing."""
        show = _series_of(request.user, item_id)
        when = _watched_on(request)
        return _recorded(
            request.user,
            item_id,
            lambda: episodes.watch(request.user, show, season, episode, when),
        )

    @extend_schema(responses={200: TitleSerializer})
    def delete(self, request, item_id, season, episode):
        """Remove the latest viewing."""
        show = _series_of(request.user, item_id)
        try:
            episodes.unwatch(request.user, show, season, episode)
        except PROVIDER_ERRORS as error:
            return _provider_down(error)
        return Response(TitleSerializer(_title(request.user, item_id)).data)


@method_decorator(login_not_required, name="dispatch")
class WatchReleasedView(APIView):
    """Every released episode of a season at once."""

    @extend_schema(request=None, responses=RecordedSerializer)
    def post(self, request, item_id, season):
        """Record the ones not seen yet."""
        show = _series_of(request.user, item_id)
        return _recorded(
            request.user,
            item_id,
            lambda: episodes.watch_released(request.user, show, season),
        )


@method_decorator(login_not_required, name="dispatch")
class EpisodeDateView(APIView):
    """One viewing of an episode."""

    @extend_schema(request=EpisodeDateSerializer, responses={204: None})
    def patch(self, request, episode_id):
        """Correct the date it was watched."""
        body = EpisodeDateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        episodes.change_date(
            request.user,
            episode_id,
            body.validated_data["end_date"],
        )
        return Response(status=204)

    @extend_schema(responses={204: None})
    def delete(self, request, episode_id):
        """Delete this viewing."""
        episodes.remove_viewing(request.user, episode_id)
        return Response(status=204)


@method_decorator(login_not_required, name="dispatch")
class TitleListsView(APIView):
    """Which of the user's lists have a title."""

    @extend_schema(responses=ListMembershipSerializer)
    def get(self, request, item_id):
        """Return every list the user may edit."""
        entry = actions.entry_for(request.user, item_id)
        data = {"results": actions.lists_of(request.user, entry.item)}
        return Response(ListMembershipSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class TitleListView(APIView):
    """A title in one list."""

    @extend_schema(request=None, responses={204: None})
    def put(self, request, item_id, list_id):
        """Add the title to the list."""
        return self._set(request, item_id, list_id, member=True)

    @extend_schema(responses={204: None})
    def delete(self, request, item_id, list_id):
        """Take the title out of the list."""
        return self._set(request, item_id, list_id, member=False)

    def _set(self, request, item_id, list_id, *, member):
        entry = actions.entry_for(request.user, item_id)
        actions.set_list_membership(request.user, entry.item, list_id, member=member)
        return Response(status=204)


@method_decorator(login_not_required, name="dispatch")
class TidyQueueView(APIView):
    """Sorting out the queue: the games never played (spec 0014)."""

    @extend_schema(responses=UnplayedSerializer)
    def get(self, request):
        """Return how many imported games never played are in the queue."""
        data = {"count": len(states.unplayed_imports(request.user))}
        return Response(UnplayedSerializer(data).data)

    @extend_schema(request=None, responses=OwnedSerializer)
    def post(self, request):
        """Move them all to owned."""
        data = {"items": states.own_unplayed(request.user)}
        return Response(OwnedSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class TidyUndoView(APIView):
    """Undoing the sorting out."""

    @extend_schema(request=OwnedSerializer, responses=GivenBackSerializer)
    def post(self, request):
        """Put back in the queue what was moved and not changed since."""
        body = OwnedSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        restored = states.give_back(request.user, body.validated_data["items"])
        return Response(GivenBackSerializer({"restored": restored}).data)


@method_decorator(login_not_required, name="dispatch")
class FacetsView(APIView):
    """What the library can be filtered by."""

    @extend_schema(parameters=[FacetsQuerySerializer], responses=FacetsSerializer)
    def get(self, request):
        """Return what the user's titles can be filtered by."""
        query = FacetsQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = facets(request.user, **query.validated_data)
        return Response(FacetsSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class TagListView(APIView):
    """Tags of the logged user."""

    @extend_schema(responses=TagListSerializer)
    def get(self, request):
        """Return the tags in use."""
        data = {"results": actions.tag_names(request.user)}
        return Response(TagListSerializer(data).data)


@method_decorator([login_not_required, ensure_csrf_cookie], name="dispatch")
class CsrfView(APIView):
    """Set the CSRF cookie the front needs before its first POST."""

    permission_classes = [AllowAny]

    @extend_schema(responses={204: None})
    def get(self, request):  # noqa: ARG002
        """Return no content; the cookie is the point."""
        return Response(status=204)


@method_decorator(login_not_required, name="dispatch")
class DiscoverView(APIView):
    """What Descobrir suggests."""

    @extend_schema(parameters=[DiscoverQuerySerializer], responses=DiscoverSerializer)
    def get(self, request):
        """Return what Descobrir shows, from what is stored."""
        query = DiscoverQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = discover.screen(request.user, **query.validated_data)
        # The first time the job runs at once, not at its next turn.
        if data["preparing"] and cache.add("shelfaware_fill_queued", 1, FILL_AGAIN):
            fill_suggestions.delay()
        return Response(DiscoverSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class RankingView(APIView):
    """The popular titles, "Em alta no mundo"."""

    @extend_schema(parameters=[RankingQuerySerializer], responses=RankingSerializer)
    def get(self, request):
        """Return the ten most popular of a media."""
        query = RankingQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        asked = query.validated_data
        data = discover.ranking(
            request.user,
            asked["media"],
            asked["mode"],
            asked.get("genre", ()),
        )
        return Response(RankingSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class PickView(APIView):
    """One title drawn, "Decidir por mim"."""

    @extend_schema(parameters=[PickQuerySerializer], responses=PickSerializer)
    def get(self, request):
        """Draw a title that fits the answers, from what is stored."""
        query = PickQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = discover.draw(request.user, **query.validated_data)
        return Response(PickSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class DismissedView(APIView):
    """The titles left out of the suggestions."""

    @extend_schema(request=DismissSerializer, responses={204: None})
    def post(self, request):
        """Stop suggesting this title, ever or for a while."""
        body = DismissSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        discover.dismiss(request.user, **body.validated_data)
        return Response(status=HTTPStatus.NO_CONTENT)

    @extend_schema(parameters=[SuggestedIdentitySerializer], responses={204: None})
    def delete(self, request):
        """Let the title be suggested again."""
        query = SuggestedIdentitySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        discover.undismiss(request.user, **query.validated_data)
        return Response(status=HTTPStatus.NO_CONTENT)


def _anime_of(user, item_id):
    """Return the user's latest entry of this anime, or raise Http404."""
    entry = actions.entry_for(user, item_id)
    if entry.item.media_type != MediaTypes.ANIME.value:
        msg = "title not found"
        raise Http404(msg)
    return entry


@method_decorator(login_not_required, name="dispatch")
class AnimeEpisodesView(APIView):
    """The episodes of an anime, in the library or not."""

    @extend_schema(
        parameters=[LanguageSerializer],
        responses=AnimeEpisodesSerializer,
    )
    def get(self, request, media_id):
        """Return the episodes, the specials and what was watched."""
        query = LanguageSerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        kind, source = MediaTypes.ANIME.value, Sources.MAL.value
        try:
            details.check_identity(request.user, kind, source, media_id)
            data = anime_episodes.episodes(
                request.user,
                media_id,
                query.validated_data["lang"],
            )
        except PROVIDER_ERRORS as error:
            return _provider_down(error)
        episode_page.mark_rows(request.user, kind, media_id, data)
        return Response(AnimeEpisodesSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class AnimeEpisodeView(APIView):
    """One episode of an anime in the library."""

    @extend_schema(request=WatchDateSerializer, responses=RecordedSerializer)
    def post(self, request, item_id, number):
        """Record one viewing."""
        entry = _anime_of(request.user, item_id)
        when = _watched_on(request)
        return _recorded(
            request.user,
            item_id,
            lambda: anime_episodes.watch(request.user, entry, number, when),
        )

    @extend_schema(responses={200: TitleSerializer})
    def delete(self, request, item_id, number):
        """Remove the latest viewing."""
        entry = _anime_of(request.user, item_id)
        try:
            anime_episodes.unwatch(request.user, entry, number)
        except PROVIDER_ERRORS as error:
            return _provider_down(error)
        return Response(TitleSerializer(_title(request.user, item_id)).data)


@method_decorator(login_not_required, name="dispatch")
class AnimeReleasedView(APIView):
    """Every released episode of an anime at once."""

    @extend_schema(request=None, responses=RecordedSerializer)
    def post(self, request, item_id):
        """Record the ones not watched yet."""
        entry = _anime_of(request.user, item_id)
        return _recorded(
            request.user,
            item_id,
            lambda: anime_episodes.watch_released(request.user, entry),
        )


@method_decorator(login_not_required, name="dispatch")
class AnimeSpecialView(APIView):
    """One special of the series of an anime in the library."""

    @extend_schema(request=WatchDateSerializer, responses=RecordedSerializer)
    def post(self, request, item_id, special):
        """Record one viewing."""
        entry = _anime_of(request.user, item_id)
        when = _watched_on(request)
        return _recorded(
            request.user,
            item_id,
            lambda: anime_episodes.watch_special(request.user, entry, special, when),
        )

    @extend_schema(responses={200: TitleSerializer})
    def delete(self, request, item_id, special):
        """Remove the latest viewing."""
        entry = _anime_of(request.user, item_id)
        anime_episodes.unwatch_special(request.user, entry, special)
        return Response(TitleSerializer(_title(request.user, item_id)).data)


@method_decorator(login_not_required, name="dispatch")
class AnimeViewingView(APIView):
    """One viewing of an episode of an anime."""

    @extend_schema(request=EpisodeDateSerializer, responses={204: None})
    def patch(self, request, viewing_id):
        """Correct when it was watched."""
        body = EpisodeDateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        anime_episodes.change_date(
            request.user,
            viewing_id,
            body.validated_data["end_date"],
        )
        return Response(status=204)

    @extend_schema(responses={204: None})
    def delete(self, request, viewing_id):
        """Delete it."""
        try:
            anime_episodes.remove_viewing(request.user, viewing_id)
        except PROVIDER_ERRORS as error:
            return _provider_down(error)
        return Response(status=204)
