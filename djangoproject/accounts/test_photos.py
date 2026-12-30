"""Shared photo galleries on contacts."""

import json
from io import BytesIO, StringIO
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.urls import reverse
from PIL import Image

from .image_utils import InvalidImageError
from .models import Account, Block, Connection, ContactPhoto, Person, Report, delete_user_account
from .test_compliance import MediaTestCase
from .test_main import create_user_with_person


def image_file(size=(8, 8)):
    buffer = BytesIO()
    Image.new("RGB", size, color="red").save(buffer, format="PNG")
    return SimpleUploadedFile("photo.png", buffer.getvalue(), "image/png")


class PhotoTestCase(MediaTestCase):
    def setUp(self):
        super().setUp()
        self.other_user, self.other = create_user_with_person("other@example.com")

    def add(self, uploader=None, contact=None, size=(8, 8)):
        return ContactPhoto.objects.create(
            uploader=uploader or self.person, contact=contact or self.other, image=image_file(size)
        )


class PhotoStorageTests(PhotoTestCase):
    def test_photos_are_shrunk_and_oversized_ones_refused(self):
        photo = self.add(size=(2000, 100))
        self.assertEqual(photo.image.width, 1600)
        with self.assertRaisesMessage(InvalidImageError, "2048"):
            self.add(size=(2049, 10))
        self.assertEqual(len(self.stored_files()), 1)

    def test_limits(self):
        self.add(self.other, self.person)
        self.assertIsNone(ContactPhoto.limit_error(self.person.id, self.other.id))
        with patch.object(ContactPhoto, "MAX_PER_GALLERY", 1):
            self.assertIn("gallery", ContactPhoto.limit_error(self.person.id, self.other.id))
        self.add()
        third = Person.objects.create(owner=self.person)
        with patch.object(ContactPhoto, "MAX_PER_UPLOADER", 1):
            self.assertIn("upload", ContactPhoto.limit_error(self.person.id, third.id))

    def test_account_deletion_removes_photos_both_ways(self):
        manual = Person.objects.create(owner=self.person)
        self.add()
        self.add(self.other, self.person)
        self.add(contact=manual)
        self.assertEqual(len(self.stored_files()), 3)
        delete_user_account(self.user)
        self.assertFalse(ContactPhoto.objects.exists())
        self.assertEqual(self.stored_files(), [])

    def test_export_holds_only_the_requesters_uploads(self):
        mine = self.add()
        self.add(self.other, self.person)
        out = StringIO()
        call_command("export_user_data", "pics@example.com", stdout=out)
        [row] = json.loads(out.getvalue())["gallery_photos"]
        self.assertEqual(row["id"], mine.id)
        self.assertEqual(row["contact"], {"id": self.other.id, "first_name": "Other", "last_name": "Test"})
        self.assertTrue(row["image"].startswith("data:image/jpeg;base64,"))


class GalleryTestCase(PhotoTestCase):
    def connect(self):
        Connection.objects.create(owner=self.other, target=self.person, status=Connection.ACCEPTED)
        return Connection.objects.create(owner=self.person, target=self.other, status=Connection.ACCEPTED)

    def url(self, connection, photo_id=None):
        if photo_id:
            return reverse("connection-remove-photo", args=[connection.id, photo_id])
        return reverse("connection-photos", args=[connection.id])

    def post(self, connection, size=(8, 8)):
        return self.client.post(self.url(connection), {"image": image_file(size)}, format="multipart")

    def listed(self, connection):
        return [row["id"] for row in self.client.get(self.url(connection)).data]

    def assert_closed(self, connection, photo):
        self.assertEqual(self.client.get(self.url(connection)).status_code, 404)
        self.assertEqual(self.post(connection).status_code, 404)
        self.assertEqual(self.client.delete(self.url(connection, photo.id)).status_code, 404)


class GalleryTests(GalleryTestCase):
    def test_both_people_add_and_remove(self):
        mine = self.connect()
        theirs = Connection.objects.get(owner=self.other)
        resp = self.post(mine)
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(resp.data["uploader"], self.person.id)
        self.assertTrue(resp.data["image"].startswith("http://testserver/media/contact_photos/"))

        self.client.force_authenticate(self.other_user)
        self.assertEqual(self.listed(theirs), [resp.data["id"]])
        self.assertEqual(self.client.delete(self.url(theirs, resp.data["id"])).status_code, 204)
        self.assertEqual(self.stored_files(), [])

    def test_manual_contact_gallery_is_owner_only(self):
        manual = Person.objects.create(owner=self.person, first_name="Manual")
        connection = Connection.objects.create(owner=self.person, target=manual, status=Connection.ACCEPTED)
        self.assertEqual(self.post(connection).status_code, 201)
        self.client.force_authenticate(self.other_user)
        self.assert_closed(connection, ContactPhoto.objects.get())

    def test_outsiders_and_one_sided_connections_get_nothing(self):
        photo = self.add()
        pending = Connection.objects.create(owner=self.person, target=self.other)
        self.assert_closed(pending, photo)
        self.client.force_authenticate(self.other_user)
        self.assert_closed(pending, photo)  # The recipient of a pending request.

        Connection.objects.filter(pk=pending.pk).update(status=Connection.ACCEPTED)
        self.client.force_authenticate(self.user)
        self.assert_closed(pending, photo)

        Connection.objects.create(owner=self.other, target=self.person, status=Connection.ACCEPTED)
        outsider, third = create_user_with_person("third@example.com")
        theirs = Connection.objects.create(owner=third, target=Person.objects.create(owner=third))
        self.client.force_authenticate(outsider)
        self.assert_closed(pending, photo)
        self.assertEqual(self.client.delete(self.url(theirs, photo.id)).status_code, 404)

        self.client.force_authenticate(self.user)
        Block.objects.create(blocker=self.other, blocked=self.person)
        self.assert_closed(pending, photo)

    def test_upload_limits(self):
        connection = self.connect()
        self.assertEqual(self.post(connection, (3000, 10)).status_code, 400)
        self.assertEqual(self.client.post(self.url(connection), {}, format="multipart").status_code, 400)
        self.assertEqual(self.post(connection).status_code, 201)
        with patch.object(ContactPhoto, "MAX_PER_GALLERY", 1):
            resp = self.post(connection)
        self.assertEqual(resp.status_code, 400)
        self.assertIn("gallery", resp.data["message"])
        self.assertEqual(len(self.stored_files()), 1)

        with patch("rest_framework.throttling.ScopedRateThrottle.THROTTLE_RATES", {"photo_upload": "1/hour"}):
            self.assertEqual(self.post(connection).status_code, 429)
            self.assertEqual(self.client.get(self.url(connection)).status_code, 200)

    def test_suspended_uploaders_photos_are_hidden(self):
        connection = self.connect()
        mine = self.add()
        self.add(self.other, self.person)
        Account.objects.filter(user=self.other_user).update(suspended=True)
        self.assertEqual(self.listed(connection), [mine.id])


class GalleryDisconnectTests(GalleryTestCase):
    def test_disconnect_and_block_delete_the_pairs_photos(self):
        kept = self.add(contact=Person.objects.create(owner=self.person))
        removals = (
            lambda c: self.client.delete(reverse("connection-detail", args=[c.id])),
            lambda c: self.client.post(reverse("block-list"), {"person_id": self.other.id}, format="json"),
        )
        for remove in removals:
            connection = self.connect()
            self.add()
            self.add(self.other, self.person)
            self.assertLess(remove(connection).status_code, 300)
            self.assertEqual(list(ContactPhoto.objects.all()), [kept])
            self.assertEqual(len(self.stored_files()), 1)


class PhotoReportTests(GalleryTestCase):
    def report(self, photo):
        body = {"person_id": self.other.id, "reason": "inappropriate", "photo_id": photo.id}
        return self.client.post(reverse("report"), body, format="json")

    def test_report_removes_the_photo_and_keeps_evidence(self):
        connection = self.connect()
        self.other.profile_picture = image_file()
        self.other.save()
        photo = self.add(self.other, self.person, size=(20, 10))

        self.assertEqual(self.report(photo).status_code, 201)
        self.assertEqual(self.listed(connection), [])
        self.client.delete(reverse("connection-detail", args=[connection.id]))
        delete_user_account(self.other_user)
        delete_user_account(self.user)

        report = Report.objects.get()
        self.assertEqual(report.content["gallery_photo"]["id"], photo.id)
        self.assertEqual(report.content["gallery_photo"]["uploaded_at"], photo.created_at.isoformat())
        [evidence] = self.stored_files()
        self.assertEqual(evidence.parent.name, "report_photos")
        with Image.open(evidence) as image:
            self.assertEqual(image.size, (20, 10))

    def test_only_the_other_persons_photos_in_your_gallery_can_be_reported(self):
        theirs = self.add(self.other, self.person)
        self.assertEqual(self.report(theirs).status_code, 400)  # Not connected.
        self.connect()
        elsewhere = self.add(self.other, Person.objects.create(first_name="Third"))
        for photo in (self.add(), elsewhere):
            self.assertEqual(self.report(photo).status_code, 400)
        self.assertFalse(Report.objects.exists())

    def test_photo_stays_when_evidence_cannot_be_saved(self):
        self.connect()
        photo = self.add(self.other, self.person)
        with patch("django.core.files.storage.FileSystemStorage.save", side_effect=OSError), \
                self.assertLogs("accounts.serializers", "ERROR"):
            self.assertEqual(self.report(photo).status_code, 500)
        self.assertTrue(ContactPhoto.objects.filter(pk=photo.pk).exists())
        self.assertFalse(Report.objects.exists())
