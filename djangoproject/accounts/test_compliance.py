"""Data export, retention, image handling, and account deletion."""

import json
import tempfile
from datetime import timedelta
from io import BytesIO, StringIO
from pathlib import Path

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import CommandError, call_command
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken
from rest_framework_simplejwt.tokens import RefreshToken

from .models import Account, Block, Connection, Event, EventInvite, Interaction, Person, Report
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

    def test_iphone_heic_upload_is_rejected_as_not_an_image(self):
        # Tiny real HEIC. Pillow has no HEIF decoder, so ImageField uses this message.
        heic = bytes.fromhex(
            "000000246674797068656963000000006d6966314d6950726d6961664d694842"
            "68656963000001866d657461000000000000002168646c720000000000000000"
            "70696374000000000000000000000000000000002464696e660000001c647265"
            "6600000000000000010000000c75726c20000000010000000e7069746d000000"
            "0000010000002369696e6600000000000100000015696e666502000000000100"
            "006876633100000000e669707270000000c56970636f00000013636f6c726e63"
            "6c78000200020006800000000c636c6c6900cb00400000001469737065000000"
            "0000000020000000200000000969726f74000000001070697869000000000308"
            "08080000007168766343010370000000b000000000001ef000fcfdf8f800000b"
            "03a00001001740010c01ffff037000000300b0000003000003001e7024a10001"
            "0023420101037000000300b0000003000003001ea0142041c08308e21ee45954"
            "dc08081802a2000100094401c06172c84453640000001969706d610000000000"
            "0000010001068102030586840000001e696c6f63000000004400000100010000"
            "0001000001ba0000003f000000016d646174000000000000004f0000003b2801"
            "afa2fa46817cfffed9ebebff38efffedf7bd57ffd769ffff76fd9fde48f74cb2"
            "67fa20f9c239edf0e7fdd20fbc8f422f615f82b70849b22b80"
        )
        image = SimpleUploadedFile("IMG_0001.heic", heic, "image/heic")
        resp = self.client.patch(reverse("user_profile"), {"profile_picture": image}, format="multipart")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("not an image", str(resp.data["profile_picture"]))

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


class ExportTests(MediaTestCase):
    def export(self, email="pics@example.com"):
        out = StringIO()
        call_command("export_user_data", email, stdout=out)
        return out.getvalue(), json.loads(out.getvalue())

    def test_export_holds_only_what_belongs_to_the_user(self):
        self.upload()
        _, other = create_user_with_person("other@example.com", phone="555-0199")
        _, third = create_user_with_person("third@example.com")
        Connection.objects.create(owner=self.person, target=other, status="accepted", notes="my label")
        Connection.objects.create(owner=other, target=self.person, status="accepted", notes="their label")
        manual = Person.objects.create(owner=self.person, first_name="Manual", phone="555-0100")
        Connection.objects.create(owner=self.person, target=manual, status="accepted")
        for actor, target, notes in ((self.person, other, "my private note"), (other, self.person, "their private note")):
            Interaction.objects.create(actor=actor, target=target, date="2026-01-01", type="call", actor_private_note=notes)
        for actor, target, actor_note, target_note in (
            (other, self.person, "their note as actor", "my note as target"),
            (self.person, other, "my note as actor", "their note as target"),
        ):
            Interaction.objects.create(
                actor=actor, target=target, date="2026-01-01", type="call", notes="shared note", shared=True,
                actor_private_note=actor_note, target_private_note=target_note,
            )
        Event.objects.create(user=self.user, title="Lunch", start_date="2026-01-01").people.add(other)
        Block.objects.create(blocker=third, blocked=self.person)
        Report.objects.create(reporter=self.person, reported=other, reason="spam", content={"profile": {"id": other.id}})
        Report.objects.create(reporter=other, reported=self.person, reason="harassment")

        raw, data = self.export("PICS@example.com")
        self.assertTrue(data["profile"]["profile_picture"].startswith("data:image/jpeg;base64,"))
        self.assertEqual(
            {(row["notes"], row["private_note"]) for row in data["interactions"]},
            {("", "my private note"), ("shared note", "my note as target"), ("shared note", "my note as actor")},
        )
        self.assertEqual(data["events"][0]["people"][0]["first_name"], "Other")
        self.assertEqual([row["reason"] for row in data["reports_made"]], ["Spam or scam"])
        self.assertEqual(data["blocked_people"], [])
        for kept in ("my label", "555-0100"):
            self.assertIn(kept, raw)
        for hidden in ("their label", "their private note", "their note as", "555-0199", "other@example.com", self.user.password):
            self.assertNotIn(hidden, raw)

        raw, theirs = self.export("other@example.com")
        self.assertEqual(
            {row["private_note"] for row in theirs["interactions"]},
            {"their private note", "their note as actor", "their note as target"},
        )
        self.assertNotIn("my note as", raw)

    def test_export_covers_event_invites(self):
        host_user, host = create_user_with_person("host@example.com")
        _, other = create_user_with_person("other@example.com")
        mine = Event.objects.create(user=self.user, title="Mine", start_date="2026-01-01")
        EventInvite.objects.create(event=mine, invitee=host)
        for day, status in enumerate(("pending", "accepted", "declined"), start=2):
            event = Event.objects.create(
                user=host_user, title=f"{status} party", start_date=f"2026-01-0{day}", notes="host secret"
            )
            EventInvite.objects.create(event=event, invitee=self.person, status=status)
            EventInvite.objects.create(event=event, invitee=other, status="accepted")

        raw, data = self.export()
        owned, pending, accepted, declined = data["events"]
        self.assertEqual(owned["invites"], [{"person_id": host.id, "status": "pending"}])
        self.assertEqual((pending["title"], pending["invite_status"]), ("pending party", "pending"))
        self.assertEqual((accepted["title"], accepted["invite_status"]), ("accepted party", "accepted"))
        self.assertEqual((declined["host"]["id"], declined["invite_status"]), (host.id, "declined"))
        self.assertNotIn("profile_picture_url", accepted["host"])
        self.assertEqual(accepted["guests"], [{"id": other.id, "first_name": "Other", "last_name": "Test"}])
        for hidden in ("host secret", "declined party"):
            self.assertNotIn(hidden, raw)

        Account.objects.filter(user=host_user).update(suspended=True)
        self.assertEqual([row["title"] for row in self.export()[1]["events"]], ["Mine"])

    def test_unknown_email_is_an_error(self):
        with self.assertRaises(CommandError):
            self.export("nobody@example.com")
