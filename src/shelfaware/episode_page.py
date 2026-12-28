"""The page of one episode, and what the user says of it (spec 0030)."""

import re
from decimal import Decimal

import requests
from django.apps import apps
from django.db import transaction
from django.http import Http404
from django.utils import timezone
from simple_history.utils import bulk_update_with_history

from app.models import Episode, Item, MediaTypes, Season, Sources
from app.providers import services
from shelfaware import actions, anime_episodes, averages, details
from shelfaware.models import EpisodeNote

TV = MediaTypes.TV.value
ANIME = MediaTypes.ANIME.value
SOURCES = {TV: Sources.TMDB.value, ANIME: Sources.MAL.value}
SERIES = re.compile(r"s(\d{1,4})e(\d{1,5})")
NUMBER = re.compile(r"\d{1,5}")
SPECIAL = re.compile(r"especial-(\d{1,12})")
DOWN = (services.ProviderAPIError, requests.RequestException)
# A long anime goes by blocks of this many, as its list does.
BLOCK = 100


def code_of(media_type, season, number, special=None):
    """Return how an address names an episode."""
    if special is not None:
        return f"especial-{special}"
    return f"s{season}e{number}" if media_type == TV else str(number)


def parse(media_type, code):
    """Return the (season, number, special) an address names."""
    if media_type == TV and (found := SERIES.fullmatch(code)):
        return int(found[1]), int(found[2]), None
    if media_type == ANIME:
        if NUMBER.fullmatch(code):
            return None, int(code), None
        if found := SPECIAL.fullmatch(code):
            return None, None, int(found[1])
    msg = "episode not found"
    raise Http404(msg)


def _record(note):
    return {
        "score": float(note.score) if note and note.score is not None else None,
        "note": note.note if note else "",
        "favorite": bool(note and note.favorite),
    }


def _notes(user, media_type, media_id):
    """Return the notes of a title by (season, number, special)."""
    notes = EpisodeNote.objects.filter(
        user=user,
        item__source=SOURCES[media_type],
        item__media_type=media_type,
        item__media_id=media_id,
    )
    return {(one.season, one.number, one.special): one for one in notes}


def mark_rows(user, media_type, media_id, data, season=None):
    """Put the address, the score and the favourite on the rows of a list."""
    if media_type not in SOURCES:
        return
    notes = _notes(user, media_type, media_id)
    for row in [*data["episodes"], *data.get("specials", [])]:
        special = row.get("special")
        key = (
            (season, row["number"], None)
            if media_type == TV
            else (None, None if special else row["number"], special)
        )
        said = _record(notes.get(key))
        row["score"] = said["score"]
        row["favorite"] = said["favorite"]
        row["code"] = code_of(media_type, season, row["number"], special)


def _siblings(media_type, season, rows, notes):
    """Describe the episodes of a list, to be shown beside one of them."""
    found = []
    for row in rows:
        special = row.get("special")
        key = (
            (season, row["number"], None)
            if media_type == TV
            else (None, None if special else row["number"], special)
        )
        found.append(
            {
                "code": code_of(media_type, season, row["number"], special),
                "number": row["number"],
                "title": row["title"],
                "image": row["image"],
                "seen": row.get("seen", bool(row["viewings"])),
                "score": _record(notes.get(key))["score"],
            },
        )
    return found


def _library_item(user, media_type, media_id):
    """Return the item of a title in the user's library, or None."""
    model = apps.get_model("app", media_type)
    entry = (
        model.objects.filter(
            user=user,
            item__source=SOURCES[media_type],
            item__media_id=media_id,
        )
        .select_related("item")
        .first()
    )
    return entry.item if entry else None


def _stored_episode(user, media_id, season, number):
    """Stand for an episode of a series while TMDB does not answer."""
    viewings = Episode.objects.filter(
        related_season__user=user,
        item__source=SOURCES[TV],
        item__media_id=media_id,
        item__season_number=season,
        item__episode_number=number,
    ).order_by("-created_at", "-id")
    return {
        "number": number,
        "title": "",
        "overview": "",
        "air_date": None,
        "released": True,
        "can_mark": False,
        "runtime_minutes": None,
        "image": None,
        "viewings": [{"id": one.id, "end_date": one.end_date} for one in viewings],
    }


def _around(rows, number):
    """Return the numbers before and after one, in the list it is in."""
    numbers = [row["number"] for row in rows]
    at = numbers.index(number)
    return (
        numbers[at - 1] if at else None,
        numbers[at + 1] if at + 1 < len(numbers) else None,
    )


def _series(user, media_id, season, number):
    """Return (episode, previous, next, its season, failed) of an episode."""
    source = SOURCES[TV]
    try:
        listed = details.season(user, TV, source, media_id, season)["episodes"]
        seasons = sorted(details.season_numbers(source, media_id))
    except DOWN:
        return _stored_episode(user, media_id, season, number), None, None, [], True
    row = next((one for one in listed if one["number"] == number), None)
    if not row:
        msg = "episode not found"
        raise Http404(msg)
    before, after = _around(listed, number)
    before = before and code_of(TV, season, before)
    after = after and code_of(TV, season, after)

    def edge(other, at):
        """Return the first or the last episode of another season."""
        try:
            rows = details.season(user, TV, source, media_id, other)["episodes"]
        except (*DOWN, Http404):
            return None
        return code_of(TV, other, rows[at]["number"]) if rows else None

    # Specials stay among themselves.
    if season and not before and (lower := [n for n in seasons if 0 < n < season]):
        before = edge(lower[-1], -1)
    if season and not after and (higher := [n for n in seasons if n > season]):
        after = edge(higher[0], 0)
    return row, before, after, listed, False


def page(user, media_type, source, media_id, code, language):
    """Return one episode of a series or anime, with what the user says of it."""
    if SOURCES.get(media_type) != source:
        msg = "title not found"
        raise Http404(msg)
    details.check_identity(user, media_type, source, media_id)
    season, number, special = parse(media_type, code)
    item = _library_item(user, media_type, media_id)
    try:
        meta = services.get_media_metadata(media_type, media_id, source)
    except DOWN:
        stored = item or Item.objects.filter(
            media_id=media_id,
            source=source,
            media_type=media_type,
        ).first()
        meta = {"title": stored.title, "image": stored.image} if stored else {}
    source_url = None
    if media_type == TV:
        row, before, after, beside, failed = _series(user, media_id, season, number)
    else:
        data = anime_episodes.episodes(user, media_id, language)
        rows = data["specials" if special else "episodes"]
        key, wanted = ("special", special) if special else ("number", number)
        at = next((i for i, one in enumerate(rows) if one[key] == wanted), None)
        if at is None:
            msg = "episode not found"
            raise Http404(msg)
        row, failed, source_url = rows[at], data["failed"], data["source_url"]

        def near(step):
            to = at + step
            if not 0 <= to < len(rows):
                return None
            return code_of(ANIME, None, rows[to]["number"], rows[to]["special"])

        before, after = near(-1), near(1)
        first = at - at % BLOCK
        beside = rows[first : first + BLOCK]

    notes = _notes(user, media_type, media_id)
    note = notes.get((season, number, special))
    said = _record(note)
    row = {
        "special": None,
        "seen": bool(row["viewings"]),
        **row,
        "score": said["score"],
        "favorite": said["favorite"],
        "code": code,
    }
    return {
        "media_type": media_type,
        "source": source,
        "media_id": media_id,
        "title": meta.get("title") or "",
        "image": meta.get("image"),
        "season": season,
        "episode": row,
        "record": said if item else None,
        "can_record": bool(item and row["released"]),
        "siblings": _siblings(media_type, season, beside, notes),
        "previous": before,
        "next": after,
        "source_url": source_url,
        "failed": failed,
    }


@transaction.atomic
def save(user, media_type, source, media_id, code, changes, language):
    """Keep what the user says of an episode; only what is sent changes."""
    shown = page(user, media_type, source, media_id, code, language)
    if shown["record"] is None:
        msg = "title not found"
        raise Http404(msg)
    if not shown["can_record"]:
        reason = "not_released"
        raise actions.QuickActionError(reason)
    season, number, special = parse(media_type, code)
    episode = {
        "user": user,
        "item": _library_item(user, media_type, media_id),
        "season": season,
        "number": number,
        "special": special,
    }
    note = EpisodeNote.objects.filter(**episode).first() or EpisodeNote(**episode)
    for field, value in changes.items():
        setattr(note, field, value)
    note.changed_at = timezone.now()
    if note.score is None and not note.note and not note.favorite:
        if note.pk:
            note.delete()
        return _record(None)
    note.save()
    note.refresh_from_db()
    return _record(note)


def _season_entry(user, media_id, number):
    """Return the user's latest entry of a season of a series, or None."""
    return (
        Season.objects.filter(
            user=user,
            item__source=SOURCES[TV],
            item__media_id=media_id,
            item__season_number=number,
        )
        .select_related("item", "related_tv")
        .order_by("created_at", "id")
        .last()
    )


def season_record(user, media_id, number):
    """Return the score of a season: the one given, and its episodes' average."""
    entry = _season_entry(user, media_id, number)
    item = _library_item(user, TV, media_id)
    average = item and averages.episodes(user, TV, [item.id]).get((item.id, number))
    return {
        "score": float(entry.score) if entry and entry.score is not None else None,
        "average": average._asdict() | {"score": float(average.score)}
        if average
        else None,
        # Scoring a season never watched would take making up a status for it.
        "can_score": entry is not None,
    }


def save_season_score(user, media_id, number, score):
    """Give a season a score, or take it away; nothing else changes."""
    entry = _season_entry(user, media_id, number)
    if not entry:
        msg = "season not found"
        raise Http404(msg)
    entry.score = None if score is None else Decimal(str(score))
    # Writes the value as typed: no provider call, no status recomputed.
    bulk_update_with_history([entry], Season, ["score"], default_user=user)
    return season_record(user, media_id, number)
