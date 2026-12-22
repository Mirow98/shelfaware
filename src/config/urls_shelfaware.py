from django.urls import include, path

from .urls import urlpatterns as yamtrack_urlpatterns

urlpatterns = [
    path("", include("shelfaware.urls")),
    *yamtrack_urlpatterns,
]
