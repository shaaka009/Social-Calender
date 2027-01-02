"""Event invites: who can be invited and what guests see."""

from importlib import import_module
from unittest import mock

from django.apps import apps
from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.throttling import SimpleRateThrottle

from .management.commands.generate_no_contact_notifications import refresh_notifications_for_user
from .models import Account, Block, Connection, Event, EventInvite, Notification, Person, Report, Tag
from .test_main import create_user_with_person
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
        Person.objects.filter(pk=self.alice.pk).update(profile_picture="host.jpg")
        resp = self.invite()
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(resp.data["invites"], [{"person_id": self.bob.id, "status": "pending"}])
        self.assertEqual(resp.data["notes"], "alice secret")

        self.client.force_authenticate(self.bob_user)
        data = self.client.get(self.url).data
        self.assertEqual((data["title"], data["guest_note"], data["invite_status"]), ("Dinner", "Bring dessert", "pending"))
        self.assertEqual(data["host"]["id"], self.alice.id)
        self.assertEqual(set(data["host"]), {"id", "first_name", "last_name", "profile_picture_url"})
        self.assertIn("host", data["host"]["profile_picture_url"])
        self.assertEqual((data["notes"], data["people"], data["tags"], data["guests"]), ("", [], [], []))
        self.assertNotIn("secret", str(data))
        self.assertEqual(self.client.patch(self.url, {"title": "Mine"}, format="json").status_code, 404)
        self.assertEqual(self.invite().status_code, 404)

        self.assertEqual(self.act("accept").data["invite_status"], "accepted")
        self.assertEqual(self.act("decline").status_code, 400)

    def test_accept_defaults_the_guest_tag_from_the_host_contact(self):
        fam = Tag.objects.create(owner=self.bob, name="Fam")
        college = Tag.objects.create(owner=self.bob, name="College")
        connection = Connection.objects.get(owner=self.bob, target=self.alice)
        connection.tags.add(fam, college)
        self.invite()
        self.client.force_authenticate(self.bob_user)
        accepted = self.act("accept")
        self.assertEqual(accepted.status_code, 200, accepted.data)
        self.assertEqual([tag["name"] for tag in accepted.data["tags"]], ["College"])
        self.assertNotIn("secret tag", str(accepted.data))

        other = Tag.objects.create(owner=self.bob, name="Work")
        changed = self.client.patch(self.url, {"tag_ids": [other.id]}, format="json")
        self.assertEqual(changed.status_code, 200, changed.data)
        self.assertEqual([tag["name"] for tag in changed.data["tags"]], ["Work"])
        self.assertEqual(self.client.patch(self.url, {"title": "Mine"}, format="json").status_code, 403)
        self.client.force_authenticate(self.alice_user)
        self.assertEqual([tag.name for tag in self.event.tags.all()], ["secret tag"])

    def test_accept_tags_from_visible_contacts_and_keeps_chosen_tags(self):
        carol_user, carol = create_user_with_person("carol@example.com")
        erin_user, erin = create_user_with_person("erin@example.com")
        dave_user, dave = create_user_with_person("dave@example.com")
        for person in (carol, erin, dave):
            Connection.objects.create(owner=self.alice, target=person, status=Connection.ACCEPTED)
            Connection.objects.create(owner=person, target=self.alice, status=Connection.ACCEPTED)
        Connection.objects.create(owner=self.bob, target=carol, status=Connection.ACCEPTED)
        Connection.objects.create(owner=carol, target=self.bob, status=Connection.ACCEPTED)
        Connection.objects.create(owner=self.bob, target=erin, status=Connection.ACCEPTED)
        Connection.objects.create(owner=erin, target=self.bob, status=Connection.ACCEPTED)
        Connection.objects.get(owner=self.bob, target=self.alice).tags.add(
            Tag.objects.create(owner=self.bob, name="Fam")
        )
        Connection.objects.get(owner=self.bob, target=carol).tags.add(
            Tag.objects.create(owner=self.bob, name="College")
        )
        Connection.objects.get(owner=self.bob, target=erin).tags.add(
            Tag.objects.create(owner=self.bob, name="Work")
        )
        self.event.people.add(carol, erin, dave)
        self.invite(carol)
        self.client.force_authenticate(carol_user)
        self.assertEqual(self.act("accept").status_code, 200)
        self.client.force_authenticate(self.alice_user)
        self.invite(dave)
        self.client.force_authenticate(dave_user)
        self.assertEqual(self.act("accept").status_code, 200)
        self.client.force_authenticate(self.alice_user)
        self.invite(erin)
        self.invite()
        self.client.force_authenticate(self.bob_user)
        accepted = self.act("accept")
        self.assertEqual(accepted.status_code, 200, accepted.data)
        # Host Fam and accepted contact Carol College tie; Work is still pending, Dave is not a contact.
        self.assertEqual([tag["name"] for tag in accepted.data["tags"]], ["College"])

        work = Tag.objects.get(owner=self.bob, name="Work")
        other = Event.objects.create(user=self.alice_user, title="Lunch", start_date=timezone.localdate())
        other.people.add(self.bob)
        other_url = reverse("event-detail", args=[other.id])
        self.client.force_authenticate(self.alice_user)
        self.assertEqual(self.client.post(f"{other_url}invite/", {"person_id": self.bob.id}, format="json").status_code, 201)
        pending = EventInvite.objects.get(event=other, invitee=self.bob)
        pending.tags.add(work)
        self.client.force_authenticate(self.bob_user)
        kept = self.client.post(f"{other_url}accept/", {}, format="json")
        self.assertEqual([tag["name"] for tag in kept.data["tags"]], ["Work"])

    def test_creating_an_event_invites_selected_connections(self):
        manual = Person.objects.create(owner=self.alice, first_name="Manual")
        Connection.objects.create(owner=self.alice, target=manual, status=Connection.ACCEPTED)
        resp = self.client.post(reverse("event-list"), {
            "title": "Picnic",
            "start_date": timezone.localdate().isoformat(),
            "people_ids": [self.bob.id, manual.id],
        }, format="json")
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(resp.data["invites"], [{"person_id": self.bob.id, "status": "pending"}])
        self.client.force_authenticate(self.bob_user)
        invited = self.client.get(reverse("event-detail", args=[resp.data["id"]]))
        self.assertEqual(invited.data["invite_status"], "pending")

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

    def test_accepted_guests_see_only_each_others_names_and_photos(self):
        def add(name, status=None):
            _, person = create_user_with_person(f"{name}@example.com", phone="555-0100")
            self.event.people.add(person)
            if status:
                EventInvite.objects.create(event=self.event, invitee=person, status=status)
            return person

        carol = add("carol", EventInvite.ACCEPTED)
        add("pending", EventInvite.PENDING)
        add("declined", EventInvite.DECLINED)
        add("uninvited")
        self.event.people.add(Person.objects.create(owner=self.alice, first_name="Manual"))

        self.invite()
        self.client.force_authenticate(self.bob_user)
        self.assertEqual(self.client.get(self.url).data["guests"], [])

        expected = [{"id": carol.id, "first_name": "Carol", "last_name": "Test", "profile_picture_url": None}]
        self.assertEqual(self.act("accept").data["guests"], expected)
        for events in self.listed():
            self.assertEqual((events[0]["guests"], events[0]["people"]), (expected, []))

        for blocker, blocked in ((self.bob, carol), (carol, self.bob)):
            block = Block.objects.create(blocker=blocker, blocked=blocked)
            self.assertEqual(self.client.get(self.url).data["guests"], [])
            block.delete()
        Account.objects.filter(person=carol).update(suspended=True)
        self.assertEqual(self.client.get(self.url).data["guests"], [])

    def test_suspending_the_host_hides_their_events_from_guests(self):
        self.accept()
        self.alice_user.account.suspended = True
        self.alice_user.account.save()
        self.assertEqual(self.listed(), ([], []))
        self.assertEqual(self.client.get(self.url).status_code, 404)


class InviteLifecycleTests(EventInviteTestCase):
    def bob_notifications(self):
        self.client.force_authenticate(self.bob_user)
        data = self.client.get(reverse("dashboard")).data["notifications"]
        self.client.force_authenticate(self.alice_user)
        return data

    def assert_cleared(self):
        self.assertFalse(EventInvite.objects.exists())
        self.assertFalse(self.bob_user.notifications.exists())

    def test_invites_come_before_the_capped_reminders_until_answered(self):
        self.invite()
        self.client.patch(self.url, {"title": "Brunch"}, format="json")
        Notification.objects.bulk_create(
            Notification(user=self.bob_user, type=Notification.NO_CONTACT, message="hi") for _ in range(11)
        )
        notifications = self.bob_notifications()
        self.assertEqual(len(notifications), 11)
        self.assertEqual(notifications[0]["event"], self.event.id)
        self.assertEqual(notifications[0]["message"], "Alice invited you to Brunch")
        self.assertEqual(notifications[0]["event_title"], "Brunch")

        self.alice_user.account.suspended = True
        self.alice_user.account.save()
        self.assertNotIn(Notification.EVENT_INVITE, [n["type"] for n in self.bob_notifications()])
        self.alice_user.account.suspended = False
        self.alice_user.account.save()

        self.client.force_authenticate(self.bob_user)
        self.act("accept")
        self.assertFalse(self.bob_user.notifications.filter(type=Notification.EVENT_INVITE).exists())

    def test_removing_disconnecting_and_blocking_drop_invites(self):
        self.event.people.add(self.alice)
        self.accept()
        refresh_notifications_for_user(self.bob_user)
        self.client.force_authenticate(self.alice_user)
        resp = self.client.patch(self.url, {"people_ids": []}, format="json")
        self.assertEqual(resp.data["invites"], [])
        self.assert_cleared()

        self.event.people.add(self.bob, self.alice)
        self.invite()
        connection = Connection.objects.get(owner=self.alice)
        self.client.delete(reverse("connection-detail", args=[connection.id]))
        self.assert_cleared()
        self.assertEqual(list(self.event.people.all()), [self.alice])

        self.connect()
        self.event.people.add(self.bob)
        self.invite()
        self.client.force_authenticate(self.bob_user)
        self.block(self.alice)
        self.assert_cleared()
        self.assertEqual(list(self.event.people.all()), [self.alice])

    def test_disconnect_and_block_clear_the_other_persons_events(self):
        bobs_event = Event.objects.create(user=self.bob_user, title="Lunch", start_date=timezone.localdate())
        bobs_event.people.add(self.alice, self.bob)
        connection = Connection.objects.get(owner=self.alice)
        self.client.delete(reverse("connection-detail", args=[connection.id]))
        self.assertEqual(list(bobs_event.people.all()), [self.bob])

        self.connect()
        bobs_event.people.add(self.alice)
        self.block(self.bob)
        self.assertEqual(list(bobs_event.people.all()), [self.bob])

    def test_migration_removes_only_disconnected_app_users(self):
        migration = import_module("accounts.migrations.0037_remove_disconnected_event_people")
        _, gone = create_user_with_person("gone@example.com")
        _, pending = create_user_with_person("pending@example.com")
        Connection.objects.create(owner=self.alice, target=pending, status=Connection.PENDING)
        Connection.objects.create(owner=gone, target=self.alice, status=Connection.ACCEPTED)
        manual = Person.objects.create(owner=self.alice, first_name="Manual")
        legacy = Person.objects.create(first_name="Legacy")
        self.event.people.add(self.alice, gone, pending, manual, legacy)
        no_account = Event.objects.create(
            user=get_user_model().objects.create_user("staff"), title="Old", start_date=timezone.localdate(),
        )
        no_account.people.add(gone)

        migration.remove_disconnected_event_people(apps, None)
        self.assertEqual(set(self.event.people.all()), {self.alice, self.bob, manual, legacy})
        self.assertEqual(list(no_account.people.all()), [gone])

    def test_deleting_the_owners_account_removes_shared_events(self):
        self.invite()
        resp = self.client.delete(reverse("delete_account"), {"password": "password"}, format="json")
        self.assertEqual(resp.status_code, 204)
        self.assert_cleared()

    def test_guest_report_copies_only_shared_fields(self):
        body = {"person_id": self.alice.id, "event_id": self.event.id, "reason": "spam"}
        self.client.force_authenticate(self.bob_user)
        self.assertEqual(self.client.post(reverse("report"), body, format="json").status_code, 400)
        EventInvite.objects.create(event=self.event, invitee=self.bob)
        self.assertEqual(self.client.post(reverse("report"), body, format="json").status_code, 201)
        content = Report.objects.get().content
        self.assertEqual(content["event"]["guest_note"], "Bring dessert")
        self.assertNotIn("secret", str(content))
