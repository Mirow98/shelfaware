from django.urls import include, path, re_path

from shelfaware import logins, spa, views

urlpatterns = [
    path("", views.home, name="home"),  # canary: shadows app.urls "home" (listed first)
    path("shelfaware/ping/", views.ping, name="shelfaware_ping"),
    # Os três retornos de login do Yamtrack: quem começou no app volta para ele.
    path("import/trakt/private", logins.finish("trakt")),
    path("import/simkl_private", logins.finish("simkl")),
    path("import/anilist/private", logins.finish("anilist")),
    # Front novo e sua API
    path("api/shelfaware/v1/", include("shelfaware.api.urls")),
    path("_allauth/", include("allauth.headless.urls")),
    re_path(r"^app(?:/.*)?$", spa.spa, name="shelfaware_app"),
]
