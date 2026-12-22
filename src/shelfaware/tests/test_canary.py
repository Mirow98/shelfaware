from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

from app.models import Item, MediaTypes, Movie, Sources, Status
from shelfaware.models import DiaryEntry


class CanaryTests(TestCase):
    """Prove that every extension point described in the docs works."""

    def setUp(self):
        self.user = get_user_model().objects.create_user(username="t", password="12345")
        self.client = Client()
        self.client.login(username="t", password="12345")
        self.item = Item.objects.create(
            media_id="1",
            source=Sources.TMDB.value,
            media_type=MediaTypes.MOVIE.value,
            title="Test Movie",
            image="http://example.com/image.jpg",
        )

    @patch("app.models.providers.services.get_media_metadata")
    def test_signal_reacts_to_yamtrack_model(self, mock_metadata):
        mock_metadata.return_value = {"max_progress": 1}
        Movie.objects.create(item=self.item, user=self.user, status=Status.COMPLETED.value)
        self.assertEqual(DiaryEntry.objects.filter(user=self.user).count(), 1)

    def test_signal_ignores_other_statuses(self):
        Movie.objects.create(item=self.item, user=self.user, status=Status.PLANNING.value)
        self.assertEqual(DiaryEntry.objects.count(), 0)

    def test_new_url_works_and_requires_login(self):
        response = self.client.get(reverse("shelfaware_ping"))
        self.assertEqual(response.json()["app"], "shelfaware")
        anonymous = Client().get(reverse("shelfaware_ping"))
        self.assertEqual(anonymous.status_code, 302)

    def test_url_shadowing_wraps_yamtrack_view(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["X-Shelfaware"], "home")

    def test_template_override_extends_original(self):
        response = self.client.get("/")
        self.assertContains(response, "shelfaware-canary")
        self.assertContains(response, "<html")  # original base.html still rendered
