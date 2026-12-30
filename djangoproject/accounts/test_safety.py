"""Suspension, blocking, reporting, content filtering, and signup checks."""

from datetime import timedelta

from django.core import mail
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Account
from .test_main import create_user_with_person


class SuspensionTests(APITestCase):
    def setUp(self):
        self.user, self.person = create_user_with_person("sam@example.com", password="Passw0rd!")
        self.account = self.user.account

    def signin(self):
        return self.client.post(
            reverse("signin"), {"email": "sam@example.com", "password": "Passw0rd!"}, format="json"
        )

    def set_suspended(self, value):
        self.account.suspended = value
        self.account.save()

    def test_suspension_signs_out_and_cannot_be_undone_by_verification(self):
        refresh = self.signin().data["tokens"]["refresh"]
        Account.objects.filter(pk=self.account.pk).update(
            verification_code="123456",
            verification_code_expires_at=timezone.now() + timedelta(minutes=5),
        )
        self.account.refresh_from_db()
        self.set_suspended(True)

        resp = self.signin()
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotIn("requires_verification", resp.data)

        self.client.post(reverse("resend_verification_email"), {"email": "sam@example.com"}, format="json")
        self.assertEqual(len(mail.outbox), 0)
        resp = self.client.post(
            reverse("verify_email"), {"email": "sam@example.com", "code": "123456"}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_active)

        self.set_suspended(False)
        resp = self.client.post(reverse("token_refresh"), {"refresh": refresh}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.signin().status_code, status.HTTP_200_OK)
