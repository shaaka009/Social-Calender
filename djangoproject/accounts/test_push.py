"""Birthday reminders and push notifications."""

import json
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from io import BytesIO, StringIO
from unittest import mock
from urllib.error import HTTPError
from zoneinfo import ZoneInfo

from django.core.management import call_command
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.throttling import SimpleRateThrottle
from rest_framework_simplejwt.tokens import RefreshToken

from . import push
from .management.commands.export_user_data import export_user_data
from .management.commands.generate_no_contact_notifications import refresh_notifications_for_user
from .models import Connection, Event, EventInvite, Notification, Person, PushDevice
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
