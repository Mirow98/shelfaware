from django.urls import path

from shelfaware.api import views

urlpatterns = [
    path("me/", views.MeView.as_view(), name="shelfaware_api_me"),
    path("library/", views.LibraryView.as_view(), name="shelfaware_api_library"),
    path("csrf/", views.CsrfView.as_view(), name="shelfaware_api_csrf"),
]
