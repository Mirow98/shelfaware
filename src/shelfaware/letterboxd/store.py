"""Keeping the films of an export as an import of spec 0005."""

from datetime import datetime
from datetime import time as clock

from django.db import transaction
from django.utils import timezone

from shelfaware.letterboxd import SERVICE, WANTED
from shelfaware.models import (
    LetterboxdFilm,
    StreamingTitle,
    StreamingViewing,
    SyncBatch,
)
from shelfaware.streaming import names

# Letterboxd names its films in English.
LANGUAGE = "en-US"


def _identity(film):
    """Tell two films of one name apart: Letterboxd gives no id of its films."""
    return f"{names.key(film.name)[:90]}|{film.year or ''}"


def _noon(day):
    return day and timezone.make_aware(datetime.combine(day, clock(12)))


def _wanted(film, identity, stored):
    """Return the (item, day) pairs of a film that were not received before."""
    if film.watchlist:
        return [] if (WANTED, None) in stored else [(WANTED, None)]
    if film.viewings:
        return [
            (identity, day)
            for day in sorted(film.viewings)
            if (identity, day) not in stored
        ]
    # Already here in some form: a viewing without a date adds nothing.
    if any(item == identity for item, _ in stored):
        return []
    return [(identity, None)]


@transaction.atomic
def receive(user, films):
    """Store what is new of an export and return the import."""
    batch = SyncBatch.objects.create(
        user=user,
        service=SERVICE,
        origin=SyncBatch.Origin.FILE,
        language=LANGUAGE,
    )
    titles = {
        row.external_id: row
        for row in StreamingTitle.objects.filter(user=user, service=SERVICE)
    }
    stored = {}
    for title_id, item, day in StreamingViewing.objects.filter(
        title__user=user,
        title__service=SERVICE,
    ).values_list("title_id", "item_key", "day"):
        stored.setdefault(title_id, set()).add((item, day))

    new = []
    for film in films:
        identity = _identity(film)
        title = titles.get(identity)
        if not title:
            title = titles[identity] = StreamingTitle.objects.create(
                user=user,
                service=SERVICE,
                external_id=identity,
                name=film.name,
                key=names.key(film.name)[:500],
                kind=StreamingTitle.Kind.UNKNOWN,
                year=film.year,
            )
        wanted = _wanted(film, identity, stored.get(title.pk, set()))
        batch.repeated += not wanted
        for item, day in wanted:
            new.append(
                StreamingViewing(
                    batch=batch,
                    title=title,
                    item_key=item,
                    external_id=identity,
                    watched_at=_noon(day),
                    day=day,
                ),
            )
        LetterboxdFilm.objects.update_or_create(
            title=title,
            defaults={
                "batch": batch,
                "marked": film.unconfirmed,
                "rating": film.rating,
                "liked": film.liked,
                "watchlist": film.watchlist,
                "note": film.note,
                "fix_date": False,
                "take_rating": False,
            },
        )
    StreamingViewing.objects.bulk_create(new, batch_size=500)
    batch.save(update_fields=["repeated"])
    return batch
