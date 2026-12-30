"""Event invites: who can be invited and what guests see."""

from unittest import mock

from django.urls import reverse
from django.utils import timezone
from rest_framework.throttling import SimpleRateThrottle

from .management.commands.generate_no_contact_notifications import refresh_notifications_for_user
from .models import Connection, Event, EventInvite, Notification, Person, Report, Tag
from .test_safety import PairTestCase


class EventInviteTestCase(PairTestCase):
    def setUp(self):
        super().setUp()
        self.connect()
        self.event = Event.objects.create(
            user=self.alice_user, title="Dinner", start_date=timezone.localdate(),
            notes="alice secret", guest_note="Bring dessert",
        )
        self.event.people.add(self.bob)
        self.event.tags.add(Tag.objects.create(owner=self.alice, name="secret tag"))
        self.url = reverse("event-detail", args=[self.event.id])

    def act(self, name, **body):
        return self.client.post(f"{self.url}{name}/", body, format="json")

    def invite(self, person=None):
        return self.act("invite", person_id=(person or self.bob).id)

    def accept(self):
        self.invite()
        self.client.force_authenticate(self.bob_user)
        return self.act("accept")


class EventInviteTests(EventInviteTestCase):
    def test_guest_sees_only_shared_fields_and_cannot_edit(self):
        resp = self.invite()
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(resp.data["invites"], [{"person_id": self.bob.id, "status": "pending"}])
        self.assertEqual(resp.data["notes"], "alice secret")

        self.client.force_authenticate(self.bob_user)
        data = self.client.get(self.url).data
        self.assertEqual((data["title"], data["guest_note"], data["invite_status"]), ("Dinner", "Bring dessert", "pending"))
        self.assertEqual(data["host"]["id"], self.alice.id)
        self.assertEqual((data["notes"], data["people"], data["tags"]), ("", [], []))
        self.assertNotIn("secret", str(data))
        self.assertEqual(self.client.patch(self.url, {"title": "Mine"}, format="json").status_code, 404)
        self.assertEqual(self.invite().status_code, 404)

        self.assertEqual(self.act("accept").data["invite_status"], "accepted")
        self.assertEqual(self.act("decline").status_code, 400)

    def test_decline_sticks(self):
        self.invite()
        self.client.force_authenticate(self.bob_user)
        self.assertEqual(self.act("decline").status_code, 204)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.client.force_authenticate(self.alice_user)
        self.assertEqual(self.invite().status_code, 400)
        self.assertEqual(EventInvite.objects.get().status, EventInvite.DECLINED)

    def test_only_mutual_connections_on_the_event_can_be_invited(self):
        manual = Person.objects.create(owner=self.alice, first_name="Manual")
        Connection.objects.create(owner=self.alice, target=manual, status=Connection.ACCEPTED)
        self.event.people.add(manual, self.alice)
        for person_id in (manual.id, self.alice.id, None, "x"):
            self.assertEqual(self.act("invite", person_id=person_id).status_code, 400)
        self.event.people.remove(self.bob)
        self.assertEqual(self.invite().status_code, 400)
        self.event.people.add(self.bob)
        Connection.objects.filter(owner=self.bob).delete()
        self.assertEqual(self.invite().status_code, 400)
        self.assertFalse(EventInvite.objects.exists())

    def test_text_guests_see_is_filtered(self):
        resp = self.client.patch(self.url, {"guest_note": "kill yourself"}, format="json")
        self.assertIn("guest_note", resp.data)
        resp = self.client.patch(self.url, {"title": "kill yourself"}, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(self.invite().status_code, 400)
        self.client.patch(self.url, {"title": "Dinner"}, format="json")
        self.invite()
        resp = self.client.patch(self.url, {"title": "kill yourself"}, format="json")
        self.assertIn("title", resp.data)

    def test_invites_are_rate_limited(self):
        with mock.patch.dict(SimpleRateThrottle.THROTTLE_RATES, {"event_invite": "1/hour"}):
            self.assertEqual(self.invite().status_code, 201)
            self.assertEqual(self.invite().status_code, 429)
            self.assertEqual(self.client.get(self.url).status_code, 200)


class SharedEventTests(EventInviteTestCase):
    def listed(self):
        dashboard = self.client.get(reverse("dashboard")).data["events"]
        return self.client.get(reverse("event-list")).data, dashboard

    def test_accepted_events_join_lists_and_reminders_until_the_guest_leaves(self):
        self.invite()
        self.client.force_authenticate(self.bob_user)
        refresh_notifications_for_user(self.bob_user)
        self.assertEqual(self.listed(), ([], []))
        self.assertFalse(self.bob_user.notifications.filter(type=Notification.UPCOMING_EVENT).exists())

        self.act("accept")
        refresh_notifications_for_user(self.bob_user)
        for events in self.listed():
            self.assertEqual([(e["id"], e["invite_status"]) for e in events], [(self.event.id, "accepted")])
            self.assertNotIn("secret", str(events))
        self.assertTrue(self.bob_user.notifications.filter(type=Notification.UPCOMING_EVENT).exists())

        self.assertEqual(self.client.delete(self.url).status_code, 204)
        self.assertEqual(self.listed(), ([], []))
        self.assertFalse(self.bob_user.notifications.exists())
        self.assertEqual(EventInvite.objects.get().status, EventInvite.DECLINED)
        self.assertTrue(Event.objects.filter(pk=self.event.pk).exists())

    def test_suspending_the_host_hides_their_events_from_guests(self):
        self.accept()
        self.alice_user.account.suspended = True
        self.alice_user.account.save()
        self.assertEqual(self.listed(), ([], []))
        self.assertEqual(self.client.get(self.url).status_code, 404)
