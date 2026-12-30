"""Interaction edit/delete API and last_contact_date bookkeeping."""

from datetime import timedelta
from importlib import import_module

from django.apps import apps
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Connection, Interaction, Notification
from .test_main import create_user_with_person

_MISSING = object()


class InteractionEditDeleteTests(APITestCase):
    def setUp(self):
        self.today = timezone.localdate()
        self.alice_user, self.alice = create_user_with_person("alice@example.com")
        self.bob_user, self.bob = create_user_with_person("bob@example.com")
        self.carol_user, self.carol = create_user_with_person("carol@example.com")
        self.alice_to_bob = Connection.objects.create(
            owner=self.alice, target=self.bob, status=Connection.ACCEPTED
        )
        self.bob_to_alice = Connection.objects.create(
            owner=self.bob, target=self.alice, status=Connection.ACCEPTED
        )
        Connection.objects.create(owner=self.alice, target=self.carol, status=Connection.ACCEPTED)
        self.list_url = reverse("interaction-list")

    def days_ago(self, n):
        return self.today - timedelta(days=n)

    def detail_url(self, interaction):
        return reverse("interaction-detail", args=[interaction.id])

    def log(self, actor, target, days_ago, type=Interaction.CALL, notes="", shared=False):
        return Interaction.objects.create(
            actor=actor,
            target=target,
            date=self.days_ago(days_ago),
            type=type,
            notes=notes,
            shared=shared,
        )

    def assert_last_contact(self, alice_date, bob_date=_MISSING):
        if bob_date is _MISSING:
            bob_date = alice_date
        self.alice_to_bob.refresh_from_db()
        self.bob_to_alice.refresh_from_db()
        self.assertEqual(self.alice_to_bob.last_contact_date, alice_date)
        self.assertEqual(self.bob_to_alice.last_contact_date, bob_date)

    # --- PATCH -------------------------------------------------------------

    def test_actor_can_patch_notes_date_type(self):
        interaction = self.log(self.alice, self.bob, 5, notes="old")
        self.client.force_authenticate(self.alice_user)
        resp = self.client.patch(
            self.detail_url(interaction),
            {"private_note": "new", "date": self.days_ago(2).isoformat(), "type": Interaction.MEETING},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK, resp.data)
        self.assertEqual(resp.data["private_note"], "new")
        self.assertEqual(resp.data["date"], self.days_ago(2).isoformat())
        self.assertEqual(resp.data["type"], Interaction.MEETING)
        self.assertEqual(resp.data["type_display"], "In-person Meeting")
        self.assertEqual(resp.data["target"]["id"], self.bob.id)
        interaction.refresh_from_db()
        self.assertEqual(interaction.actor_private_note, "new")
        self.assertEqual(interaction.date, self.days_ago(2))
        self.assertEqual(interaction.type, Interaction.MEETING)

    def test_patch_single_field(self):
        interaction = self.log(self.alice, self.bob, 5, notes="old")
        self.client.force_authenticate(self.alice_user)
        resp = self.client.patch(self.detail_url(interaction), {"private_note": "only notes"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK, resp.data)
        interaction.refresh_from_db()
        self.assertEqual(interaction.actor_private_note, "only notes")
        self.assertEqual(interaction.date, self.days_ago(5))

    def test_patch_ignores_target_and_actor_ids(self):
        interaction = self.log(self.alice, self.bob, 5)
        self.client.force_authenticate(self.alice_user)
        resp = self.client.patch(
            self.detail_url(interaction),
            {"private_note": "x", "target_person_id": self.carol.id, "actor_person_id": self.bob.id},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK, resp.data)
        interaction.refresh_from_db()
        self.assertEqual(interaction.actor_id, self.alice.id)
        self.assertEqual(interaction.target_id, self.bob.id)
        self.assertEqual(interaction.actor_private_note, "x")

    def test_patch_allowed_after_connection_removed(self):
        interaction = self.log(self.alice, self.bob, 5)
        self.alice_to_bob.delete()
        self.client.force_authenticate(self.alice_user)
        resp = self.client.patch(self.detail_url(interaction), {"notes": "still mine"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK, resp.data)

    def test_non_actor_gets_404_on_patch_and_delete(self):
        interaction = self.log(self.alice, self.bob, 5, notes="private")
        for user in (self.bob_user, self.carol_user):
            self.client.force_authenticate(user)
            resp = self.client.patch(self.detail_url(interaction), {"notes": "hacked"}, format="json")
            self.assertEqual(resp.status_code, status.HTTP_404_NOT_FOUND)
            resp = self.client.delete(self.detail_url(interaction))
            self.assertEqual(resp.status_code, status.HTTP_404_NOT_FOUND)
        interaction.refresh_from_db()
        self.assertEqual(interaction.actor_private_note, "private")

    def test_future_date_rejected(self):
        self.client.force_authenticate(self.alice_user)
        future = (self.today + timedelta(days=3)).isoformat()
        resp = self.client.post(
            self.list_url,
            {"target_person_id": self.bob.id, "date": future, "type": Interaction.CALL},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("date", resp.data)

        interaction = self.log(self.alice, self.bob, 1)
        resp = self.client.patch(self.detail_url(interaction), {"date": future}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("date", resp.data)

    def test_tomorrow_allowed_for_timezone_skew(self):
        self.client.force_authenticate(self.alice_user)
        resp = self.client.post(
            self.list_url,
            {
                "target_person_id": self.bob.id,
                "date": (self.today + timedelta(days=1)).isoformat(),
                "type": Interaction.CALL,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)

    def test_create_still_requires_target(self):
        self.client.force_authenticate(self.alice_user)
        resp = self.client.post(
            self.list_url, {"date": self.today.isoformat(), "type": Interaction.CALL}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("target_person_id", resp.data)

    # --- DELETE ------------------------------------------------------------

    def test_actor_can_delete(self):
        interaction = self.log(self.alice, self.bob, 5)
        self.client.force_authenticate(self.alice_user)
        resp = self.client.delete(self.detail_url(interaction))
        self.assertEqual(resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Interaction.objects.filter(id=interaction.id).exists())

    # --- last_contact_date -------------------------------------------------

    def test_older_interaction_does_not_regress_last_contact(self):
        self.log(self.alice, self.bob, 2)
        self.assert_last_contact(self.days_ago(2), None)
        self.client.force_authenticate(self.alice_user)
        resp = self.client.post(
            self.list_url,
            {"target_person_id": self.bob.id, "date": self.days_ago(10).isoformat(), "type": Interaction.CALL},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)
        self.assert_last_contact(self.days_ago(2), None)

    def test_personal_interaction_stays_with_the_logger(self):
        self.log(self.bob, self.alice, 1, notes="bob only")
        self.log(self.alice, self.bob, 4, notes="alice only")
        self.assert_last_contact(self.days_ago(4), self.days_ago(1))

    def test_shared_interaction_counts_for_both(self):
        self.log(self.bob, self.alice, 1, shared=True)
        self.log(self.alice, self.bob, 4)
        self.assert_last_contact(self.days_ago(1))

    def test_editing_newest_date_older_recomputes(self):
        newest = self.log(self.alice, self.bob, 1, shared=True)
        self.log(self.bob, self.alice, 3, shared=True)
        self.assert_last_contact(self.days_ago(1))
        self.client.force_authenticate(self.alice_user)
        resp = self.client.patch(
            self.detail_url(newest), {"date": self.days_ago(7).isoformat()}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK, resp.data)
        self.assert_last_contact(self.days_ago(3))

    def test_delete_recomputes_then_clears(self):
        older = self.log(self.alice, self.bob, 6)
        newest = self.log(self.alice, self.bob, 2)
        self.assert_last_contact(self.days_ago(2), None)
        self.client.force_authenticate(self.alice_user)

        resp = self.client.delete(self.detail_url(newest))
        self.assertEqual(resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assert_last_contact(self.days_ago(6), None)

        resp = self.client.delete(self.detail_url(older))
        self.assertEqual(resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assert_last_contact(None)

    def test_queryset_delete_recomputes(self):
        self.log(self.alice, self.bob, 2)
        self.log(self.bob, self.alice, 5, shared=True)
        Interaction.objects.filter(actor=self.alice).delete()
        self.assert_last_contact(self.days_ago(5))

    def test_recompute_does_not_touch_unrelated_connections(self):
        self.log(self.alice, self.carol, 1)
        self.log(self.alice, self.bob, 4)
        carol_conn = Connection.objects.get(owner=self.alice, target=self.carol)
        self.assertEqual(carol_conn.last_contact_date, self.days_ago(1))
        self.assert_last_contact(self.days_ago(4), None)

    def test_deleting_person_with_interactions_succeeds(self):
        self.log(self.alice, self.carol, 1)
        self.log(self.carol, self.alice, 2)
        self.carol.delete()
        self.assertFalse(Interaction.objects.filter(target=self.alice).exists())

    # --- shared ------------------------------------------------------------

    def test_personal_is_default_and_invisible_to_the_other_person(self):
        self.client.force_authenticate(self.alice_user)
        resp = self.client.post(
            self.list_url,
            {
                "target_person_id": self.bob.id,
                "date": self.days_ago(1).isoformat(),
                "type": Interaction.CALL,
                "notes": "just me",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)
        self.assertFalse(resp.data["shared"])
        self.assert_last_contact(self.days_ago(1), None)

        self.client.force_authenticate(self.bob_user)
        listed = self.client.get(self.list_url, {"target": self.alice.id})
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(listed.data, [])
        detail = self.client.get(reverse("interaction-detail", args=[resp.data["id"]]))
        self.assertEqual(detail.status_code, status.HTTP_404_NOT_FOUND)

    def test_shared_interaction_is_fully_usable_by_both(self):
        self.client.force_authenticate(self.alice_user)
        created = self.client.post(
            self.list_url,
            {
                "target_person_id": self.bob.id,
                "date": self.days_ago(2).isoformat(),
                "type": Interaction.MEETING,
                "notes": "coffee",
                "shared": True,
            },
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.assertTrue(created.data["shared"])
        interaction_id = created.data["id"]
        self.assert_last_contact(self.days_ago(2))

        self.client.force_authenticate(self.bob_user)
        listed = self.client.get(self.list_url, {"target": self.alice.id})
        self.assertEqual([row["id"] for row in listed.data], [interaction_id])
        self.assertEqual(listed.data[0]["notes"], "coffee")
        self.assertEqual(listed.data[0]["type"], Interaction.MEETING)

        edited = self.client.patch(
            reverse("interaction-detail", args=[interaction_id]),
            {"notes": "coffee, bob's edit"},
            format="json",
        )
        self.assertEqual(edited.status_code, status.HTTP_200_OK, edited.data)
        self.assertEqual(edited.data["notes"], "coffee, bob's edit")

        self.client.force_authenticate(self.alice_user)
        hidden = self.client.patch(
            reverse("interaction-detail", args=[interaction_id]),
            {"shared": False},
            format="json",
        )
        self.assertEqual(hidden.status_code, status.HTTP_200_OK, hidden.data)
        self.assertFalse(hidden.data["shared"])
        self.assertEqual(hidden.data["private_note"], "coffee, bob's edit")
        self.assert_last_contact(self.days_ago(2), None)

        self.client.force_authenticate(self.bob_user)
        self.assertEqual(
            self.client.get(reverse("interaction-detail", args=[interaction_id])).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.get(self.list_url, {"target": self.alice.id}).data, [])

    def test_other_person_can_delete_shared_interaction(self):
        interaction = self.log(self.alice, self.bob, 3, notes="ours", shared=True)
        self.assert_last_contact(self.days_ago(3))
        self.client.force_authenticate(self.bob_user)
        resp = self.client.delete(self.detail_url(interaction))
        self.assertEqual(resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Interaction.objects.filter(id=interaction.id).exists())
        self.assert_last_contact(None)

    def test_new_interaction_clears_no_contact_notification(self):
        self.alice_to_bob.no_contact_threshold = 30
        self.alice_to_bob.last_contact_date = self.days_ago(40)
        self.alice_to_bob.save(update_fields=["no_contact_threshold", "last_contact_date"])
        Notification.objects.create(
            user=self.alice_user,
            type=Notification.NO_CONTACT,
            message="say hi",
            person=self.bob,
        )
        self.client.force_authenticate(self.alice_user)
        resp = self.client.post(
            self.list_url,
            {
                "target_person_id": self.bob.id,
                "date": self.today.isoformat(),
                "type": Interaction.CALL,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertFalse(
            Notification.objects.filter(
                user=self.alice_user, type=Notification.NO_CONTACT, person=self.bob
            ).exists()
        )
        self.alice_to_bob.refresh_from_db()
        self.assertEqual(self.alice_to_bob.last_contact_date, self.today)

    def test_reconnect_restores_last_contact_date(self):
        self.log(self.alice, self.bob, 5)
        self.client.force_authenticate(self.alice_user)
        self.client.delete(reverse("connection-detail", args=[self.alice_to_bob.id]))
        self.client.post(
            reverse("connection-list"),
            {"target_person_id": self.bob.id},
            format="json",
        )
        pending = Connection.objects.get(owner=self.alice, target=self.bob)
        self.client.force_authenticate(self.bob_user)
        self.client.post(reverse("connection-accept", args=[pending.id]))
        conn = Connection.objects.get(owner=self.alice, target=self.bob)
        self.assertEqual(conn.last_contact_date, self.days_ago(5))

    def test_patch_last_contact_date_is_read_only(self):
        self.log(self.alice, self.bob, 3)
        self.client.force_authenticate(self.alice_user)
        self.alice_to_bob.refresh_from_db()
        before = self.alice_to_bob.last_contact_date
        self.client.patch(
            reverse("connection-detail", args=[self.alice_to_bob.id]),
            {"last_contact_date": "2000-01-01"},
            format="json",
        )
        self.alice_to_bob.refresh_from_db()
        self.assertEqual(self.alice_to_bob.last_contact_date, before)

    def test_disconnect_hides_shared_interaction_from_other_person(self):
        interaction = self.log(self.alice, self.bob, 1, notes="shared log", shared=True)
        self.client.force_authenticate(self.alice_user)
        self.client.delete(reverse("connection-detail", args=[self.alice_to_bob.id]))
        self.client.force_authenticate(self.bob_user)
        self.assertEqual(self.client.get(self.list_url).data, [])
        self.assertEqual(
            self.client.patch(
                self.detail_url(interaction),
                {"notes": "nope"},
                format="json",
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_cannot_reshare_after_disconnect(self):
        interaction = self.log(self.alice, self.bob, 1, shared=True)
        self.client.force_authenticate(self.bob_user)
        self.client.delete(reverse("connection-detail", args=[self.bob_to_alice.id]))
        self.client.force_authenticate(self.alice_user)
        resp = self.client.patch(self.detail_url(interaction), {"shared": True}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        interaction.refresh_from_db()
        self.assertFalse(interaction.shared)

    def test_cannot_share_with_one_sided_connection(self):
        self.client.force_authenticate(self.alice_user)
        resp = self.client.post(
            self.list_url,
            {"target_person_id": self.carol.id, "date": self.days_ago(1).isoformat(), "type": "call", "shared": True},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)


class PrivateNoteTests(APITestCase):
    def setUp(self):
        self.alice_user, self.alice = create_user_with_person("alice@example.com")
        self.bob_user, self.bob = create_user_with_person("bob@example.com")
        self.conn = Connection.objects.create(owner=self.alice, target=self.bob, status=Connection.ACCEPTED)
        Connection.objects.create(owner=self.bob, target=self.alice, status=Connection.ACCEPTED)
        self.list_url = reverse("interaction-list")
        self.client.force_authenticate(self.alice_user)

    def shared(self, **kwargs):
        fields = {"notes": "coffee", "actor_private_note": "alice secret", "target_private_note": "bob secret"}
        return Interaction.objects.create(
            actor=self.alice, target=self.bob, date=timezone.localdate(),
            type=Interaction.CALL, shared=True, **{**fields, **kwargs},
        )

    def url(self, interaction):
        return reverse("interaction-detail", args=[interaction.id])

    def test_each_person_sees_and_edits_only_their_own_private_note(self):
        interaction = self.shared()
        for user, mine, theirs in (
            (self.alice_user, "alice secret", "bob secret"),
            (self.bob_user, "bob secret", "alice secret"),
        ):
            self.client.force_authenticate(user)
            listed = self.client.get(self.list_url).data
            detail = self.client.get(self.url(interaction)).data
            edited = self.client.patch(self.url(interaction), {
                "private_note": mine, "actor_private_note": "hacked", "target_private_note": "hacked",
            }, format="json").data
            for data in (listed[0], detail, edited):
                self.assertEqual(data["private_note"], mine)
                self.assertEqual(data["notes"], "coffee")
                self.assertNotIn(theirs, str(data))
        interaction.refresh_from_db()
        self.assertEqual(interaction.actor_private_note, "alice secret")
        self.assertEqual(interaction.target_private_note, "bob secret")

    def test_create_stores_private_note_for_the_logger(self):
        resp = self.client.post(self.list_url, {
            "target_person_id": self.bob.id, "date": timezone.localdate().isoformat(),
            "type": "call", "shared": True, "private_note": "mine",
        }, format="json")
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)
        self.assertEqual(resp.data["private_note"], "mine")
        self.assertEqual(Interaction.objects.get().actor_private_note, "mine")
        self.client.force_authenticate(self.bob_user)
        self.assertEqual(self.client.get(self.list_url).data[0]["private_note"], "")

    def test_migration_moves_only_personal_notes(self):
        migration = import_module("accounts.migrations.0033_interaction_private_notes")
        shared = self.shared(actor_private_note="", target_private_note="")
        personal = Interaction.objects.create(
            actor=self.alice, target=self.bob, date=timezone.localdate(), type=Interaction.CALL,
        )
        Interaction.objects.filter(pk=personal.pk).update(notes="old")
        migration.move_personal_notes(apps, None)
        personal.refresh_from_db()
        shared.refresh_from_db()
        self.assertEqual((personal.notes, personal.actor_private_note), ("", "old"))
        self.assertEqual((shared.notes, shared.actor_private_note), ("coffee", ""))

    def personal_notes(self):
        """{owner id: private note} for every row, checking all are personal."""
        rows = list(Interaction.objects.all())
        for row in rows:
            self.assertFalse(row.shared)
            self.assertEqual((row.notes, row.target_private_note), ("", ""))
        return {row.actor_id: row.actor_private_note for row in rows}

    def test_notes_sent_for_a_personal_interaction_stay_private(self):
        resp = self.client.post(self.list_url, {
            "target_person_id": self.bob.id, "date": timezone.localdate().isoformat(),
            "type": "call", "notes": "legacy",
        }, format="json")
        self.assertEqual((resp.data["notes"], resp.data["private_note"]), ("", "legacy"))

    def test_unsharing_folds_shared_text_and_keeps_both_private_notes(self):
        for user in (self.alice_user, self.bob_user):
            Interaction.objects.all().delete()
            interaction = self.shared()
            self.client.force_authenticate(user)
            resp = self.client.patch(self.url(interaction), {"shared": False}, format="json")
            self.assertEqual(resp.status_code, status.HTTP_200_OK, resp.data)
            self.assertEqual(self.personal_notes(), {
                self.alice.id: "coffee\n\nalice secret", self.bob.id: "bob secret",
            })
            other = "bob secret" if user == self.alice_user else "alice secret"
            self.assertNotIn(other, str(resp.data))
            self.assertEqual(Connection.objects.get(owner=self.bob).last_contact_date, interaction.date)

    def test_delete_keeps_only_the_other_persons_private_note(self):
        for user, kept in (
            (self.alice_user, {self.bob.id: "bob secret"}),
            (self.bob_user, {self.alice.id: "alice secret"}),
        ):
            Interaction.objects.all().delete()
            interaction = self.shared()
            self.client.force_authenticate(user)
            resp = self.client.delete(self.url(interaction))
            self.assertEqual(resp.status_code, status.HTTP_204_NO_CONTENT)
            self.assertEqual(self.personal_notes(), kept)
            self.assertEqual(self.client.get(self.list_url).data, [])

    def test_disconnect_and_block_keep_private_notes(self):
        kept = {self.alice.id: "coffee\n\nalice secret", self.bob.id: "bob secret"}
        self.shared()
        self.client.delete(reverse("connection-detail", args=[self.conn.id]))
        self.assertEqual(self.personal_notes(), kept)

        Interaction.objects.all().delete()
        self.shared()
        self.client.post(reverse("block-list"), {"person_id": self.bob.id}, format="json")
        self.assertEqual(self.personal_notes(), kept)

    def test_kept_notes_stay_reachable_after_disconnect(self):
        self.shared()
        self.assertTrue(self.client.get(self.list_url).data[0]["target"]["details_visible"])
        self.client.delete(reverse("connection-detail", args=[self.conn.id]))
        for user, note in ((self.alice_user, "coffee\n\nalice secret"), (self.bob_user, "bob secret")):
            self.client.force_authenticate(user)
            [row] = self.client.get(self.list_url).data
            self.assertEqual(row["private_note"], note)
            # The app lists these under Settings → Past interactions.
            self.assertFalse(row["target"]["details_visible"])
            resp = self.client.delete(reverse("interaction-detail", args=[row["id"]]))
            self.assertEqual(resp.status_code, status.HTTP_204_NO_CONTENT)
