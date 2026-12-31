"""Regression tests for backend bug fixes (connections, events, tags, seeds)."""

from datetime import date, timedelta
from types import SimpleNamespace
from unittest import mock

from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .management.commands.generate_no_contact_notifications import refresh_notifications_for_user
from .models import Connection, Event, Interaction, Notification, Person, Tag
from .serializers import ConnectionSerializer
from .dates import today_for_person
from .test_main import create_user_with_person

User = get_user_model()


class ContactEmailNullPrivacyTests(APITestCase):
    def setUp(self):
        self.alice_user, self.alice = create_user_with_person(
            "alice@example.com", contact_email="alice.public@example.com"
        )
        self.bob_user, self.bob = create_user_with_person(
            "bob@example.com", contact_email="bob.public@example.com"
        )
        Connection.objects.create(owner=self.alice, target=self.bob, status=Connection.ACCEPTED)
        Connection.objects.create(owner=self.bob, target=self.alice, status=Connection.ACCEPTED)
        self.client.force_authenticate(self.bob_user)
        self.profile_url = reverse("user_profile")

    def test_null_contact_email_profile_get_does_not_show_login(self):
        self.client.patch(self.profile_url, {"contact_email": None}, format="json")
        self.bob.refresh_from_db()
        self.assertEqual(self.bob.contact_email, "")
        resp = self.client.get(self.profile_url)
        self.assertEqual(resp.data["contact_email"], "")
        self.assertEqual(resp.data["login_email"], "bob@example.com")
        self.assertNotEqual(resp.data["contact_email"], resp.data["login_email"])

    def test_null_contact_email_mutual_connection_hides_login(self):
        self.client.patch(self.profile_url, {"contact_email": None}, format="json")
        self.client.force_authenticate(self.alice_user)
        conn = Connection.objects.get(owner=self.alice, target=self.bob)
        resp = self.client.get(reverse("connection-detail", args=[conn.id]))
        self.assertEqual(resp.data["target"]["email"], "")
        self.assertNotIn("bob@example.com", str(resp.data))


class UserMatchRegressionTests(APITestCase):
    def setUp(self):
        self.alice_user, _ = create_user_with_person(
            "alice@example.com", contact_email="alice.public@example.com"
        )
        self.bob_user, self.bob = create_user_with_person(
            "bob@example.com", contact_email="bob.public@example.com"
        )
        create_user_with_person(
            "onlylogin@example.com", contact_email="onlylogin@example.com"
        )
        self.url = reverse("user-match")
        self.client.force_authenticate(self.alice_user)

    def test_default_contact_email_matches_sign_in_email(self):
        only_login = User.objects.get(email="onlylogin@example.com")
        resp = self.client.post(
            self.url, {"emails": ["onlylogin@example.com"]}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual([r["person_id"] for r in resp.data], [only_login.account.person_id])
        self.assertNotIn("onlylogin@example.com", str(resp.data))

    def test_different_contact_email_is_matched(self):
        resp = self.client.post(
            self.url, {"emails": ["bob.public@example.com"]}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual([r["person_id"] for r in resp.data], [self.bob.id])

    def test_json_list_body_returns_400_not_500(self):
        resp = self.client.post(
            self.url, ["bob.public@example.com"], format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)


class ConnectionCreateRegressionTests(APITestCase):
    def setUp(self):
        self.alice_user, self.alice = create_user_with_person("alice@example.com")
        self.bob_user, self.bob = create_user_with_person("bob@example.com")
        self.client.force_authenticate(self.alice_user)
        self.url = reverse("connection-list")

    def test_empty_body_returns_400(self):
        resp = self.client.post(self.url, {}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_extra_phone_field_does_not_500(self):
        resp = self.client.post(
            self.url,
            {"target_person_id": self.bob.id, "phone": "+15551212"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)

    def test_self_target_returns_400(self):
        resp = self.client.post(
            self.url, {"target_person_id": self.alice.id}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)


class EventValidationRegressionTests(APITestCase):
    def setUp(self):
        self.user, self.person = create_user_with_person("eventer@example.com")
        self.client.force_authenticate(self.user)
        self.url = reverse("event-list")

    def test_patch_start_date_after_end_date_returns_400(self):
        ev = Event.objects.create(
            user=self.user,
            start_date=date(2026, 1, 1),
            end_date=date(2026, 1, 10),
            type=Event.GENERAL,
            title="Trip",
        )
        resp = self.client.patch(
            reverse("event-detail", args=[ev.id]),
            {"start_date": "2026-01-15"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_long_title_returns_400(self):
        resp = self.client.post(
            self.url,
            {
                "start_date": date.today().isoformat(),
                "type": "general",
                "title": "x" * 300,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)


class AcceptThresholdRegressionTests(APITestCase):
    def test_accept_preserves_accepter_no_contact_threshold(self):
        a_user, a = create_user_with_person("a@example.com")
        b_user, b = create_user_with_person("b@example.com")
        Connection.objects.create(
            owner=a, target=b, status=Connection.PENDING, no_contact_threshold=7
        )
        Connection.objects.create(
            owner=b, target=a, status=Connection.DECLINED, no_contact_threshold=45
        )
        self.client.force_authenticate(b_user)
        pending = Connection.objects.get(owner=a, target=b)
        self.client.post(reverse("connection-accept", args=[pending.id]))
        recip = Connection.objects.get(owner=b, target=a)
        self.assertEqual(recip.status, Connection.ACCEPTED)
        self.assertEqual(recip.no_contact_threshold, 45)


class NoContactReminderRegressionTests(APITestCase):
    def test_turning_reminder_off_deletes_home_notification(self):
        user, person = create_user_with_person("owner@example.com")
        contact = Person.objects.create(owner=person, first_name="Sam")
        today = today_for_person(person)
        connection = Connection.objects.create(
            owner=person,
            target=contact,
            status=Connection.ACCEPTED,
            last_contact_date=today - timedelta(days=40),
            no_contact_threshold=30,
        )
        Notification.objects.create(
            user=user,
            type=Notification.NO_CONTACT,
            person=contact,
            message="stale",
            date=connection.last_contact_date,
        )
        self.client.force_authenticate(user)
        resp = self.client.patch(
            reverse("connection-detail", args=[connection.id]),
            {"no_contact_threshold": None},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertFalse(
            Notification.objects.filter(
                user=user, type=Notification.NO_CONTACT, person=contact
            ).exists()
        )

    def test_counts_from_creation_when_nothing_is_logged(self):
        user, person = create_user_with_person("owner@example.com")
        contact = Person.objects.create(owner=person, first_name="Sam")
        connection = Connection.objects.create(
            owner=person, target=contact, status=Connection.ACCEPTED, no_contact_threshold=30
        )
        refresh_notifications_for_user(user)
        self.assertFalse(user.notifications.exists())

        Connection.objects.filter(pk=connection.pk).update(created_at=timezone.now() - timedelta(days=40))
        refresh_notifications_for_user(user)
        reminder = user.notifications.get()

        self.client.force_authenticate(user)
        self.client.patch(reverse("connection-detail", args=[connection.id]), {"notes": "Hi", "no_contact_threshold": 30}, format="json")
        self.assertEqual(user.notifications.get(), reminder)
        [shown] = self.client.get(reverse("dashboard")).data["notifications"]
        self.assertEqual(shown["daysSince"], 40)


class ManualContactDeleteRegressionTests(APITestCase):
    def test_delete_manual_contact_removes_person(self):
        user, person = create_user_with_person("owner@example.com")
        self.client.force_authenticate(user)
        resp = self.client.post(
            reverse("connection-list"),
            {"first_name": "Manual", "email": "m@manual.com"},
            format="json",
        )
        conn_id = resp.data["id"]
        manual_id = resp.data["target"]["id"]
        ev = Event.objects.create(
            user=user, start_date=date.today(), type=Event.GENERAL, title="Dinner"
        )
        ev.people.add(manual_id)

        del_resp = self.client.delete(reverse("connection-detail", args=[conn_id]))
        self.assertEqual(del_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Person.objects.filter(id=manual_id).exists())
        ev.refresh_from_db()
        self.assertEqual(list(ev.people.values_list("id", flat=True)), [])


class TagValidationRegressionTests(APITestCase):
    def setUp(self):
        self.user, self.person = create_user_with_person("tagger@example.com")
        self.client.force_authenticate(self.user)
        self.url = reverse("tag-list")

    def test_51_char_tag_returns_400(self):
        resp = self.client.post(
            self.url, {"name": "a" * 51, "color": "#ff0000"}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_blank_tag_name_returns_400(self):
        resp = self.client.post(
            self.url, {"name": "   ", "color": "#ff0000"}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Tag.objects.filter(owner=self.person).count(), 0)


class ConnectionCreateRaceTests(APITestCase):
    def setUp(self):
        self.alice_user, self.alice = create_user_with_person("alice-race@example.com")
        self.bob_user, self.bob = create_user_with_person("bob-race@example.com")
        self.existing = Connection.objects.create(
            owner=self.alice,
            target=self.bob,
            status=Connection.PENDING,
        )

    def test_lost_create_race_returns_the_existing_connection(self):
        serializer = ConnectionSerializer(
            data={"target_person_id": self.bob.id},
            context={"request": SimpleNamespace(user=self.alice_user)},
        )
        self.assertTrue(serializer.is_valid(), serializer.errors)
        with mock.patch(
            "accounts.serializers.Connection.objects.get_or_create",
            side_effect=IntegrityError("duplicate"),
        ):
            connection = serializer.save()
        self.assertEqual(connection.id, self.existing.id)
        self.assertEqual(connection.status, Connection.PENDING)
        self.assertEqual(Connection.objects.filter(owner=self.alice, target=self.bob).count(), 1)


class EventListWindowTests(APITestCase):
    def setUp(self):
        self.user, self.person = create_user_with_person("events-window@example.com")
        self.client.force_authenticate(user=self.user)
        today = today_for_person(self.person)
        Event.objects.create(
            user=self.user,
            start_date=today,
            end_date=today,
            type="general",
            title="Today",
        )
        Event.objects.create(
            user=self.user,
            start_date=today - timedelta(days=3),
            end_date=today - timedelta(days=2),
            type="general",
            title="Past",
        )

    def test_when_splits_upcoming_and_past(self):
        url = reverse("event-list")
        upcoming = self.client.get(url, {"when": "upcoming"})
        past = self.client.get(url, {"when": "past"})
        self.assertEqual({event["title"] for event in upcoming.data}, {"Today"})
        self.assertEqual({event["title"] for event in past.data}, {"Past"})
        self.assertEqual(
            {event["title"] for event in self.client.get(url).data},
            {"Today", "Past"},
        )


class SeedCommandGuardTests(SimpleTestCase):
    @override_settings(
        DATABASES={
            "default": {
                "ENGINE": "django.db.backends.postgresql",
                "NAME": "prod",
            }
        }
    )
    def test_seed_sample_data_refuses_non_sqlite(self):
        with self.assertRaises(CommandError):
            call_command("seed_sample_data")

    @override_settings(
        DATABASES={
            "default": {
                "ENGINE": "django.db.backends.postgresql",
                "NAME": "prod",
            }
        }
    )
    def test_reset_db_refuses_non_sqlite(self):
        with self.assertRaises(CommandError):
            call_command("reset_db")