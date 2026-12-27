"""What an import of Letterboxd does besides recording viewings.

Ratings, likes, reviews and the correction of dates that are only the day of
marking. Applied when the import is recorded, and safe to apply again.
"""

from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from simple_history.utils import bulk_update_with_history

from app.models import Anime, MediaTypes, Movie, Sources
from integrations.webhooks import anime_mappings
from shelfaware import actions, anime_marks
from shelfaware.letterboxd import SERVICE, WANTED
from shelfaware.models import Favorite, LetterboxdFilm, StreamingTitle

# Changes of our own in the log of an import, beside those of the entries.
FAVORITE = "favorite:"


def film_of(title):
    """Return what Letterboxd says of a title, None for another service."""
    if title.service != SERVICE:
        return None
    return LetterboxdFilm.objects.filter(title=title).first()


def of_marking(when, marked):
    """Tell whether a date of the library is only the day of marking."""
    return bool(when and marked) and abs((timezone.localdate(when) - marked).days) <= 1


class Films:
    """The records of films of a user, read once for a whole import.

    A film the library keeps as anime is looked for there too.
    """

    def __init__(self, user):
        """Read the movies and, when there are any, the anime."""
        self.movies = _by_id(Movie, user, Sources.TMDB)
        self.anime = _by_id(Anime, user, Sources.MAL) if user.anime_enabled else {}
        # Large, so read once and only when it can matter.
        self.mapping = anime_mappings.fetch_mapping_data() if self.anime else {}

    def of(self, title):
        """Return the records of a title, the latest first."""
        found = self.movies.get(title.media_id)
        if found or not self.anime:
            return found or []
        mal_id = anime_mappings.get_mal_id_from_tmdb_movie(
            self.mapping,
            title.media_id,
        )
        return self.anime.get(str(mal_id), [])


def _by_id(model, user, source):
    found = {}
    for entry in (
        model.objects.filter(user=user, item__source=source.value)
        .select_related("item", "user")
        .order_by("-created_at", "-id")
    ):
        found.setdefault(entry.item.media_id, []).append(entry)
    return found


def films_of(batch):
    """Return the films of an import that are a title of the catalogue."""
    return batch.letterboxd_films.filter(
        title__state=StreamingTitle.State.MATCHED,
        title__media_type=MediaTypes.MOVIE.value,
    ).select_related("title")


def score_of(film):
    """Return the rating on the scale of the library, from 1 to 10."""
    return None if film.rating is None else film.rating * 2


def _rate(film, entry, changes):
    wanted = {}
    score = score_of(film)
    takes = entry.score is None or film.take_rating
    if score is not None and takes and entry.score != score:
        wanted["score"] = Decimal(score)
    if film.note and not entry.notes:
        wanted["notes"] = film.note
    if not wanted:
        return
    changes.before(entry)
    for name, value in wanted.items():
        setattr(entry, name, value)
    bulk_update_with_history(
        [entry],
        type(entry),
        list(wanted),
        default_user=entry.user,
    )


def _forget_date(film, entry, changes):
    """Leave without a date what only has the day of marking."""
    if not of_marking(entry.end_date, film.marked):
        return
    changes.before(entry)
    if isinstance(entry, Anime):
        anime_marks.settle(entry)
        entry.shelfaware_viewings.filter(watched_at__isnull=False).update(
            watched_at=None
        )
    entry.end_date = None
    bulk_update_with_history(
        [entry],
        type(entry),
        ["end_date"],
        default_user=entry.user,
    )


@transaction.atomic
def apply(batch):
    """Give the library what the films of an import say besides viewings."""
    user = batch.user
    changes = actions.Changes(batch.changes)
    shelf = Films(user)
    for film in films_of(batch):
        found = shelf.of(film.title)
        # What is only on the watchlist was not watched: nothing to say of it.
        if not found or film.watchlist:
            continue
        item = found[0].item
        if film.liked and not Favorite.objects.filter(user=user, item=item).exists():
            actions.set_favorite(user, item, favorite=True)
            changes.log[f"{FAVORITE}{item.pk}"] = {"added": True}
        _rate(film, found[0], changes)
        # With a date in the diary, that one took its place already.
        dated = (
            film.title.viewings.exclude(item_key=WANTED)
            .filter(day__isnull=False)
            .exists()
        )
        if film.fix_date and film.marked and not dated:
            for entry in found:
                # The rating may have changed the row since it was read.
                entry.refresh_from_db()
                _forget_date(film, entry, changes)
    batch.changes = changes.settle()


def drop_favorites(user, changes, items=None):
    """Unmark what an import marked; return the log without those marks.

    With `items`, only theirs. Before the entries are taken back: a title with a
    mark of the user is kept.
    """
    kept = dict(changes)
    for key in changes:
        if not key.startswith(FAVORITE):
            continue
        item_id = int(key.removeprefix(FAVORITE))
        if items is None or item_id in items:
            Favorite.objects.filter(user=user, item_id=item_id).delete()
            del kept[key]
    return kept
