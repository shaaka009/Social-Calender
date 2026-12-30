"""Birthday reminders and push notifications."""

from contextlib import contextmanager
from datetime import date, datetime
from unittest import mock
from zoneinfo import ZoneInfo

from django.urls import reverse

from .management.commands.generate_no_contact_notifications import refresh_notifications_for_user
from .models import Connection, Notification, Person
from .test_safety import PairTestCase


@contextmanager
def clock(year, month, day, hour=12):
    fixed = datetime(year, month, day, hour, 15, tzinfo=ZoneInfo("UTC"))
    with mock.patch("accounts.dates.datetime") as dt:
        dt.now.side_effect = lambda tz: fixed.astimezone(tz)
        yield


class BirthdayReminderTests(PairTestCase):
    def setUp(self):
        super().setUp()
        Person.objects.update(birthday=date(1992, 2, 29))

    def test_reminds_on_the_day_only(self):
        self.connect()
        self.alice.refresh_from_db()
        with clock(2027, 2, 28):
            refresh_notifications_for_user(self.alice_user)
            refresh_notifications_for_user(self.alice_user)
            [shown] = self.client.get(reverse("dashboard")).data["notifications"]
        self.assertEqual((shown["type"], shown["message"], shown["date"]), ("BIRTHDAY", "It's Bob's birthday today", "2027-02-28"))
        self.assertEqual(shown["connection_id"], Connection.objects.get(owner=self.alice).id)

        with clock(2027, 3, 1):
            refresh_notifications_for_user(self.alice_user)
        self.assertFalse(Notification.objects.exists())

    def test_hidden_birthdays_get_no_reminder(self):
        Connection.objects.create(owner=self.alice, target=self.bob, status=Connection.ACCEPTED)
        with clock(2027, 2, 28):
            refresh_notifications_for_user(self.alice_user)
            self.assertFalse(Notification.objects.exists())

            reverse_side = Connection.objects.create(owner=self.bob, target=self.alice, status=Connection.ACCEPTED)
            refresh_notifications_for_user(self.alice_user)
            self.assertTrue(Notification.objects.exists())
            reverse_side.delete()
            refresh_notifications_for_user(self.alice_user)
        self.assertFalse(Notification.objects.exists())
