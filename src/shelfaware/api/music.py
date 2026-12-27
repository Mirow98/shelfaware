"""Music (spec 0024): the search, the library of songs and their three pages.

A stored album, artist or track is answered from the database. What is not there
yet is asked of MusicBrainz, for a few seconds.
"""

import requests
from django.contrib.auth.decorators import login_not_required
from django.http import Http404
from django.urls import path
from django.utils.decorators import method_decorator
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from app.providers.services import ProviderAPIError
from shelfaware.models import MusicAlbum
from shelfaware.music import (
    catalogue,
    lyrics,
    musicbrainz,
    pages,
    records,
    shelf,
    video,
)

ALBUM_KINDS = [(value, value) for value in MusicAlbum.Kind.values]
SEARCH_KINDS = ["albums", "artists", "tracks"]
# The provider did not answer, or answered badly.
UNAVAILABLE = (ProviderAPIError, requests.RequestException)


class CreditSerializer(serializers.Serializer):
    """One artist of an album or track, with the words that join the next."""

    mbid = serializers.CharField()
    name = serializers.CharField()
    joined = serializers.CharField(allow_blank=True)


class AlbumRefSerializer(serializers.Serializer):
    """The album a song is shown with."""

    mbid = serializers.CharField()
    title = serializers.CharField()


class SongSerializer(serializers.Serializer):
    """One song of the library: the card of music."""

    mbid = serializers.CharField()
    title = serializers.CharField()
    artists = CreditSerializer(many=True)
    album = AlbumRefSerializer(allow_null=True)
    image = serializers.URLField(allow_null=True)
    score = serializers.FloatField(allow_null=True)
    favorite = serializers.BooleanField()
    status = serializers.CharField(
        allow_null=True,
        help_text="Of its album; null when the album is not in the library.",
    )
    matched = serializers.ListField(
        child=serializers.ChoiceField(choices=shelf.FIELDS),
        help_text="What the search matched.",
    )


class PlacedSongSerializer(SongSerializer):
    """A song among the other titles."""

    at = serializers.IntegerField(help_text="Its place in the page.")


class SongQuerySerializer(serializers.Serializer):
    """Query string of the music library."""

    q = serializers.CharField(required=False, allow_blank=True, max_length=200)
    status = serializers.ListField(
        child=serializers.CharField(max_length=20),
        required=False,
    )
    favorite = serializers.BooleanField(required=False)
    scored = serializers.BooleanField(required=False)
    offset = serializers.IntegerField(min_value=0, default=0)
    limit = serializers.IntegerField(min_value=1, max_value=60, default=40)


class SongsSerializer(serializers.Serializer):
    """One page of the music library."""

    results = SongSerializer(many=True)
    total = serializers.IntegerField(help_text="Songs that pass the filters.")
    library_total = serializers.IntegerField()
    next_offset = serializers.IntegerField(allow_null=True)
    statuses = serializers.ListField(
        child=serializers.CharField(),
        help_text="The statuses the albums of the songs have.",
    )


class AlbumCardSerializer(serializers.Serializer):
    """An album in a row of albums."""

    mbid = serializers.CharField()
    title = serializers.CharField()
    kind = serializers.ChoiceField(choices=ALBUM_KINDS)
    released = serializers.CharField(
        allow_blank=True,
        help_text="A day, a month, a year or empty.",
    )
    image = serializers.URLField(allow_null=True)
    artists = CreditSerializer(many=True)
    status = serializers.CharField(allow_null=True)
    score = serializers.FloatField(allow_null=True)


class ColorsSerializer(serializers.Serializer):
    """Colours read from a cover."""

    background = serializers.CharField()
    accent = serializers.CharField()
    text = serializers.CharField()


class HearingSerializer(serializers.Serializer):
    """One time an album was heard."""

    id = serializers.IntegerField()
    heard_at = serializers.DateTimeField(allow_null=True)


class AlbumEntrySerializer(serializers.Serializer):
    """What the user said of an album."""

    status = serializers.CharField()
    score = serializers.FloatField(allow_null=True)
    note = serializers.CharField(allow_blank=True)
    favorite = serializers.BooleanField()
    edition = serializers.CharField(allow_blank=True)
    tags = serializers.ListField(child=serializers.CharField())
    added_at = serializers.DateTimeField()
    hearings = HearingSerializer(many=True)


class EditionSerializer(serializers.Serializer):
    """One track list an album was released with."""

    id = serializers.CharField()
    title = serializers.CharField()
    date = serializers.CharField(allow_blank=True)
    about = serializers.CharField(allow_blank=True)
    tracks = serializers.IntegerField()


class AlbumTrackSerializer(serializers.Serializer):
    """A track on the page of its album."""

    mbid = serializers.CharField()
    title = serializers.CharField()
    length = serializers.IntegerField(allow_null=True, help_text="Milliseconds.")
    disc = serializers.IntegerField()
    number = serializers.IntegerField()
    artists = CreditSerializer(many=True)
    score = serializers.FloatField(allow_null=True)
    favorite = serializers.BooleanField()
    kept = serializers.BooleanField()


class AverageSerializer(serializers.Serializer):
    """The mean of the scores of the tracks."""

    score = serializers.FloatField()
    count = serializers.IntegerField()


class AlbumPageSerializer(serializers.Serializer):
    """The page of an album."""

    mbid = serializers.CharField()
    title = serializers.CharField()
    kind = serializers.ChoiceField(choices=ALBUM_KINDS)
    released = serializers.CharField(allow_blank=True)
    image = serializers.URLField(allow_null=True)
    colors = ColorsSerializer(allow_null=True)
    artists = CreditSerializer(many=True)
    entry = AlbumEntrySerializer(allow_null=True)
    edition = serializers.CharField(allow_blank=True)
    editions = EditionSerializer(many=True)
    tracks = AlbumTrackSerializer(many=True)
    track_average = AverageSerializer(allow_null=True)
    others = AlbumCardSerializer(many=True, help_text="Of the same artists.")


class ArtistPageSerializer(serializers.Serializer):
    """The page of an artist."""

    mbid = serializers.CharField()
    name = serializers.CharField()
    kind = serializers.CharField(allow_blank=True)
    albums = AlbumCardSerializer(many=True)


class TrackPageSerializer(serializers.Serializer):
    """The page of a track."""

    mbid = serializers.CharField()
    title = serializers.CharField()
    length = serializers.IntegerField(allow_null=True)
    artists = CreditSerializer(many=True)
    album = AlbumCardSerializer(allow_null=True)
    colors = ColorsSerializer(allow_null=True)
    disc = serializers.IntegerField(allow_null=True)
    number = serializers.IntegerField(allow_null=True)
    albums = AlbumCardSerializer(many=True)
    score = serializers.FloatField(allow_null=True)
    favorite = serializers.BooleanField()
    kept = serializers.BooleanField()
    in_library = serializers.BooleanField()
    video = serializers.CharField(
        allow_null=True,
        help_text="The ID of the YouTube video the user linked.",
    )


class LyricsSerializer(serializers.Serializer):
    """The lyrics of a track, as the user reads them."""

    state = serializers.ChoiceField(choices=["found", "none", "instrumental"])
    text = serializers.CharField(allow_blank=True)
    own = serializers.BooleanField(help_text="Written or changed by the user.")


class OwnLyricsSerializer(serializers.Serializer):
    """The user's own lyrics."""

    text = serializers.CharField(max_length=20_000)


class TrackVideoLinkSerializer(serializers.Serializer):
    """The address of a YouTube video, as pasted."""

    url = serializers.CharField(max_length=500)


class TrackVideoSerializer(serializers.Serializer):
    """The video a track has now."""

    video = serializers.CharField(allow_null=True)


class FoundArtistSerializer(serializers.Serializer):
    """An artist found in the catalogue."""

    mbid = serializers.CharField()
    name = serializers.CharField()
    kind = serializers.CharField(allow_blank=True)
    about = serializers.CharField(allow_blank=True)
    country = serializers.CharField(allow_blank=True)
    in_library = serializers.BooleanField()


class FoundAlbumRefSerializer(serializers.Serializer):
    """The album of a track found in the catalogue."""

    mbid = serializers.CharField()
    title = serializers.CharField()
    released = serializers.CharField(allow_blank=True)
    image = serializers.URLField(allow_null=True)


class FoundTrackSerializer(serializers.Serializer):
    """A track found in the catalogue."""

    mbid = serializers.CharField()
    title = serializers.CharField()
    length = serializers.IntegerField(allow_null=True)
    artists = CreditSerializer(many=True)
    album = FoundAlbumRefSerializer(allow_null=True)
    in_library = serializers.BooleanField()


class SearchQuerySerializer(serializers.Serializer):
    """Query string of the search of music."""

    kind = serializers.ChoiceField(choices=SEARCH_KINDS)
    q = serializers.CharField(max_length=200)


class MusicSearchSerializer(serializers.Serializer):
    """What was found of the kind asked; the other two come empty."""

    albums = AlbumCardSerializer(many=True)
    artists = FoundArtistSerializer(many=True)
    tracks = FoundTrackSerializer(many=True)


class ScoreField(serializers.FloatField):
    """A score from 0 to 10 with one decimal."""

    def __init__(self, **kwargs):
        """Set the bounds."""
        super().__init__(min_value=0, max_value=10, allow_null=True, **kwargs)

    def to_internal_value(self, data):
        """Keep one decimal."""
        return round(super().to_internal_value(data), 1)


class AlbumAddSerializer(serializers.Serializer):
    """Put an album in the library."""

    status = serializers.ChoiceField(choices=records.STATUSES)
    score = ScoreField(required=False)
    date = serializers.DateTimeField(
        required=False,
        allow_null=True,
        help_text="When it was heard: null is unknown, absent is now.",
    )


class AlbumChangeSerializer(serializers.Serializer):
    """Change what was said of an album; only what is sent changes."""

    status = serializers.ChoiceField(choices=records.STATUSES, required=False)
    date = serializers.DateTimeField(required=False, allow_null=True)
    score = ScoreField(required=False)
    note = serializers.CharField(required=False, allow_blank=True, max_length=5000)
    favorite = serializers.BooleanField(required=False)
    tags = serializers.ListField(
        child=serializers.CharField(max_length=40),
        required=False,
        max_length=30,
    )
    edition = serializers.CharField(required=False, max_length=36)


class HearingAddSerializer(serializers.Serializer):
    """Another time the album was heard."""

    date = serializers.DateTimeField(required=False, allow_null=True)


class TrackChangeSerializer(serializers.Serializer):
    """Score, heart or keep a track."""

    score = ScoreField(required=False)
    favorite = serializers.BooleanField(required=False)
    kept = serializers.BooleanField(required=False)


class AlbumChangedSerializer(serializers.Serializer):
    """The album after a change, and what takes it back."""

    album = AlbumPageSerializer()
    undo = serializers.CharField(allow_null=True)


class TrackChangedSerializer(serializers.Serializer):
    """The track after a change, and what takes it back."""

    track = TrackPageSerializer()
    undo = serializers.CharField()


class MusicUndoSerializer(serializers.Serializer):
    """The token of the change to take back."""

    token = serializers.CharField()


class MusicShownSerializer(serializers.Serializer):
    """Whether music appears for the user."""

    shown = serializers.BooleanField()


@method_decorator(login_not_required, name="dispatch")
class MusicView(APIView):
    """What the views of music share."""

    provider = "MusicBrainz"

    def handle_exception(self, error):
        """Say why nothing was done: nothing was saved either."""
        if isinstance(error, musicbrainz.MissingError):
            return super().handle_exception(Http404("not in the catalogue"))
        if isinstance(error, records.QuickActionError):
            return Response({"detail": error.reason}, status=409)
        if isinstance(error, UNAVAILABLE):
            body = {"detail": "provider_unavailable", "provider": self.provider}
            return Response(body, status=503)
        return super().handle_exception(error)


def _read(serializer_class, data):
    serializer = serializer_class(data=data)
    serializer.is_valid(raise_exception=True)
    return dict(serializer.validated_data)


class SearchView(MusicView):
    """Search the public catalogue."""

    @extend_schema(
        parameters=[SearchQuerySerializer],
        responses=MusicSearchSerializer,
    )
    def get(self, request):
        """Return the albums, artists or tracks found."""
        asked = _read(SearchQuerySerializer, request.query_params)
        search = {
            "albums": pages.search_albums,
            "artists": pages.search_artists,
            "tracks": pages.search_tracks,
        }[asked["kind"]]
        found = {kind: [] for kind in SEARCH_KINDS}
        found[asked["kind"]] = search(request.user, asked["q"])
        return Response(MusicSearchSerializer(found).data)


class SongsView(MusicView):
    """The songs of the user's library."""

    @extend_schema(parameters=[SongQuerySerializer], responses=SongsSerializer)
    def get(self, request):
        """Return a page of songs, filtered and searched."""
        asked = _read(SongQuerySerializer, request.query_params)
        return Response(SongsSerializer(shelf.page(request.user, **asked)).data)


def _album_page(user, album):
    return AlbumPageSerializer(pages.album_page(user, album)).data


class AlbumView(MusicView):
    """An album and what the user said of it."""

    @extend_schema(responses=AlbumPageSerializer)
    def get(self, request, mbid):
        """Return the page of the album."""
        return Response(_album_page(request.user, catalogue.album(str(mbid))))

    @extend_schema(request=AlbumAddSerializer, responses=AlbumChangedSerializer)
    def post(self, request, mbid):
        """Put the album in the library."""
        body = _read(AlbumAddSerializer, request.data)
        album = catalogue.album(str(mbid))
        undo = records.add_album(request.user, album, **body)
        data = {"album": _album_page(request.user, album), "undo": undo}
        return Response(data, status=201 if undo else 200)

    @extend_schema(request=AlbumChangeSerializer, responses=AlbumChangedSerializer)
    def patch(self, request, mbid):
        """Change status, score, note, tags, favourite or edition."""
        body = _read(AlbumChangeSerializer, request.data)
        album = catalogue.album(str(mbid))
        records.entry_of(request.user, album)
        if edition := body.get("edition"):
            if edition not in [one["id"] for one in album.editions]:
                raise serializers.ValidationError({"edition": "unknown"})
            catalogue.edition(album, edition)
        undo = records.change_album(request.user, album, body)
        return Response({"album": _album_page(request.user, album), "undo": undo})

    @extend_schema(request=None, responses={204: None})
    def delete(self, request, mbid):
        """Take the album out of the library."""
        album = _stored(MusicAlbum, mbid)
        records.remove_album(request.user, album)
        return Response(status=204)


def _stored(model, mbid):
    record = model.objects.filter(mbid=str(mbid)).first()
    if not record:
        msg = "not found"
        raise Http404(msg)
    return record


class HearingsView(MusicView):
    """The times an album was heard."""

    @extend_schema(request=HearingAddSerializer, responses=AlbumChangedSerializer)
    def post(self, request, mbid):
        """Record that a heard album was heard again."""
        body = _read(HearingAddSerializer, request.data)
        album = _stored(MusicAlbum, mbid)
        undo = records.hear_again(request.user, album, **body)
        data = {"album": _album_page(request.user, album), "undo": undo}
        return Response(data, status=201)


class HearingView(MusicView):
    """One time an album was heard."""

    @extend_schema(request=None, responses={204: None})
    def delete(self, request, hearing_id):
        """Delete it."""
        if not records.remove_hearing(request.user, hearing_id):
            msg = "not found"
            raise Http404(msg)
        return Response(status=204)


class TrackView(MusicView):
    """A track and what the user said of it."""

    @extend_schema(responses=TrackPageSerializer)
    def get(self, request, mbid):
        """Return the page of the track."""
        track = catalogue.track(str(mbid))
        page = pages.track_page(request.user, track)
        return Response(TrackPageSerializer(page).data)

    @extend_schema(request=TrackChangeSerializer, responses=TrackChangedSerializer)
    def patch(self, request, mbid):
        """Score, heart or keep the track."""
        body = _read(TrackChangeSerializer, request.data)
        track = catalogue.track(str(mbid))
        undo = records.change_track(request.user, track, body)
        data = {"track": pages.track_page(request.user, track), "undo": undo}
        return Response(TrackChangedSerializer(data).data)


class LyricsView(MusicView):
    """The lyrics of a track."""

    provider = "LRCLIB"

    @extend_schema(responses=LyricsSerializer)
    def get(self, request, mbid):
        """Return them, fetching them the first time anybody opens the track."""
        track = catalogue.track(str(mbid))
        return Response(LyricsSerializer(lyrics.of(request.user, track)).data)

    @extend_schema(request=OwnLyricsSerializer, responses={204: None})
    def put(self, request, mbid):
        """Keep the user's own, which only they see."""
        body = _read(OwnLyricsSerializer, request.data)
        track = catalogue.track(str(mbid))
        records.set_extra(request.user, track, lyrics=body["text"])
        return Response(status=204)

    @extend_schema(request=None, responses={204: None})
    def delete(self, request, mbid):
        """Go back to the fetched ones."""
        records.set_extra(request.user, catalogue.track(str(mbid)), lyrics="")
        return Response(status=204)


class VideoView(MusicView):
    """The YouTube video the user links to a track."""

    @extend_schema(request=TrackVideoLinkSerializer, responses=TrackVideoSerializer)
    def put(self, request, mbid):
        """Link the video at this address."""
        body = _read(TrackVideoLinkSerializer, request.data)
        try:
            found = video.youtube_id(body["url"])
        except video.AddressError as error:
            return Response({"detail": str(error)}, status=400)
        records.set_extra(request.user, catalogue.track(str(mbid)), youtube_id=found)
        return Response({"video": found})

    @extend_schema(request=None, responses={204: None})
    def delete(self, request, mbid):
        """Take the video off the track."""
        records.set_extra(request.user, catalogue.track(str(mbid)), youtube_id="")
        return Response(status=204)


class ArtistView(MusicView):
    """An artist and their albums."""

    @extend_schema(responses=ArtistPageSerializer)
    def get(self, request, mbid):
        """Return the page of the artist."""
        page = pages.artist_page(request.user, catalogue.artist(str(mbid)))
        return Response(ArtistPageSerializer(page).data)


class UndoView(MusicView):
    """Take back a change."""

    @extend_schema(request=MusicUndoSerializer, responses={204: None})
    def post(self, request):
        """Reverse it, if nothing changed since."""
        body = _read(MusicUndoSerializer, request.data)
        records.undo(request.user, body["token"])
        return Response(status=204)


class ShownView(MusicView):
    """The switch that hides music."""

    @extend_schema(request=MusicShownSerializer, responses=MusicShownSerializer)
    def put(self, request):
        """Show or hide music."""
        body = _read(MusicShownSerializer, request.data)
        shelf.set_shown(request.user, wanted=body["shown"])
        return Response(body)


urlpatterns = [
    path("search/", SearchView.as_view(), name="shelfaware_api_music_search"),
    path("songs/", SongsView.as_view(), name="shelfaware_api_music_songs"),
    path(
        "albums/<uuid:mbid>/",
        AlbumView.as_view(),
        name="shelfaware_api_music_album",
    ),
    path(
        "albums/<uuid:mbid>/hearings/",
        HearingsView.as_view(),
        name="shelfaware_api_music_hearings",
    ),
    path(
        "hearings/<int:hearing_id>/",
        HearingView.as_view(),
        name="shelfaware_api_music_hearing",
    ),
    path(
        "tracks/<uuid:mbid>/",
        TrackView.as_view(),
        name="shelfaware_api_music_track",
    ),
    path(
        "tracks/<uuid:mbid>/lyrics/",
        LyricsView.as_view(),
        name="shelfaware_api_music_lyrics",
    ),
    path(
        "tracks/<uuid:mbid>/video/",
        VideoView.as_view(),
        name="shelfaware_api_music_video",
    ),
    path(
        "artists/<uuid:mbid>/",
        ArtistView.as_view(),
        name="shelfaware_api_music_artist",
    ),
    path("undo/", UndoView.as_view(), name="shelfaware_api_music_undo"),
    path("shown/", ShownView.as_view(), name="shelfaware_api_music_shown"),
]
