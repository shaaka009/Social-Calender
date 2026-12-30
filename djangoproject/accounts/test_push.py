"""Birthday reminders and push notifications."""

import json
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from importlib import import_module
from io import BytesIO, StringIO
from unittest import mock
from urllib.error import HTTPError
from zoneinfo import ZoneInfo

from django.apps import apps
from django.core.management import call_command
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.throttling import SimpleRateThrottle
from rest_framework_simplejwt.tokens import RefreshToken

from . import push
from .management.commands.export_user_data import export_user_data
from .management.commands.generate_no_contact_notifications import refresh_notifications_for_user
from .models import Account, Connection, Event, EventInvite, Notification, Person, PushDevice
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


def http_error(status, code, details=None):
    body = {"errors": [{"code": code, "message": f"bad {TOKEN}", "details": details}]}
    return HTTPError(push.API, status, "error", {}, BytesIO(json.dumps(body).encode()))


def ticket_error(code):
    return {"status": "error", "message": f"bad {TOKEN}", "details": {"error": code}}


@override_settings(EXPO_ACCESS_TOKEN="secret")
class PushTestCase(PairTestCase):
    """Fakes Expo. Bob has one device."""

    def setUp(self):
        super().setUp()
        self.device = PushDevice.objects.create(user=self.bob_user, token=TOKEN)
        self.sent = []
        self.tickets = {}
        self.receipts = {}
        patcher = mock.patch("accounts.push.urlopen", side_effect=self.fake_expo)
        self.urlopen = patcher.start()
        self.addCleanup(patcher.stop)
        for target, fake in (
            ("accounts.push.threading.Thread", lambda target, args, daemon: mock.Mock(start=lambda: target(*args))),
            ("accounts.push.connections.close_all", lambda: None),
        ):
            patcher = mock.patch(target, fake)
            patcher.start()
            self.addCleanup(patcher.stop)

    def post(self, url, **body):
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.post(url, body, format="json")

    def fake_expo(self, request, timeout):
        self.assertEqual(request.get_header("Authorization"), "Bearer secret")
        body = json.loads(request.data)
        if request.full_url.endswith("getReceipts"):
            data = self.receipts
        else:
            self.sent += body
            data = [self.tickets.get(m["to"], {"status": "ok", "id": f"r{len(self.sent)}-{i}"}) for i, m in enumerate(body)]
        return BytesIO(json.dumps({"data": data}).encode())


class PushSenderTests(PushTestCase):
    def send(self):
        return push.send({self.bob_user.id: {"body": "Hi"}})

    def test_off_without_access_token(self):
        with override_settings(EXPO_ACCESS_TOKEN=""):
            self.assertEqual(self.send(), set())
        self.urlopen.assert_not_called()

    def test_sends_in_batches_and_skips_expired_devices(self):
        PushDevice.objects.bulk_create(PushDevice(user=self.bob_user, token=f"t{i}") for i in range(100))
        PushDevice.objects.create(user=self.bob_user, token="old", last_seen=timezone.now() - timedelta(days=91))
        self.assertEqual(self.send(), set())
        self.assertEqual((self.urlopen.call_count, len(self.sent)), (2, 101))
        self.assertFalse(PushDevice.objects.filter(receipt_id="").exclude(token="old").exists())

    def test_receipts_drop_dead_devices_and_log_only_codes(self):
        other = PushDevice.objects.create(user=self.bob_user, token="other")
        self.send()
        self.device.refresh_from_db()
        other.refresh_from_db()
        self.receipts = {
            self.device.receipt_id: ticket_error("DeviceNotRegistered"),
            other.receipt_id: ticket_error("InvalidCredentials"),
        }
        with self.assertLogs("accounts.push") as logs:
            run_cron()
        self.assertIn("InvalidCredentials", logs.output[0])
        self.assertNotIn(TOKEN, logs.output[0])
        self.assertEqual(PushDevice.objects.get().receipt_id, "")

    def test_ticket_errors_and_outages(self):
        self.urlopen.side_effect = http_error(401, "UNAUTHORIZED")
        with self.assertLogs("accounts.push") as logs:
            self.assertEqual(self.send(), {self.bob_user.id})
        self.assertEqual(logs.output, ["ERROR:accounts.push:Push send failed: UNAUTHORIZED"])
        self.urlopen.side_effect = TimeoutError
        with self.assertLogs("accounts.push"):
            self.assertEqual(self.send(), {self.bob_user.id})

        self.urlopen.side_effect = self.fake_expo
        self.tickets[TOKEN] = ticket_error("DeviceNotRegistered")
        self.assertEqual(self.send(), set())
        self.assertFalse(PushDevice.objects.exists())

    def test_drops_tokens_from_other_expo_projects(self):
        PushDevice.objects.create(user=self.bob_user, token="foreign")
        self.urlopen.side_effect = [
            http_error(400, "PUSH_TOO_MANY_EXPERIENCE_IDS", {push.EXPO_PROJECT: [TOKEN], "@x/y": ["foreign"]}),
            BytesIO(b'{"data": [{"status": "ok", "id": "r1"}]}'),
        ]
        with self.assertLogs("accounts.push"):
            self.assertEqual(self.send(), set())
        self.assertEqual(json.loads(self.urlopen.call_args.args[0].data)[0]["to"], TOKEN)
        self.assertEqual(PushDevice.objects.get().receipt_id, "r1")


class SocialPushTests(PushTestCase):
    def invite(self):
        self.connect()
        self.event = Event.objects.create(
            user=self.alice_user, title="Secret party", notes="Secret note", guest_note="Secret guest",
            start_date=date(2027, 1, 1),
        )
        self.event.people.add(self.bob)
        return self.post(reverse("event-invite", args=[self.event.id]), person_id=self.bob.id)

    def request(self):
        return self.post(reverse("connection-list"), target_person_id=self.bob.id)

    def test_invite_pushes_first_name_only(self):
        self.assertEqual(self.invite().status_code, 201)
        self.assertEqual(self.sent, [{
            "to": TOKEN, "sound": "default", "body": "Alice invited you to an event",
            "data": {"type": "EVENT_INVITE", "event": self.event.id},
        }])

    def test_failed_send_leaves_the_invite(self):
        self.urlopen.side_effect = OSError
        with self.assertLogs("accounts.push"):
            self.assertEqual(self.invite().status_code, 201)
        self.assertTrue(EventInvite.objects.exists())

    def test_only_new_connection_requests_push(self):
        self.request()
        self.request()
        Connection.objects.update(status=Connection.DECLINED)
        self.request()
        self.assertEqual([m["body"] for m in self.sent], ["You have a new connection request"])
        self.assertEqual(self.sent[0]["data"], {"type": "CONNECTION_REQUEST"})

    def test_connection_requests_are_rate_limited(self):
        with mock.patch.dict(SimpleRateThrottle.THROTTLE_RATES, {"connection_request": "1/hour"}):
            self.assertEqual(self.request().status_code, 201)
            self.assertEqual(self.request().status_code, 429)
            self.assertEqual(self.post(reverse("connection-list"), first_name="Manual").status_code, 201)


class ReminderPushTests(PushTestCase):
    """Bob is in New York (UTC-5) on January 10, 2027."""

    today = date(2027, 1, 10)

    def setUp(self):
        super().setUp()
        Account.objects.filter(user=self.bob_user).update(timezone="America/New_York")

    def run_at(self, utc_hour=14):
        with clock(2027, 1, 10, utc_hour):
            run_cron()
        return [m["body"] for m in self.sent]

    def event(self, days=1, user=None):
        return Event.objects.create(
            user=user or self.bob_user, title="Secret party", notes="Secret note",
            start_date=self.today + timedelta(days=days),
        )

    def test_sends_once_from_9am_local_and_expires_at_midnight(self):
        event = self.event()
        self.event(days=2)
        self.assertEqual(self.run_at(13), [])
        self.assertEqual(self.run_at(14), ["You have an event tomorrow"])
        self.assertEqual(len(self.run_at(15)), 1)
        midnight = datetime(2027, 1, 11, tzinfo=ZoneInfo("America/New_York"))
        self.assertEqual(self.sent[0]["expiration"], midnight.timestamp())
        self.assertEqual(self.sent[0]["data"], {"type": "UPCOMING_EVENT", "event": event.id})
        self.assertNotIn("Secret", json.dumps(self.sent))

    def test_each_user_follows_their_own_zone(self):
        Account.objects.filter(user=self.alice_user).update(timezone="Europe/London")
        PushDevice.objects.create(user=self.alice_user, token="alice")
        self.event(days=0)
        self.event(days=0, user=self.alice_user)
        self.assertEqual(self.run_at(13), ["You have an event today"])
        self.assertEqual(self.sent[0]["to"], "alice")

    def test_nothing_after_9pm(self):
        self.event()
        with clock(2027, 1, 11, 2):
            run_cron()
        self.assertEqual(self.sent, [])

    def test_uses_the_edited_event_date(self):
        event = self.event(days=5)
        self.run_at()
        Event.objects.filter(pk=event.pk).update(start_date=self.today)
        self.assertEqual(self.run_at(), ["You have an event today"])

    def test_contact_reminders_use_first_names_and_group(self):
        self.connect()
        Person.objects.filter(pk=self.alice.pk).update(birthday=date(1990, 1, 10))
        Connection.objects.filter(owner=self.bob).update(nickname="Secret", notes="Secret")
        self.assertEqual(self.run_at(), ["It's Alice's birthday today"])
        connection = Connection.objects.get(owner=self.bob)
        self.assertEqual(self.sent[0]["data"], {"type": "BIRTHDAY", "connection_id": connection.id})

        Connection.objects.filter(pk=connection.pk).update(last_contact_date=date(2026, 1, 1), no_contact_threshold=30)
        self.assertEqual(self.run_at()[1], "It's been a while since you talked to Alice")

        self.event()
        self.event()
        self.assertEqual(self.run_at()[2], "You have 2 reminders")
        self.assertEqual(self.sent[2]["data"], {"type": "REMINDERS"})
        self.assertNotIn("Secret", json.dumps(self.sent))

    def test_missing_first_name_is_generic(self):
        contact = Person.objects.create(owner=self.bob, email="x@example.com", birthday=date(1990, 1, 10))
        Connection.objects.create(owner=self.bob, target=contact, status=Connection.ACCEPTED)
        self.assertEqual(self.run_at(), ["One of your contacts has a birthday today"])

    def test_skips_suspended_people(self):
        self.connect()
        EventInvite.objects.create(event=self.event(user=self.alice_user), invitee=self.bob, status="accepted")
        Connection.objects.filter(owner=self.bob).update(last_contact_date=date(2026, 1, 1), no_contact_threshold=30)
        self.run_at(13)
        Account.objects.filter(user=self.alice_user).update(suspended=True)
        self.assertEqual(self.run_at(), [])

    def test_outage_retries_and_no_device_counts_as_handled(self):
        self.event()
        self.urlopen.side_effect = OSError
        with self.assertLogs("accounts.push"):
            self.run_at()
        self.assertFalse(Notification.objects.get().pushed)
        self.urlopen.side_effect = self.fake_expo
        self.assertEqual(len(self.run_at(15)), 1)

        self.device.delete()
        self.event()
        self.run_at(16)
        self.assertFalse(Notification.objects.filter(pushed=False).exists())

    def test_migration_marks_existing_no_contact_alerts(self):
        for kind in (Notification.NO_CONTACT, Notification.UPCOMING_EVENT):
            Notification.objects.create(user=self.bob_user, type=kind, message="x")
        import_module("accounts.migrations.0040_notification_pushed").mark_existing_no_contact(apps, None)
        self.assertEqual(Notification.objects.get(pushed=True).type, Notification.NO_CONTACT)


class PreferenceTests(PushTestCase):
    def test_defaults_on_and_saves_through_profile(self):
        url = reverse("user_profile")
        data = self.client.get(url).data
        self.assertEqual((data["push_reminders"], data["push_invites"]), (True, True))
        self.assertFalse(self.client.patch(url, {"push_reminders": False}, format="json").data["push_reminders"])
        self.client.patch(url, {"phone": "555"}, format="multipart")
        self.alice_user.account.refresh_from_db()
        exported = export_user_data(self.alice_user)["profile"]
        self.assertEqual((exported["push_reminders"], exported["push_invites"]), (False, True))

    def test_muted_categories_stay_quiet(self):
        Account.objects.filter(user=self.bob_user).update(push_reminders=False, push_invites=False)
        self.post(reverse("connection-list"), target_person_id=self.bob.id)
        Event.objects.create(user=self.bob_user, title="Lunch", start_date=date(2027, 1, 10))
        with clock(2027, 1, 10):
            run_cron()
        self.assertEqual(self.sent, [])
        self.assertTrue(Notification.objects.get(user=self.bob_user).pushed)
