from pathlib import Path

from django.conf import settings
from django.contrib.auth.decorators import login_not_required
from django.http import HttpResponse
from django.views.decorators.csrf import ensure_csrf_cookie

INDEX = Path(__file__).parent / "static" / "shelfaware" / "app" / "index.html"
# The only thing the front frames is YouTube's player without cookies (spec 0016).
FRAMES = "frame-src https://www.youtube-nocookie.com"


@login_not_required  # the front shows its own login screen
@ensure_csrf_cookie
def spa(request):  # noqa: ARG001
    """Serve the built front (frontend/) for every route under /app/."""
    if not INDEX.exists():
        hint = (
            "Front not built. In development use the Vite server "
            "(./scripts/dev.sh, http://127.0.0.1:5173/app/); "
            "for a build run: cd frontend && npm run build"
        )
        return HttpResponse(hint if settings.DEBUG else "Not available", status=503)
    response = HttpResponse(INDEX.read_text(encoding="utf-8"))
    response["Content-Security-Policy"] = FRAMES
    return response
