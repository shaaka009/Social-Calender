"""Data export, retention, image handling, and account deletion."""

import tempfile
from datetime import timedelta
from io import BytesIO, StringIO
from pathlib import Path

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken
from rest_framework_simplejwt.tokens import RefreshToken

from .models import Account, Connection, Person
from .test_main import create_user_with_person
from .test_privacy import make_png_bytes

User = get_user_model()


class AdminDeletionTests(TestCase):
    def test_admin_deletes_user_and_profile_together(self):
        for model in (User, Account, Person):
            for bulk in (False, True):
                with self.subTest(model=model.__name__, bulk=bulk):
                    user, person = create_user_with_person("gone@example.com")
                    Person.objects.create(owner=person, first_name="Manual")
                    RefreshToken.for_user(user)
                    obj = {User: user, Account: user.account, Person: person}[model]
                    model_admin = admin.site._registry[model]
                    if bulk:
                        model_admin.delete_queryset(None, model.objects.filter(pk=obj.pk))
                    else:
                        model_admin.delete_model(None, obj)
                    self.assertFalse(User.objects.exists())
                    self.assertFalse(Person.objects.exists())
        self.assertEqual(BlacklistedToken.objects.count(), 6)

    def test_admin_can_still_delete_rows_without_an_account(self):
        for obj in (Person.objects.create(first_name="Solo"), User.objects.create(username="solo")):
            admin.site._registry[type(obj)].delete_model(None, obj)
        self.assertFalse(User.objects.exists())
        self.assertFalse(Person.objects.exists())


class PurgeUnverifiedTests(TestCase):
    def signup(self, name, days=8, **account):
        user, person = create_user_with_person(f"{name}@example.com")
        then = timezone.now() - timedelta(days=days)
        User.objects.filter(pk=user.pk).update(is_active=False, date_joined=then)
        Account.objects.filter(pk=person.pk).update(**{"verification_code_expires_at": then, **account})
        return user

    def test_purges_only_stale_unverified_signups(self):
        self.signup("stale")
        self.signup("recent", days=6)
        self.signup("retrying", verification_code_expires_at=timezone.now())
        self.signup("suspended", suspended=True)
        self.signup("verified", verification_code_expires_at=None)
        self.signup("used", timezone="America/New_York")
        active, other = create_user_with_person("active@example.com")
        User.objects.filter(pk=active.pk).update(date_joined=timezone.now() - timedelta(days=30))
        Connection.objects.create(owner=self.signup("connected").account.person, target=other)

        out = StringIO()
        call_command("purge_unverified_accounts", stdout=out)
        self.assertIn("Purged 1 ", out.getvalue())
        self.assertFalse(User.objects.filter(email="stale@example.com").exists())
        self.assertFalse(Person.objects.filter(first_name="Stale").exists())
        self.assertEqual(User.objects.count(), 7)


class MediaTestCase(TestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.media = Path(media.name)
        override = override_settings(MEDIA_ROOT=media.name)
        override.enable()
        self.addCleanup(override.disable)
        self.user, self.person = create_user_with_person("pics@example.com")
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def upload(self, content=None, name="me.png"):
        image = SimpleUploadedFile(name, content or make_png_bytes(), "image/png")
        return self.client.patch(reverse("user_profile"), {"profile_picture": image}, format="multipart")

    def stored_files(self):
        return [path for path in self.media.rglob("*") if path.is_file()]


class ImageHandlingTests(MediaTestCase):
    def jpeg(self, **options):
        buffer = BytesIO()
        Image.effect_noise((64, 64), 50).convert("RGB").save(buffer, format="JPEG", **options)
        return buffer.getvalue()

    def test_upload_drops_metadata_and_original_filename(self):
        exif = Image.Exif()
        exif[0x010F] = "SecretCamera"
        resp = self.upload(self.jpeg(comment=b"secret comment", exif=exif), name="home-address.jpg")
        self.assertEqual(resp.status_code, 200, resp.data)
        [path] = self.stored_files()
        self.assertNotIn("home-address", path.name)
        stored = path.read_bytes()
        self.assertNotIn(b"secret comment", stored)
        self.assertNotIn(b"SecretCamera", stored)

    def test_undecodable_upload_is_rejected_and_keeps_the_old_photo(self):
        self.upload()
        before = self.stored_files()
        resp = self.upload(self.jpeg()[:-200], name="cut.jpg")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("profile_picture", resp.data)
        self.assertEqual(self.stored_files(), before)

    def test_files_are_deleted_on_replace_clear_and_account_deletion(self):
        self.upload()
        [first] = self.stored_files()
        self.upload()
        self.assertFalse(first.exists())
        self.assertEqual(len(self.stored_files()), 1)

        self.client.patch(reverse("user_profile"), {"profile_picture": None}, format="json")
        self.assertEqual(self.stored_files(), [])

        self.upload()
        Person.objects.create(
            owner=self.person, profile_picture=SimpleUploadedFile("c.png", make_png_bytes(), "image/png")
        )
        self.assertEqual(len(self.stored_files()), 2)
        resp = self.client.delete(reverse("delete_account"), {"password": "password"}, format="json")
        self.assertEqual(resp.status_code, 204)
        self.assertEqual(self.stored_files(), [])
