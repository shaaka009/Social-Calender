"""Interaction edit/delete API and last_contact_date bookkeeping."""

from datetime import timedelta

from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Connection, Interaction
from .test_main import create_user_with_person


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

    def log(self, actor, target, days_ago, type=Interaction.CALL, notes=""):
        return Interaction.objects.create(
            actor=actor, target=target, date=self.days_ago(days_ago), type=type, notes=notes
        )

    def assert_last_contact(self, expected):
        self.alice_to_bob.refresh_from_db()
        self.bob_to_alice.refresh_from_db()
        self.assertEqual(self.alice_to_bob.last_contact_date, expected)
        self.assertEqual(self.bob_to_alice.last_contact_date, expected)

    # --- PATCH -------------------------------------------------------------

    def test_actor_can_patch_notes_date_type(self):
        interaction = self.log(self.alice, self.bob, 5, notes="old")
        self.client.force_authenticate(self.alice_user)
        resp = self.client.patch(
            self.detail_url(interaction),
            {"notes": "new", "date": self.days_ago(2).isoformat(), "type": Interaction.MEETING},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK, resp.data)
        self.assertEqual(resp.data["notes"], "new")
        self.assertEqual(resp.data["date"], self.days_ago(2).isoformat())
        self.assertEqual(resp.data["type"], Interaction.MEETING)
        self.assertEqual(resp.data["type_display"], "In-person Meeting")
        self.assertEqual(resp.data["target"]["id"], self.bob.id)
        interaction.refresh_from_db()
        self.assertEqual(interaction.notes, "new")
        self.assertEqual(interaction.date, self.days_ago(2))
        self.assertEqual(interaction.type, Interaction.MEETING)

    def test_patch_single_field(self):
        interaction = self.log(self.alice, self.bob, 5, notes="old")
        self.client.force_authenticate(self.alice_user)
        resp = self.client.patch(self.detail_url(interaction), {"notes": "only notes"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK, resp.data)
        interaction.refresh_from_db()
        self.assertEqual(interaction.notes, "only notes")
        self.assertEqual(interaction.date, self.days_ago(5))

    def test_patch_ignores_target_and_actor_ids(self):
        interaction = self.log(self.alice, self.bob, 5)
        self.client.force_authenticate(self.alice_user)
        resp = self.client.patch(
            self.detail_url(interaction),
            {"notes": "x", "target_person_id": self.carol.id, "actor_person_id": self.bob.id},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK, resp.data)
        interaction.refresh_from_db()
        self.assertEqual(interaction.actor_id, self.alice.id)
        self.assertEqual(interaction.target_id, self.bob.id)
        self.assertEqual(interaction.notes, "x")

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
        self.assertEqual(interaction.notes, "private")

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
        self.assert_last_contact(self.days_ago(2))
        self.client.force_authenticate(self.alice_user)
        resp = self.client.post(
            self.list_url,
            {"target_person_id": self.bob.id, "date": self.days_ago(10).isoformat(), "type": Interaction.CALL},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)
        self.assert_last_contact(self.days_ago(2))

    def test_other_direction_counts_toward_last_contact(self):
        self.log(self.bob, self.alice, 1)
        self.log(self.alice, self.bob, 4)
        self.assert_last_contact(self.days_ago(1))

    def test_editing_newest_date_older_recomputes(self):
        newest = self.log(self.alice, self.bob, 1)
        self.log(self.bob, self.alice, 3)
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
        self.assert_last_contact(self.days_ago(2))
        self.client.force_authenticate(self.alice_user)

        resp = self.client.delete(self.detail_url(newest))
        self.assertEqual(resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assert_last_contact(self.days_ago(6))

        resp = self.client.delete(self.detail_url(older))
        self.assertEqual(resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assert_last_contact(None)

    def test_queryset_delete_recomputes(self):
        self.log(self.alice, self.bob, 2)
        self.log(self.bob, self.alice, 5)
        Interaction.objects.filter(actor=self.alice).delete()
        self.assert_last_contact(self.days_ago(5))

    def test_recompute_does_not_touch_unrelated_connections(self):
        self.log(self.alice, self.carol, 1)
        self.log(self.alice, self.bob, 4)
        carol_conn = Connection.objects.get(owner=self.alice, target=self.carol)
        self.assertEqual(carol_conn.last_contact_date, self.days_ago(1))
        self.assert_last_contact(self.days_ago(4))

    def test_deleting_person_with_interactions_succeeds(self):
        self.log(self.alice, self.carol, 1)
        self.log(self.carol, self.alice, 2)
        self.carol.delete()
        self.assertFalse(Interaction.objects.filter(target=self.alice).exists())
