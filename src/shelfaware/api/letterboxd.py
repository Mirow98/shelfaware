"""Letterboxd in "Sincronização": the zip sent, the choices and the CSV back."""

from django.contrib.auth.decorators import login_not_required
from django.db import transaction
from django.http import Http404, HttpResponse
from django.shortcuts import get_object_or_404
from django.urls import path
from django.utils.decorators import method_decorator
from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework import serializers
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from shelfaware.letterboxd import WANTED, extras, reading, store, writing
from shelfaware.models import StreamingViewing, SyncBatch
from shelfaware.streaming import decisions, processing, summary

from .sync import BatchSerializer


class LetterboxdUploadSerializer(serializers.Serializer):
    """The zip Letterboxd exports."""

    file = serializers.FileField()


class LetterboxdUploadedSerializer(serializers.Serializer):
    """The import started."""

    batch = BatchSerializer()


class RatingSerializer(serializers.Serializer):
    """A film with one score here and another there, from 1 to 10."""

    title = serializers.IntegerField()
    name = serializers.CharField()
    here = serializers.FloatField()
    there = serializers.FloatField()
    take = serializers.BooleanField()


class LetterboxdChoicesSerializer(serializers.Serializer):
    """What the preview of an import asks."""

    marked = serializers.IntegerField(
        help_text="Films dated by the day they were marked.",
    )
    fix_dates = serializers.BooleanField()
    ratings = RatingSerializer(many=True)


class LetterboxdAnswerSerializer(serializers.Serializer):
    """One choice of the preview."""

    fix_dates = serializers.BooleanField(required=False)
    title = serializers.IntegerField(required=False)
    take_rating = serializers.BooleanField(required=False)


class CrowdedDaySerializer(serializers.Serializer):
    """A day with many films."""

    day = serializers.DateField()
    count = serializers.IntegerField()


class ExportQuerySerializer(serializers.Serializer):
    """What goes in the files."""

    dates = serializers.BooleanField(default=False)
    tags = serializers.BooleanField(default=False)
    notes = serializers.BooleanField(default=False)


class ExportFileQuerySerializer(ExportQuerySerializer):
    """Which file, and which part of it."""

    content = serializers.ChoiceField(choices=["films", "watchlist"])
    part = serializers.IntegerField(min_value=1, default=1)


class ExportSerializer(serializers.Serializer):
    """What would be downloaded."""

    films = serializers.IntegerField()
    diary = serializers.IntegerField(help_text="Entries the dates would create.")
    watchlist = serializers.IntegerField()
    left_anime = serializers.IntegerField()
    left_manual = serializers.IntegerField()
    crowded = CrowdedDaySerializer(many=True)
    parts = serializers.IntegerField()
    watchlist_parts = serializers.IntegerField()


def _preview_batch(user, batch_id):
    return get_object_or_404(SyncBatch, pk=batch_id, user=user, service="letterboxd")


def _choices(batch):
    """Return what the user may choose before an import is recorded."""
    marked, ratings, fix = 0, [], False
    shelf = extras.Films(batch.user)
    for film in extras.films_of(batch):
        found = shelf.of(film.title)
        if not found or film.watchlist:
            continue
        if any(extras.of_marking(one.end_date, film.marked) for one in found):
            marked += 1
        fix = fix or film.fix_date
        here, there = found[0].score, extras.score_of(film)
        if here is not None and there is not None and here != there:
            ratings.append(
                {
                    "title": film.title_id,
                    "name": film.title.name,
                    "here": here,
                    "there": there,
                    "take": film.take_rating,
                },
            )
    ratings.sort(key=lambda one: one["name"].casefold())
    return {"marked": marked, "fix_dates": fix, "ratings": ratings}


def _fix_dates(batch, *, fix):
    """Choose it for every film, and compare their viewings again."""
    batch.letterboxd_films.filter(marked__isnull=False).update(fix_date=fix)
    films = batch.letterboxd_films.filter(marked__isnull=False).select_related("title")
    states = (StreamingViewing.State.PRESENT, *processing.TO_RECORD)
    for film in films:
        mine = batch.viewings.filter(title=film.title, state__in=states)
        waiting = list(mine.exclude(item_key=WANTED).filter(day__isnull=False))
        if not waiting:
            continue
        processing.classify(batch.user, waiting, film)
        processing.save_viewings(waiting)


@method_decorator(login_not_required, name="dispatch")
class LetterboxdFileView(APIView):
    """The export of Letterboxd."""

    parser_classes = (MultiPartParser,)

    @extend_schema(
        request={"multipart/form-data": LetterboxdUploadSerializer},
        responses={201: LetterboxdUploadedSerializer},
    )
    def post(self, request):
        """Read the zip and start its import; the zip itself is not kept."""
        body = LetterboxdUploadSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        sent = body.validated_data["file"]
        if sent.size > reading.MAX_BYTES:
            return Response({"detail": "too_large"}, status=400)
        try:
            films = reading.read(sent.read())
        except reading.BadFileError as error:
            return Response({"detail": error.reason}, status=400)
        with transaction.atomic():
            batch = store.receive(request.user, films)
            decisions.process(batch)
        batch.refresh_from_db()
        answer = {"batch": summary.batch_summary(batch)}
        return Response(LetterboxdUploadedSerializer(answer).data, status=201)


@method_decorator(login_not_required, name="dispatch")
class LetterboxdChoicesView(APIView):
    """What the preview of an import asks."""

    @extend_schema(responses=LetterboxdChoicesSerializer)
    def get(self, request, batch_id):
        """Return the dates that can be corrected and the scores that differ."""
        batch = _preview_batch(request.user, batch_id)
        return Response(LetterboxdChoicesSerializer(_choices(batch)).data)

    @extend_schema(request=LetterboxdAnswerSerializer, responses={204: None})
    @transaction.atomic
    def post(self, request, batch_id):
        """Choose before recording."""
        batch = _preview_batch(request.user, batch_id)
        body = LetterboxdAnswerSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        asked = body.validated_data
        processing.lock(batch)
        if batch.state != SyncBatch.State.PREVIEW:
            return Response({"detail": "not_available"}, status=409)
        if "fix_dates" in asked:
            _fix_dates(batch, fix=asked["fix_dates"])
        if "title" in asked and "take_rating" in asked:
            batch.letterboxd_films.filter(title_id=asked["title"]).update(
                take_rating=asked["take_rating"],
            )
        return Response(status=204)


@method_decorator(login_not_required, name="dispatch")
class LetterboxdExportView(APIView):
    """What an export to Letterboxd would hold."""

    @extend_schema(parameters=[ExportQuerySerializer], responses=ExportSerializer)
    def get(self, request):
        """Count what goes, what stays and in how many files."""
        query = ExportQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        asked = query.validated_data
        found = writing.library(request.user)
        dated = asked["dates"]
        data = {
            "films": len(found.watched),
            "diary": sum(len(film.days) for film in found.watched) if dated else 0,
            "watchlist": len(found.watchlist),
            "left_anime": found.left_anime,
            "left_manual": found.left_manual,
            "crowded": [
                {"day": day, "count": count}
                for day, count in (writing.crowded(found.watched) if dated else [])
            ],
            "parts": len(writing.watched_files(found.watched, **asked)),
            "watchlist_parts": len(writing.watchlist_files(found.watchlist)),
        }
        return Response(ExportSerializer(data).data)


@method_decorator(login_not_required, name="dispatch")
class LetterboxdDownloadView(APIView):
    """One CSV for Letterboxd."""

    @extend_schema(
        parameters=[ExportFileQuerySerializer],
        responses={(200, "text/csv"): OpenApiTypes.STR},
    )
    def get(self, request):
        """Download the watched films or the watchlist."""
        query = ExportFileQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        asked = dict(query.validated_data)
        content, part = asked.pop("content"), asked.pop("part")
        found = writing.library(request.user)
        parts = (
            writing.watched_files(found.watched, **asked)
            if content == "films"
            else writing.watchlist_files(found.watchlist)
        )
        if part > len(parts):
            raise Http404
        number = f"-{part}" if len(parts) > 1 else ""
        response = HttpResponse(parts[part - 1], content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = (
            f'attachment; filename="letterboxd-{content}{number}.csv"'
        )
        return response


urlpatterns = [
    path(
        "sync/files/letterboxd/",
        LetterboxdFileView.as_view(),
        name="shelfaware_api_letterboxd_file",
    ),
    path(
        "sync/batches/<int:batch_id>/letterboxd/",
        LetterboxdChoicesView.as_view(),
        name="shelfaware_api_letterboxd_choices",
    ),
    path(
        "export/letterboxd/",
        LetterboxdExportView.as_view(),
        name="shelfaware_api_letterboxd_export",
    ),
    path(
        "export/letterboxd/file/",
        LetterboxdDownloadView.as_view(),
        name="shelfaware_api_letterboxd_download",
    ),
]
