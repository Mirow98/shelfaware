from django.http import JsonResponse

from app import views as app_views
from shelfaware.models import DiaryEntry


def ping(request):
    """Canary: a new page, protected by Yamtrack's login middleware."""
    return JsonResponse(
        {"app": "shelfaware", "entries": DiaryEntry.objects.filter(user=request.user).count()},
    )


def home(request):
    """Canary: wrap a Yamtrack view instead of editing it."""
    response = app_views.home(request)
    response["X-Shelfaware"] = "home"
    return response
