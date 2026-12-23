import json

from django.contrib.auth import get_user_model
from django.test import Client, TestCase


# Outside runserver/manage.py test, Yamtrack trusts the X-Real-IP header set
# by the nginx in the image (settings.IS_PROD), and allauth's rate limit needs
# the client IP. Under pytest that rule applies too, so tests send the header.
NGINX = {"HTTP_X_REAL_IP": "127.0.0.1"}


class ApiTests(TestCase):
    """API and headless auth used by the new front."""

    def setUp(self):
        self.user = get_user_model().objects.create_user(username="ana", password="s3nha-forte-123")

    def test_me_requires_auth_and_does_not_redirect(self):
        response = Client().get("/api/shelfaware/v1/me/")
        self.assertIn(response.status_code, (401, 403))  # JSON error, not a 302 to the login page

    def test_me_returns_logged_user(self):
        client = Client()
        client.force_login(self.user)
        response = client.get("/api/shelfaware/v1/me/")
        data = response.json()
        self.assertEqual((data["id"], data["username"]), (self.user.id, "ana"))
        self.assertIn("movie", data["media_types"])
        self.assertNotIn("season", data["media_types"])

    def test_me_hides_disabled_media(self):
        self.user.game_enabled = False
        self.user.save()
        client = Client()
        client.force_login(self.user)
        self.assertNotIn("game", client.get("/api/shelfaware/v1/me/").json()["media_types"])

    def test_csrf_endpoint_sets_cookie(self):
        response = Client().get("/api/shelfaware/v1/csrf/")
        self.assertEqual(response.status_code, 204)
        self.assertIn("csrftoken", response.cookies)

    def test_headless_session_unauthenticated_is_json(self):
        response = Client().get("/_allauth/browser/v1/auth/session")
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response["Content-Type"], "application/json")

    def test_headless_login_flow_with_csrf(self):
        client = Client(enforce_csrf_checks=True)
        client.get("/api/shelfaware/v1/csrf/")
        token = client.cookies["csrftoken"].value
        response = client.post(
            "/_allauth/browser/v1/auth/login",
            data=json.dumps({"username": "ana", "password": "s3nha-forte-123"}),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=token,
            **NGINX,
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(client.get("/api/shelfaware/v1/me/").json()["username"], "ana")

    def test_headless_app_token_flow(self):
        """Desktop readiness: login without cookies, then call the API with the token."""
        client = Client()
        response = client.post(
            "/_allauth/app/v1/auth/login",
            data=json.dumps({"username": "ana", "password": "s3nha-forte-123"}),
            content_type="application/json",
            **NGINX,
        )
        self.assertEqual(response.status_code, 200, response.content)
        token = response.json()["meta"]["session_token"]
        me = Client().get("/api/shelfaware/v1/me/", HTTP_X_SESSION_TOKEN=token)
        self.assertEqual(me.json()["username"], "ana")

    def test_spa_route_is_public_and_catches_subpaths(self):
        for path in ("/app", "/app/", "/app/estatisticas"):
            response = Client().get(path)
            self.assertIn(response.status_code, (200, 503), path)  # 503 = front not built yet
            self.assertNotEqual(response.status_code, 302)
