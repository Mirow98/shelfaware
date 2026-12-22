from django.urls import include, path, re_path

from shelfaware import spa, views

urlpatterns = [
    path("", views.home, name="home"),  # canary: shadows app.urls "home" (listed first)
    path("shelfaware/ping/", views.ping, name="shelfaware_ping"),
    # Front novo e sua API
    path("api/shelfaware/v1/", include("shelfaware.api.urls")),
    path("_allauth/", include("allauth.headless.urls")),
    re_path(r"^app(?:/.*)?$", spa.spa, name="shelfaware_app"),
]
