"""Suspension, blocking, reporting, content filtering, and signup checks."""

from datetime import timedelta

import tempfile

from django.conf import settings
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Account, Block, Connection, Interaction, Report
from .test_main import create_user_with_person
from .test_privacy import make_png_bytes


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

    def test_deactivating_a_user_suspends_and_reactivating_lifts_it(self):
        refresh = self.signin().data["tokens"]["refresh"]
        self.user.is_active = False
        self.user.save()
        self.account.save()  # A stale cached copy must not undo it.
        self.account.refresh_from_db()
        self.assertTrue(self.account.suspended)
        self.client.post(reverse("resend_verification_email"), {"email": "sam@example.com"}, format="json")
        self.assertEqual(len(mail.outbox), 0)

        self.user.is_active = True
        self.user.save()
        self.account.refresh_from_db()
        self.assertFalse(self.account.suspended)
        resp = self.client.post(reverse("token_refresh"), {"refresh": refresh}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.signin().status_code, status.HTTP_200_OK)


class PairTestCase(APITestCase):
    def setUp(self):
        self.alice_user, self.alice = create_user_with_person("alice@example.com")
        self.bob_user, self.bob = create_user_with_person("bob@example.com")
        self.client.force_authenticate(self.alice_user)

    def connect(self):
        Connection.objects.create(owner=self.alice, target=self.bob, status=Connection.ACCEPTED)
        Connection.objects.create(owner=self.bob, target=self.alice, status=Connection.ACCEPTED)

    def log(self, actor, target, **kwargs):
        return Interaction.objects.create(
            actor=actor, target=target, date=timezone.localdate(), type=Interaction.CALL, **kwargs
        )

    def block(self, person):
        return self.client.post(reverse("block-list"), {"person_id": person.id}, format="json")


class BlockTests(PairTestCase):
    def test_block_disconnects_and_unblock_removes_it(self):
        self.connect()
        interaction = self.log(self.bob, self.alice, shared=True)
        resp = self.block(self.bob)
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)
        self.assertEqual(self.block(self.bob).data["id"], resp.data["id"])
        self.assertFalse(Connection.objects.exists())
        interaction.refresh_from_db()
        self.assertFalse(interaction.shared)

        listed = self.client.get(reverse("block-list")).data
        self.assertEqual([row["person"]["first_name"] for row in listed], ["Bob"])

        url = reverse("block-detail", args=[resp.data["id"]])
        self.client.force_authenticate(self.bob_user)
        self.assertEqual(self.client.get(reverse("block-list")).data, [])
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_404_NOT_FOUND)

        self.client.force_authenticate(self.alice_user)
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Block.objects.exists())

    def test_cannot_block_self(self):
        self.assertEqual(self.block(self.alice).status_code, status.HTTP_400_BAD_REQUEST)


class BlockEnforcementTests(PairTestCase):
    def setUp(self):
        super().setUp()
        for person in (self.alice, self.bob):
            person.contact_email = person.account.user.email
            person.save()
        self.block(self.bob)

    def test_blocked_pair_cannot_find_or_connect_either_way(self):
        for user, other in ((self.alice_user, self.bob), (self.bob_user, self.alice)):
            self.client.force_authenticate(user)
            self.assertEqual(self.client.get(reverse("user-search-list"), {"q": other.contact_email}).data, [])
            resp = self.client.post(reverse("user-match"), {"emails": [other.contact_email]}, format="json")
            self.assertEqual(resp.data, [])
            resp = self.client.post(reverse("connection-list"), {"target_person_id": other.id}, format="json")
            self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(Connection.objects.exists())

    def test_block_prevents_sharing_even_if_a_connection_remains(self):
        self.connect()
        interaction = self.log(self.alice, self.bob)
        resp = self.client.patch(
            reverse("interaction-detail", args=[interaction.id]), {"shared": True}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)


class ReportTests(PairTestCase):
    def report(self, **extra):
        body = {"person_id": self.bob.id, "reason": "harassment", **extra}
        return self.client.post(reverse("report"), body, format="json")

    def test_report_keeps_a_copy_and_emails_support(self):
        with tempfile.TemporaryDirectory() as media, override_settings(MEDIA_ROOT=media):
            self.bob.profile_picture = SimpleUploadedFile("bob.png", make_png_bytes(), "image/png")
            self.bob.save()
            self.connect()
            interaction = self.log(
                self.bob, self.alice, notes="rude note", shared=True,
                actor_private_note="bob secret", target_private_note="alice secret",
            )

            resp = self.report(interaction_id=interaction.id)
            self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)
            self.assertEqual(mail.outbox[0].to, [settings.SUPPORT_EMAIL])

            self.bob.delete()
            report = Report.objects.get()
            self.assertIsNone(report.reported)
            self.assertEqual(report.content["interaction"]["notes"], "rude note")
            self.assertNotIn("secret", str(report.content))
            self.assertEqual(report.content["reported_email"], "bob@example.com")
            self.assertTrue(report.photo.storage.exists(report.photo.name))

    def test_report_copies_only_what_the_reporter_can_see(self):
        self.bob.phone = "555-0100"
        self.bob.save()
        private = self.log(self.bob, self.alice, notes="private")
        self.assertEqual(self.report(interaction_id=private.id).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.report().status_code, status.HTTP_201_CREATED)
        self.assertEqual(Report.objects.get().content["profile"]["phone"], "")


class ContentFilterTests(PairTestCase):
    def test_signup_and_profile_reject_abusive_names(self):
        resp = self.client.post(reverse("signup"), {
            "email": "new@example.com", "first_name": "Sh1t", "last_name": "User",
            "birth_date": "1990-01-01", "password1": "Passw0rd!", "password2": "Passw0rd!",
        }, format="json")
        self.assertIn("first_name", resp.data["errors"])
        resp = self.client.patch(reverse("user_profile"), {"last_name": "Faggot"}, format="json")
        self.assertIn("last_name", resp.data)
        resp = self.client.patch(reverse("user_profile"), {"last_name": "Scunthorpe"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

    def test_only_shared_notes_are_filtered(self):
        self.connect()
        body = {"target_person_id": self.bob.id, "date": timezone.localdate().isoformat(),
                "type": "call", "notes": "Go kill  yourself"}
        resp = self.client.post(reverse("interaction-list"), {**body, "shared": True}, format="json")
        self.assertIn("notes", resp.data)
        resp = self.client.post(reverse("interaction-list"), body, format="json")
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        url = reverse("interaction-detail", args=[resp.data["id"]])
        resp = self.client.patch(url, {"shared": True, "notes": body["notes"]}, format="json")
        self.assertIn("notes", resp.data)
        resp = self.client.patch(url, {"shared": True}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK, resp.data)
        self.assertEqual(resp.data["notes"], "")

    def test_private_note_on_shared_interaction_is_not_filtered(self):
        self.connect()
        resp = self.client.post(reverse("interaction-list"), {
            "target_person_id": self.bob.id, "date": timezone.localdate().isoformat(),
            "type": "call", "shared": True, "notes": "hi", "private_note": "kill yourself",
        }, format="json")
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)


class AgeCheckTests(PairTestCase):
    def signup(self, **extra):
        body = {"email": "new@example.com", "first_name": "New", "last_name": "User",
                "password1": "Passw0rd!", "password2": "Passw0rd!", **extra}
        return self.client.post(reverse("signup"), body, format="json")

    def years_ago(self, years):
        return (timezone.localdate() - timedelta(days=366 * years)).isoformat()

    def test_signup_requires_an_adult_birth_date(self):
        self.assertIn("birth_date", self.signup().data["errors"])
        self.assertIn("birth_date", self.signup(birth_date=self.years_ago(17)).data["errors"])
        self.assertFalse(Account.objects.filter(user__email="new@example.com").exists())
        resp = self.signup(birth_date=self.years_ago(18))
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)
        self.assertIsNone(Account.objects.get(user__email="new@example.com").person.birthday)

    def test_profile_rejects_underage_birthday(self):
        url = reverse("user_profile")
        resp = self.client.patch(url, {"birthday": self.years_ago(17)}, format="json")
        self.assertIn("birthday", resp.data)
        self.assertEqual(self.client.patch(url, {"birthday": None}, format="json").status_code, 200)


class TermsAcceptanceTests(APITestCase):
    def test_signup_records_terms_version_and_time(self):
        self.client.post(reverse("signup"), {
            "email": "new@example.com", "first_name": "New", "last_name": "User",
            "birth_date": "1990-01-01", "password1": "Passw0rd!", "password2": "Passw0rd!",
        }, format="json")
        account = Account.objects.get(user__email="new@example.com")
        self.assertEqual(account.terms_version, settings.TERMS_VERSION)
        self.assertIsNotNone(account.terms_accepted_at)
