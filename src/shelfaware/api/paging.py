"""How much of a list is asked for: the screen grows it page by page."""

PAGE = 20
MOST = 2000


def limit_of(request):
    """Return the `limit` of a request, within what is served."""
    try:
        limit = int(request.query_params.get("limit", PAGE))
    except ValueError:
        return PAGE
    return min(max(limit, 1), MOST)
