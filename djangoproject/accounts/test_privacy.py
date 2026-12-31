"""Privacy regression tests: person visibility, owner-only connection fields,
user search enumeration, interaction scoping, and upload size limits."""

from datetime import date
from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from .birthday_events import add_months
from .image_utils import MAX_IMAGE_UPLOAD_BYTES
from .models import Account, Connection, Interaction, Person, Tag

User = get_user_model()

PRIVATE_PERSON_FIELDS = ("phone", "organization", "location", "email")


def create_user_with_person(email, password="password", **person_kwargs):
    user = User.objects.create_user(username=email, email=email, password=password)
    person_defaults = {
        "first_name": email.split("@")[0].title(),
        "last_name": "Test",
        "email": email,
    }
    person_defaults.update(person_kwargs)
    person = Person.objects.create(**person_defaults)
    Account.objects.create(user=user, person=person)
    return user, person


def make_png_bytes(padding=0):
    buffer = BytesIO()
    Image.new("RGB", (8, 8), color="red").save(buffer, format="PNG")
    return buffer.getvalue() + (b"\0" * padding)


class PrivacyTestBase(APITestCase):
    def setUp(self):
        self.alice_user, self.alice = create_user_with_person(
            "alice@example.com",
            first_name="Alice",
            contact_email="alice.public@example.com",
            phone="111-1111",
            organization="Alice Org",
            location="Boston",
            birthday=date(1990, 5, 1),
            extra_contacts=[{"type": "LinkedIn", "value": "alice"}],
        )
        self.bob_user, self.bob = create_user_with_person(
            "bob@example.com",
            first_name="Bob",
            contact_email="bob.public@example.com",
            phone="222-2222",
            organization="Bob Org",
            location="Denver",
            birthday=date(1991, 6, 2),
            extra_contacts=[{"type": "Twitter", "value": "@bob"}],
        )

    def auth(self, user):
        token = RefreshToken.for_user(user).access_token
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def assert_limited(self, person_data):
        for key in PRIVATE_PERSON_FIELDS:
            self.assertEqual(person_data[key], "", key)
        self.assertIsNone(person_data["birthday"])
        self.assertEqual(person_data["extra_contacts"], [])
        self.assertFalse(person_data["details_visible"])
        # Identity fields stay available.
        self.assertIn("first_name", person_data)
        self.assertIn("profile_picture_url", person_data)
        self.assertTrue(person_data["is_app_user"])


class PersonVisibilityTests(PrivacyTestBase):
    def test_pending_request_response_hides_target_details(self):
        self.auth(self.alice_user)
        resp = self.client.post(
            reverse("connection-list"), {"target_person_id": self.bob.id}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp.data["status"], Connection.PENDING)
        self.assert_limited(resp.data["target"])
        self.assertEqual(resp.data["target"]["first_name"], "Bob")
        self.assertNotIn("bob@example.com", str(resp.data))

        list_resp = self.client.get(reverse("connection-list"))
        self.assertEqual(len(list_resp.data), 1)
        self.assert_limited(list_resp.data[0]["target"])

    def test_declined_request_keeps_target_limited(self):
        conn = Connection.objects.create(owner=self.alice, target=self.bob, status=Connection.PENDING)
        self.auth(self.bob_user)
        self.client.post(reverse("connection-decline", args=[conn.id]))

        self.auth(self.alice_user)
        resp = self.client.get(reverse("connection-detail", args=[conn.id]))
        self.assertEqual(resp.data["status"], Connection.DECLINED)
        self.assert_limited(resp.data["target"])

    def test_one_sided_accepted_is_still_limited(self):
        conn = Connection.objects.create(owner=self.alice, target=self.bob, status=Connection.ACCEPTED)
        self.auth(self.alice_user)
        resp = self.client.get(reverse("connection-detail", args=[conn.id]))
        self.assert_limited(resp.data["target"])

    def test_mutual_accepted_shows_full_details_with_contact_email(self):
        conn = Connection.objects.create(owner=self.alice, target=self.bob, status=Connection.PENDING)
        self.auth(self.bob_user)
        self.client.post(reverse("connection-accept", args=[conn.id]))

        self.auth(self.alice_user)
        resp = self.client.get(reverse("connection-detail", args=[conn.id]))
        target = resp.data["target"]
        self.assertTrue(target["details_visible"])
        self.assertEqual(target["email"], "bob.public@example.com")
        self.assertEqual(target["phone"], "222-2222")
        self.assertEqual(target["location"], "Denver")
        self.assertEqual(str(target["birthday"]), "1991-06-02")
        self.assertEqual(target["extra_contacts"], [{"type": "Twitter", "value": "@bob"}])
        self.assertEqual(resp.data["effective_organization"], "Bob Org")
        self.assertNotIn("bob@example.com", str(resp.data))

    def test_mutual_birthday_uses_contact_email(self):
        upcoming = add_months(date.today(), 1)
        self.bob.birthday = date(1991, upcoming.month, upcoming.day)
        self.bob.save(update_fields=["birthday"])
        Connection.objects.create(owner=self.alice, target=self.bob, status=Connection.ACCEPTED)
        Connection.objects.create(owner=self.bob, target=self.alice, status=Connection.ACCEPTED)
        self.auth(self.alice_user)
        resp = self.client.get(reverse("event-list"))
        birthday = next(
            e for e in resp.data if e.get("is_virtual") and e.get("person_id") == self.bob.id
        )
        self.assertEqual(birthday["people"][0]["email"], "bob.public@example.com")
        self.assertNotIn("bob@example.com", str(birthday))

    def test_one_sided_accepted_has_no_birthday_event(self):
        upcoming = add_months(date.today(), 1)
        self.bob.birthday = date(1991, upcoming.month, upcoming.day)
        self.bob.save(update_fields=["birthday"])
        Connection.objects.create(owner=self.alice, target=self.bob, status=Connection.ACCEPTED)
        self.auth(self.alice_user)
        resp = self.client.get(reverse("event-list"))
        virtual_people = [e.get("person_id") for e in resp.data if e.get("is_virtual")]
        self.assertNotIn(self.bob.id, virtual_people)

    def test_blank_contact_email_does_not_fall_back_to_login_email(self):
        self.bob.contact_email = ""
        self.bob.save()
        Connection.objects.create(owner=self.alice, target=self.bob, status=Connection.ACCEPTED)
        conn = Connection.objects.create(owner=self.bob, target=self.alice, status=Connection.ACCEPTED)
        self.auth(self.bob_user)
        resp = self.client.get(reverse("connection-detail", args=[conn.id]))
        self.assertEqual(resp.data["target"]["email"], "alice.public@example.com")

        alice_conn = Connection.objects.get(owner=self.alice, target=self.bob)
        self.auth(self.alice_user)
        resp = self.client.get(reverse("connection-detail", args=[alice_conn.id]))
        self.assertEqual(resp.data["target"]["email"], "")

    def test_manual_contact_shows_full_details(self):
        self.auth(self.alice_user)
        resp = self.client.post(
            reverse("connection-list"),
            {"first_name": "Manny", "email": "manny@manual.com", "phone": "333", "birthday": "2000-01-02"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        target = resp.data["target"]
        self.assertTrue(target["details_visible"])
        self.assertEqual(target["email"], "manny@manual.com")
        self.assertEqual(target["phone"], "333")
        self.assertFalse(target["is_app_user"])

    def test_owner_summary_has_no_email(self):
        conn = Connection.objects.create(owner=self.alice, target=self.bob, status=Connection.PENDING)
        self.auth(self.bob_user)
        resp = self.client.get(reverse("connection-detail", args=[conn.id]))
        self.assertEqual(set(resp.data["owner"].keys()), {"id", "first_name", "last_name", "profile_picture_url"})
        self.assertNotIn("alice@example.com", str(resp.data))
        self.assertNotIn("alice.public@example.com", str(resp.data))


class OwnerPrivateFieldTests(PrivacyTestBase):
    def test_target_cannot_see_owner_private_fields(self):
        conn = Connection.objects.create(
            owner=self.alice,
            target=self.bob,
            status=Connection.PENDING,
            notes="Owes me money",
            nickname="Bobby",
            organization="Rival Co",
            no_contact_threshold=14,
            last_contact_date=date(2024, 1, 1),
        )
        conn.tags.set([Tag.objects.create(owner=self.alice, name="Suspicious")])

        self.auth(self.bob_user)
        resp = self.client.get(reverse("connection-detail", args=[conn.id]))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["notes"], "")
        self.assertEqual(resp.data["nickname"], "")
        self.assertEqual(resp.data["tags"], [])
        self.assertEqual(resp.data["organization"], "")
        self.assertIsNone(resp.data["no_contact_threshold"])
        self.assertIsNone(resp.data["last_contact_date"])
        # Target is the requester, so their own org may be shown.
        self.assertEqual(resp.data["effective_organization"], "Bob Org")
        for secret in ("Owes me money", "Bobby", "Rival Co", "Suspicious"):
            self.assertNotIn(secret, str(resp.data))

    def test_owner_still_sees_own_private_fields(self):
        conn = Connection.objects.create(
            owner=self.alice, target=self.bob, status=Connection.PENDING,
            notes="Owes me money", nickname="Bobby", organization="Rival Co",
        )
        self.auth(self.alice_user)
        resp = self.client.get(reverse("connection-detail", args=[conn.id]))
        self.assertEqual(resp.data["notes"], "Owes me money")
        self.assertEqual(resp.data["nickname"], "Bobby")
        self.assertEqual(resp.data["effective_organization"], "Rival Co")

    def test_pending_target_org_not_leaked_via_effective_organization(self):
        conn = Connection.objects.create(owner=self.alice, target=self.bob, status=Connection.PENDING)
        self.auth(self.alice_user)
        resp = self.client.get(reverse("connection-detail", args=[conn.id]))
        self.assertEqual(resp.data["effective_organization"], "")

    def test_legacy_person_notes_not_exposed_for_app_users(self):
        self.bob.notes = "Bob's legacy private note"
        self.bob.save()
        Connection.objects.create(owner=self.bob, target=self.alice, status=Connection.ACCEPTED)
        conn = Connection.objects.create(owner=self.alice, target=self.bob, status=Connection.ACCEPTED)
        self.auth(self.alice_user)
        resp = self.client.get(reverse("connection-detail", args=[conn.id]))
        self.assertEqual(resp.data["notes"], "")


class UserSearchPrivacyTests(PrivacyTestBase):
    def setUp(self):
        super().setUp()
        self.url = reverse("user-search-list")
        self.auth(self.alice_user)

    def search(self, q):
        resp = self.client.get(self.url, {"q": q})
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        return resp.data

    def test_short_query_returns_nothing(self):
        self.assertEqual(self.search("bo"), [])
        self.assertEqual(self.search("  b  "), [])

    def test_email_substring_does_not_match(self):
        self.assertEqual(self.search("example.com"), [])
        self.assertEqual(self.search("@example.com"), [])
        self.assertEqual(self.search("bob@exam"), [])

    def test_exact_email_match_case_insensitive(self):
        results = self.search("BOB.PUBLIC@example.com")
        self.assertEqual([r["person_id"] for r in results], [self.bob.id])
        self.assertEqual(self.search("bob@example.com"), [])

    def test_blank_contact_email_is_not_found_by_login_email(self):
        self.bob.contact_email = ""
        self.bob.save(update_fields=["contact_email"])
        self.assertEqual(self.search("bob@example.com"), [])
        self.assertEqual(self.search("bob.public@example.com"), [])

    def test_name_match_and_no_email_key(self):
        results = self.search("bob")
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["person_id"], self.bob.id)
        self.assertIsNone(results[0]["profile_picture_url"])
        self.assertNotIn("email", results[0])
        self.assertNotIn("bob@example.com", str(results))

    def test_full_name_match(self):
        jo_user, jo = create_user_with_person("jo@example.com", first_name="", last_name="")
        jo_user.first_name, jo_user.last_name = "Jo", "L"
        jo_user.save()
        self.assertEqual([r["person_id"] for r in self.search("jo l")], [jo.id])
        self.assertEqual([r["person_id"] for r in self.search("Bob Test")], [self.bob.id])

    def test_initial_and_last_name_match(self):
        gokul_user, gokul = create_user_with_person(
            "gokul@example.com",
            first_name="M",
            last_name="Gokul",
            contact_email="gokul.public@example.com",
        )
        gokul_user.first_name, gokul_user.last_name = "M", "Gokul"
        gokul_user.save()
        self.assertEqual([r["person_id"] for r in self.search("m gokul")], [gokul.id])
        self.assertEqual([r["person_id"] for r in self.search("gokul")], [gokul.id])
        self.assertEqual(
            [r["person_id"] for r in self.search("gokul.public@example.com")],
            [gokul.id],
        )

    def test_search_includes_profile_picture(self):
        self.bob.profile_picture.save(
            "bob.png",
            SimpleUploadedFile("bob.png", make_png_bytes(), content_type="image/png"),
            save=True,
        )
        results = self.search("bob")
        self.assertIn("profile_pictures/", results[0]["profile_picture_url"])

    def test_self_excluded(self):
        self.assertEqual(self.search("alice"), [])
        self.assertEqual(self.search("alice@example.com"), [])
        self.assertEqual(self.search("alice.public@example.com"), [])

    def test_inactive_users_excluded(self):
        self.bob_user.is_active = False
        self.bob_user.save()
        self.assertEqual(self.search("bob"), [])
        self.assertEqual(self.search("bob@example.com"), [])
        self.assertEqual(self.search("bob.public@example.com"), [])

    def test_results_capped_at_20(self):
        for i in range(25):
            create_user_with_person(f"zed{i}@example.com", first_name=f"Zed{i:02d}")
        results = self.search("zed")
        self.assertEqual(len(results), 20)
        names = [r["person_id"] for r in results]
        self.assertEqual(names, [r["person_id"] for r in self.search("zed")])


class UserMatchPrivacyTests(PrivacyTestBase):
    def setUp(self):
        super().setUp()
        self.url = reverse("user-match")
        self.auth(self.alice_user)

    def match(self, emails):
        return self.client.post(self.url, {"emails": emails}, format="json")

    def test_matches_contact_email_not_login_email(self):
        resp = self.match(["BOB.PUBLIC@example.com", "bob@example.com"])
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual([r["person_id"] for r in resp.data], [self.bob.id])
        self.assertNotIn("email", resp.data[0])
        self.assertNotIn("bob@example.com", str(resp.data))
        self.assertNotIn("bob.public@example.com", str(resp.data))

    def test_blank_contact_email_is_not_found_by_login_email(self):
        self.bob.contact_email = ""
        self.bob.save(update_fields=["contact_email"])
        resp = self.match(["bob@example.com", "bob.public@example.com"])
        self.assertEqual(resp.data, [])

    def test_self_and_inactive_excluded(self):
        self.bob_user.is_active = False
        self.bob_user.save()
        resp = self.match(["alice.public@example.com", "bob.public@example.com"])
        self.assertEqual(resp.data, [])

    def test_rejects_non_list_and_oversized_payloads(self):
        bad = self.client.post(self.url, {"emails": "bob.public@example.com"}, format="json")
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)
        too_many = self.match([f"n{i}@example.com" for i in range(501)])
        self.assertEqual(too_many.status_code, status.HTTP_400_BAD_REQUEST)

    def test_requires_auth(self):
        self.client.credentials()
        resp = self.match(["bob.public@example.com"])
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)


class InteractionPrivacyTests(PrivacyTestBase):
    def setUp(self):
        super().setUp()
        Connection.objects.create(owner=self.alice, target=self.bob, status=Connection.ACCEPTED)
        Connection.objects.create(owner=self.bob, target=self.alice, status=Connection.ACCEPTED)
        self.alice_log = Interaction.objects.create(
            actor=self.alice, target=self.bob, date=date.today(), type=Interaction.CALL,
            notes="Alice's private note about Bob",
        )
        self.bob_log = Interaction.objects.create(
            actor=self.bob, target=self.alice, date=date.today(), type=Interaction.MESSAGE,
            notes="Bob's note",
        )

    def test_list_only_returns_own_interactions(self):
        self.auth(self.bob_user)
        resp = self.client.get(reverse("interaction-list"))
        self.assertEqual([i["id"] for i in resp.data], [self.bob_log.id])
        self.assertNotIn("Alice's private note", str(resp.data))

        resp = self.client.get(reverse("interaction-list"), {"target": self.alice.id})
        self.assertEqual([i["id"] for i in resp.data], [self.bob_log.id])

    def test_cannot_retrieve_update_or_delete_others_interaction(self):
        self.auth(self.bob_user)
        url = reverse("interaction-detail", args=[self.alice_log.id])
        self.assertEqual(self.client.get(url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(url, {"notes": "hacked"}, format="json").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_404_NOT_FOUND)
        self.alice_log.refresh_from_db()
        self.assertEqual(self.alice_log.actor_private_note, "Alice's private note about Bob")

    def test_invalid_target_param_returns_empty(self):
        self.auth(self.alice_user)
        resp = self.client.get(reverse("interaction-list"), {"target": "abc"})
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data, [])


class UploadLimitTests(PrivacyTestBase):
    def oversized_image(self):
        return SimpleUploadedFile(
            "big.png", make_png_bytes(padding=MAX_IMAGE_UPLOAD_BYTES + 1), content_type="image/png"
        )

    def test_profile_rejects_oversized_picture(self):
        self.auth(self.alice_user)
        resp = self.client.patch(
            reverse("user_profile"), {"profile_picture": self.oversized_image()}, format="multipart"
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("profile_picture", resp.data)
        self.assertIn("10 MB", str(resp.data["profile_picture"]))
        self.alice.refresh_from_db()
        self.assertFalse(self.alice.profile_picture)

    def test_profile_multipart_upload_with_extra_contacts(self):
        self.auth(self.alice_user)
        image = SimpleUploadedFile("ok.png", make_png_bytes(), content_type="image/png")
        resp = self.client.patch(
            reverse("user_profile"),
            {"profile_picture": image, "extra_contacts": '[{"type": "IG", "value": "@al"}]'},
            format="multipart",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK, resp.data)
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.extra_contacts, [{"type": "IG", "value": "@al"}])
        self.assertTrue(self.alice.profile_picture)

    def test_manual_contact_multipart_replace_keeps_cleared_fields(self):
        self.auth(self.alice_user)
        created = self.client.post(
            reverse("connection-list"),
            {"first_name": "Pic", "birthday": "1990-01-02", "tags": ["Friends"]},
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        image = SimpleUploadedFile("next.png", make_png_bytes(), content_type="image/png")
        resp = self.client.patch(
            reverse("connection-detail", args=[created.data["id"]]),
            {
                "first_name": "Pic",
                "birthday": "",
                "tags": "[]",
                "no_contact_threshold": "",
                "profile_picture": image,
            },
            format="multipart",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK, resp.data)
        self.assertIsNone(resp.data["target"]["birthday"])
        self.assertEqual(resp.data["tags"], [])
        self.assertIsNone(resp.data["no_contact_threshold"])
        self.assertIn("profile_pictures/", resp.data["target"]["profile_picture_url"])

    def test_manual_contact_rejects_oversized_picture(self):
        self.auth(self.alice_user)
        resp = self.client.post(
            reverse("connection-list"),
            {"first_name": "Big", "profile_picture": self.oversized_image()},
            format="multipart",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("profile_picture", resp.data)
        self.assertFalse(Person.objects.filter(first_name="Big").exists())
