"""Security tests: throttling, token revocation, code lockout, public endpoints."""

from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.test import SimpleTestCase, override_settings
from django.urls import clear_url_caches, resolve, reverse
from django.utils import timezone
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from djangoproject.settings import normalize_admin_path

from .models import Account, Person
from .throttles import get_client_ip

User = get_user_model()

GARBAGE_BEARER = "Bearer not-a-real.jwt.token"


def create_user(email, password="Passw0rd!x", is_active=True):
    user = User.objects.create_user(username=email, email=email, password=password, is_active=is_active)
    person = Person.objects.create(first_name="Test", last_name="User", email=email)
    Account.objects.create(user=user, person=person)
    return user


def signin(client, email, password, ip="10.0.0.1"):
    return client.post(
        reverse("signin"), {"email": email, "password": password}, format="json", REMOTE_ADDR=ip
    )


class SigninThrottleTests(APITestCase):
    def setUp(self):
        self.user = create_user("victim@example.com")

    def test_signin_throttled_per_ip_with_message(self):
        for _ in range(10):
            resp = signin(self.client, "victim@example.com", "wrong")
            self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)
        resp = signin(self.client, "victim@example.com", "wrong")
        self.assertEqual(resp.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertIn("message", resp.json())
        self.assertTrue(resp.json()["message"])
        self.assertIn("Retry-After", resp.headers)

        # A different client IP has its own budget (for a different account).
        create_user("other@example.com")
        resp = signin(self.client, "other@example.com", "wrong", ip="10.0.0.2")
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_signin_throttled_per_target_email_across_ips(self):
        for i in range(20):
            resp = signin(self.client, "victim@example.com", "wrong", ip=f"10.1.0.{i}")
            self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)
        # Fresh IP, same target (case/whitespace-insensitive): blocked.
        resp = signin(self.client, "  Victim@Example.com ", "wrong", ip="10.2.0.1")
        self.assertEqual(resp.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertIn("message", resp.json())
        # Other accounts from that IP are unaffected.
        create_user("other@example.com")
        resp = signin(self.client, "other@example.com", "Passw0rd!x", ip="10.2.0.1")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

    def test_password_reset_email_throttled_per_target(self):
        url = reverse("password_reset")
        for i in range(6):
            resp = self.client.post(url, {"email": "victim@example.com"}, format="json", REMOTE_ADDR=f"10.3.0.{i}")
            self.assertEqual(resp.status_code, status.HTTP_200_OK)
        resp = self.client.post(url, {"email": "victim@example.com"}, format="json", REMOTE_ADDR="10.4.0.1")
        self.assertEqual(resp.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertIn("message", resp.json())


class ClientIPTests(SimpleTestCase):
    def _request(self, **meta):
        request = mock.Mock()
        request.META = {"REMOTE_ADDR": "10.9.9.9", **meta}
        return request

    def test_default_uses_last_forwarded_hop_not_spoofable_prefix(self):
        req = self._request(HTTP_X_FORWARDED_FOR="1.2.3.4, 203.0.113.7", HTTP_CF_CONNECTING_IP="8.8.8.8")
        self.assertEqual(get_client_ip(req), "203.0.113.7")

    @override_settings(TRUST_CF_CONNECTING_IP=True)
    def test_cf_connecting_ip_when_trusted(self):
        req = self._request(HTTP_X_FORWARDED_FOR="203.0.113.7", HTTP_CF_CONNECTING_IP="8.8.8.8")
        self.assertEqual(get_client_ip(req), "8.8.8.8")

    @override_settings(TRUST_CF_CONNECTING_IP=True)
    def test_invalid_cf_connecting_ip_falls_back(self):
        req = self._request(HTTP_X_FORWARDED_FOR="203.0.113.7", HTTP_CF_CONNECTING_IP="garbage")
        self.assertEqual(get_client_ip(req), "203.0.113.7")


class PublicEndpointRobustnessTests(APITestCase):
    def setUp(self):
        self.user = create_user("robust@example.com")

    def test_garbage_bearer_does_not_break_signin_or_signup(self):
        self.client.credentials(HTTP_AUTHORIZATION=GARBAGE_BEARER)
        resp = signin(self.client, "robust@example.com", "Passw0rd!x")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIn("tokens", resp.json())

        resp = self.client.post(
            reverse("signup"),
            {
                "email": "newbie@example.com",
                "first_name": "New",
                "last_name": "Bie",
                "birth_date": "1990-01-01", "password1": "Sup3r-Secret-99",
                "password2": "Sup3r-Secret-99",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        body = resp.json()
        self.assertTrue(body["success"])
        self.assertTrue(body["requires_verification"])
        self.assertFalse(User.objects.get(email="newbie@example.com").is_active)

        resp = self.client.post(reverse("signout"), {}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

    def test_malformed_json_is_400(self):
        reset_confirm = reverse("password_reset_confirm", args=["abc", "def"])
        for url in (reverse("signup"), reverse("signin"), reverse("password_reset"), reset_confirm):
            resp = self.client.post(url, data="{not json", content_type="application/json")
            self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST, url)
            self.assertIn("message", resp.json())

    def test_non_object_json_is_400(self):
        resp = self.client.post(reverse("signin"), data="[1, 2]", content_type="application/json")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_get_on_signin_is_405(self):
        self.assertEqual(self.client.get(reverse("signin")).status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_healthz(self):
        self.client.credentials(HTTP_AUTHORIZATION=GARBAGE_BEARER)
        for _ in range(100):
            resp = self.client.get("/api/healthz/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.json(), {"status": "ok"})

    def test_authenticated_endpoints_still_require_auth(self):
        self.assertEqual(self.client.get(reverse("get_user")).status_code, status.HTTP_401_UNAUTHORIZED)


class VerificationCodeLockoutTests(APITestCase):
    def setUp(self):
        self.user = create_user("pending@example.com", is_active=False)
        self.account = self.user.account
        self.account.verification_code = "123456"
        self.account.verification_code_expires_at = timezone.now() + timedelta(minutes=15)
        self.account.save()
        self.url = reverse("verify_email")

    def _verify(self, code):
        return self.client.post(self.url, {"email": "pending@example.com", "code": code}, format="json")

    def test_lockout_after_five_wrong_codes(self):
        for _ in range(4):
            resp = self._verify("000000")
            self.assertEqual(resp.json()["message"], "Invalid verification code.")
        resp = self._verify("000000")
        self.assertIn("Too many incorrect attempts", resp.json()["message"])

        # Even the right code is now rejected until a new one is requested.
        resp = self._verify("123456")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("Too many incorrect attempts", resp.json()["message"])
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_active)

        resend = self.client.post(
            reverse("resend_verification_email"), {"email": "pending@example.com"}, format="json"
        )
        self.assertEqual(resend.status_code, status.HTTP_200_OK)
        self.account.refresh_from_db()
        self.assertEqual(self.account.verification_code_attempts, 0)

        resp = self._verify(self.account.verification_code)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIn("tokens", resp.json())

    def test_success_resets_counter(self):
        self._verify("000000")
        resp = self._verify("123456")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.account.refresh_from_db()
        self.assertEqual(self.account.verification_code_attempts, 0)

    def test_login_email_change_lockout(self):
        user = create_user("mover@example.com")
        self.client.force_authenticate(user)
        resp = self.client.post(
            reverse("request_login_email_change"),
            {"current_password": "Passw0rd!x", "new_email": "moved@example.com"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        verify_url = reverse("verify_login_email_change")
        real_code = Account.objects.get(user=user).login_email_change_code
        wrong = "111111" if real_code != "111111" else "222222"
        for _ in range(5):
            resp = self.client.post(verify_url, {"code": wrong}, format="json")
            self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("Too many incorrect attempts", resp.json()["message"])
        resp = self.client.post(verify_url, {"code": real_code}, format="json")
        self.assertIn("Too many incorrect attempts", resp.json()["message"])
        user.refresh_from_db()
        self.assertEqual(user.email, "mover@example.com")


class TokenRevocationTests(APITestCase):
    def setUp(self):
        self.user = create_user("tokens@example.com", password="OldPass123!x")

    def _tokens(self, password="OldPass123!x"):
        resp = signin(self.client, "tokens@example.com", password)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        return resp.json()["tokens"]

    def _refresh(self, refresh):
        return self.client.post(reverse("token_refresh"), {"refresh": refresh}, format="json")

    def test_refresh_token_lasts_90_days_from_each_renewal(self):
        renewed = self._refresh(self._tokens()["refresh"]).json()["refresh"]
        token = RefreshToken(renewed)
        self.assertEqual(token["exp"] - token["iat"], timedelta(days=90).total_seconds())

    def test_signout_blacklists_refresh_token(self):
        tokens = self._tokens()
        self.client.credentials(HTTP_AUTHORIZATION=GARBAGE_BEARER)
        resp = self.client.post(reverse("signout"), {"refresh": tokens["refresh"]}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.client.credentials()
        self.assertEqual(self._refresh(tokens["refresh"]).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_signout_ignores_invalid_token(self):
        resp = self.client.post(reverse("signout"), {"refresh": "garbage"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

    def test_refresh_rotation_blacklists_old_token(self):
        tokens = self._tokens()
        resp = self._refresh(tokens["refresh"])
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIn("refresh", resp.json())
        self.assertEqual(self._refresh(tokens["refresh"]).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self._refresh(resp.json()["refresh"]).status_code, status.HTTP_200_OK)

    def test_change_password_returns_new_tokens_and_revokes_old(self):
        old = self._tokens()
        other_device = self._tokens()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {old['access']}")
        resp = self.client.post(
            reverse("change_password"),
            {"current_password": "OldPass123!x", "new_password": "NewPass456!x"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        body = resp.json()
        self.assertTrue(body["success"])
        new_tokens = body["tokens"]
        self.client.credentials()

        self.assertEqual(self._refresh(old["refresh"]).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self._refresh(other_device["refresh"]).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self._refresh(new_tokens["refresh"]).status_code, status.HTTP_200_OK)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {new_tokens['access']}")
        self.assertEqual(self.client.get(reverse("get_user")).status_code, status.HTTP_200_OK)

    def test_password_reset_confirm_revokes_refresh_tokens(self):
        old = self._tokens()
        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        token = default_token_generator.make_token(self.user)
        self.client.credentials(HTTP_AUTHORIZATION=GARBAGE_BEARER)
        resp = self.client.post(
            reverse("password_reset_confirm", args=[uid, token]),
            {"password": "BrandNew789!x"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.json(), {"message": "Password reset successful"})
        self.client.credentials()
        self.assertEqual(self._refresh(old["refresh"]).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_delete_account_revokes_refresh_tokens(self):
        old = self._tokens()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {old['access']}")
        resp = self.client.delete(reverse("delete_account"), {"password": "OldPass123!x"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_204_NO_CONTENT)
        self.client.credentials()
        self.assertEqual(self._refresh(old["refresh"]).status_code, status.HTTP_401_UNAUTHORIZED)


class AdminPathTests(APITestCase):
    def test_normalize_admin_path(self):
        self.assertEqual(normalize_admin_path("manage-7f3k2/"), "manage-7f3k2/")
        self.assertEqual(normalize_admin_path("/manage-7f3k2"), "manage-7f3k2/")
        self.assertEqual(normalize_admin_path("  //secret//  "), "secret/")
        self.assertEqual(normalize_admin_path(""), "admin/")
        self.assertEqual(normalize_admin_path(None), "admin/")
        self.assertEqual(normalize_admin_path("/"), "admin/")

    def test_admin_mounted_at_configured_path(self):
        import importlib

        import djangoproject.urls as root_urls

        try:
            with override_settings(DJANGO_ADMIN_PATH="manage-7f3k2/"):
                importlib.reload(root_urls)
                clear_url_caches()
                self.assertEqual(resolve("/manage-7f3k2/").app_name, "admin")
                resp = self.client.get("/admin/")
                self.assertEqual(resp.status_code, status.HTTP_404_NOT_FOUND)
                resp = self.client.get("/manage-7f3k2/")
                self.assertEqual(resp.status_code, status.HTTP_302_FOUND)
                self.assertIn("/manage-7f3k2/login/", resp["Location"])
        finally:
            importlib.reload(root_urls)
            clear_url_caches()
        self.assertEqual(resolve("/admin/").app_name, "admin")
