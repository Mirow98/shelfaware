from django.urls import path

from shelfaware import views

urlpatterns = [
    path("", views.home, name="home"),  # shadows app.urls "home" (listed first)
    path("shelfaware/ping/", views.ping, name="shelfaware_ping"),
]
