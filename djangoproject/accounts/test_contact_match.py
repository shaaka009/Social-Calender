from datetime import date

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Connection, Event, Person, Tag
from .test_main import create_user_with_person


class ContactMatchTests(APITestCase):
    def test_email_or_phone_match_and_replace_keeps_notes_tags_and_events(self):
        owner_user, owner = create_user_with_person("owner@example.com")
        sam_user, sam = create_user_with_person(
            "sam@example.com", contact_email="sam.public@example.com", phone="555-0199"
        )
        manual = Person.objects.create(
            owner=owner, first_name="Sam", last_name="Lee", email="Sam.Public@example.com"
        )
        connection = Connection.objects.create(
            owner=owner, target=manual, status=Connection.ACCEPTED, notes="Met at the park"
        )
        tag = Tag.objects.create(owner=owner, name="Friends", color="#112233")
        connection.tags.add(tag)
        event = Event.objects.create(user=owner_user, title="Picnic", start_date=date(2027, 6, 1))
        event.people.add(manual)

        name_only = Person.objects.create(owner=owner, first_name="Sam", last_name="Lee")
        Connection.objects.create(owner=owner, target=name_only, status=Connection.ACCEPTED)

        self.client.force_authenticate(owner_user)
        suggestions = self.client.get(reverse("connection-match-suggestions"))
        self.assertEqual(suggestions.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [(row["connection_id"], row["person_id"]) for row in suggestions.data],
            [(connection.id, sam.id)],
        )
        self.assertFalse(Connection.objects.filter(owner=sam, target=owner).exists())
        self.assertEqual(sam_user.notifications.count(), 0)

        replaced = self.client.post(
            reverse("connection-replace-match", args=[connection.id]),
            {"person_id": sam.id},
            format="json",
        )
        self.assertEqual(replaced.status_code, status.HTTP_200_OK)
        connection.refresh_from_db()
        self.assertEqual(connection.target_id, sam.id)
        self.assertEqual(connection.notes, "Met at the park")
        self.assertEqual(list(connection.tags.values_list("name", flat=True)), ["Friends"])
        self.assertEqual(list(event.people.values_list("id", flat=True)), [sam.id])
        self.assertFalse(Person.objects.filter(pk=manual.id).exists())
        self.assertFalse(Connection.objects.filter(owner=sam).exists())
        self.assertEqual(sam_user.notifications.count(), 0)

        # Phone filled in later still matches, and replace still runs when that
        # app user is already a contact.
        sam.phone = "(555) 0199"
        sam.save(update_fields=["phone"])
        phone_manual = Person.objects.create(owner=owner, first_name="Sammy", phone="5550199")
        phone_connection = Connection.objects.create(
            owner=owner, target=phone_manual, status=Connection.ACCEPTED, notes="Likes tea"
        )
        phone_connection.tags.add(tag)

        phone_suggestions = self.client.get(reverse("connection-match-suggestions"))
        self.assertIn(
            (phone_connection.id, sam.id),
            [(row["connection_id"], row["person_id"]) for row in phone_suggestions.data],
        )
        merged = self.client.post(
            reverse("connection-replace-match", args=[phone_connection.id]),
            {"person_id": sam.id},
            format="json",
        )
        self.assertEqual(merged.status_code, status.HTTP_200_OK)
        connection.refresh_from_db()
        self.assertIn("Likes tea", connection.notes)
        self.assertIn("Met at the park", connection.notes)
        self.assertEqual(list(connection.tags.values_list("name", flat=True)), ["Friends"])
        self.assertFalse(Person.objects.filter(pk=phone_manual.id).exists())
        self.assertEqual(Connection.objects.filter(owner=owner, target=sam).count(), 1)
        self.assertEqual(sam_user.notifications.count(), 0)
