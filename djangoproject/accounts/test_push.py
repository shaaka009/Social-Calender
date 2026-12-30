"""Birthday reminders and push notifications."""

from contextlib import contextmanager
from datetime import date, datetime, timedelta
from io import StringIO
from unittest import mock
from zoneinfo import ZoneInfo

from django.core.management import call_command
from django.urls import reverse
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from .management.commands.export_user_data import export_user_data
from .management.commands.generate_no_contact_notifications import refresh_notifications_for_user
from .models import Connection, Notification, Person, PushDevice
from .test_safety import PairTestCase
from .views import _revoke_all_refresh_tokens

TOKEN = "ExponentPushToken[abc-123]"


@contextmanager
def clock(year, month, day, hour=12):
    fixed = datetime(year, month, day, hour, 15, tzinfo=ZoneInfo("UTC"))
    with mock.patch("accounts.dates.datetime") as dt:
        dt.now.side_effect = lambda tz: fixed.astimezone(tz)
        yield


def run_cron():
    call_command("generate_no_contact_notifications", stdout=StringIO())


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


class PushDeviceTests(PairTestCase):
    def register(self, token=TOKEN, **headers):
        return self.client.post(reverse("push_devices"), {"token": token}, format="json", **headers)

    def test_register_validates_records_timezone_and_moves_token(self):
        for bad in ("", "abc", "ExponentPushToken[]", f"{TOKEN}x", ["x"]):
            self.assertEqual(self.register(bad).status_code, 400)
        self.assertEqual(self.register(HTTP_X_CLIENT_TIMEZONE="Asia/Tokyo").status_code, 204)
        self.alice_user.account.refresh_from_db()
        self.assertEqual(self.alice_user.account.timezone, "Asia/Tokyo")
        self.assertEqual(export_user_data(self.alice_user)["push_devices"][0]["token"], TOKEN)

        self.client.force_authenticate(self.bob_user)
        self.register()
        self.assertEqual(PushDevice.objects.get().user, self.bob_user)

    def test_keeps_the_five_newest_devices(self):
        for i in range(6):
            self.register(f"ExponentPushToken[{i}]")
        self.assertEqual(PushDevice.objects.count(), 5)
        self.assertFalse(PushDevice.objects.filter(token="ExponentPushToken[0]").exists())

    def test_signout_removes_only_the_callers_device(self):
        self.register()

        def signout(refresh):
            self.client.post(reverse("signout"), {"refresh": str(refresh), "push_token": TOKEN}, format="json")

        signout("garbage")
        signout(RefreshToken.for_user(self.bob_user))
        self.assertTrue(PushDevice.objects.exists())
        signout(RefreshToken.for_user(self.alice_user))
        self.assertFalse(PushDevice.objects.exists())

    def test_revoking_sessions_and_expiry_remove_devices(self):
        self.register()
        _revoke_all_refresh_tokens(self.alice_user)
        self.assertFalse(PushDevice.objects.exists())

        self.register()
        PushDevice.objects.create(
            user=self.bob_user, token="ExponentPushToken[old]", last_seen=timezone.now() - timedelta(days=91)
        )
        run_cron()
        self.assertEqual(PushDevice.objects.get().token, TOKEN)
