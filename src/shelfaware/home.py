"""The sections of Início and what each one holds."""

from app.models import Status
from shelfaware.library import library, types_with_titles

# Also what a user who never changed anything sees.
DEFAULT_SECTIONS = ("continue",)

SHELF_LIMIT = 40

CONTINUE_STATUSES = (Status.IN_PROGRESS.value, Status.PAUSED.value)


def layout(user):
    """Return the sections in their order, and the types their menus offer."""
    return {
        "sections": list(DEFAULT_SECTIONS),
        "media_types": types_with_titles(user),
    }


def continuing(user, media=None):
    """Return what is in progress and then what is paused, last touched first."""
    page = library(
        user,
        media=media,
        sort="continue",
        status=CONTINUE_STATUSES,
        limit=SHELF_LIMIT,
    )
    return {"results": page["results"], "total": page["total"]}
