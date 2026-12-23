"""Shared setup for the tests of the library and of what changes it."""

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.utils import timezone

from app.models import Item, MediaTypes, Sources, Status

LIBRARY_URL = "/api/shelfaware/v1/library/"
IMAGE = "https://image.tmdb.org/t/p/w500/a.jpg"


class LibraryTestCase(TestCase):
    """Two users and a way to fill their libraries."""

    def setUp(self):
        """Log one of them in."""
        self.user = get_user_model().objects.create_user(
            username="ana",
            password="x-1234567",
        )
        self.other = get_user_model().objects.create_user(
            username="bia",
            password="x-1234567",
        )
        self.client = Client()
        self.client.force_login(self.user)
        self.count = 0

    def add(
        self,
        model,
        media_type,
        title,
        *,
        user=None,
        status=Status.COMPLETED,
        days=None,
        image=IMAGE,
        **fields,
    ):
        """Put a title in a library, finished `days` ago when given."""
        self.count += 1
        item = Item.objects.create(
            media_id=str(self.count),
            source=Sources.TMDB.value
            if media_type == MediaTypes.MOVIE.value
            else Sources.MANUAL.value,
            media_type=media_type,
            title=title,
            image=image,
        )
        if days is not None:
            fields["end_date"] = timezone.now() - timedelta(days=days)
        return model.objects.create(
            item=item,
            user=user or self.user,
            status=status.value,
            **fields,
        )
