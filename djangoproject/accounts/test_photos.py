"""Shared photo galleries on contacts."""

import json
from io import BytesIO, StringIO
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from PIL import Image

from .image_utils import InvalidImageError
from .models import ContactPhoto, Person, delete_user_account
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
