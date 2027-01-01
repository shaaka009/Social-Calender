from datetime import date

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Connection, Event, Person, Tag
from .test_main import create_user_with_person


class ContactMatchTests(APITestCase):
    def test_email_or_phone_match_offers_invitation_and_keeps_manual_contact(self):
        owner_user, owner = create_user_with_person("owner@example.com")
        sam_user, sam = create_user_with_person(
            "sam@example.com", contact_email="sam.public@example.com", phone=""
        )
        manual = Person.objects.create(
            owner=owner,
            first_name="Sam",
            last_name="Lee",
            email="Sam.Public@example.com",
            phone="555-0199",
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
        self.assertFalse(Connection.objects.filter(owner=owner, target=sam).exists())
        self.assertFalse(Connection.objects.filter(owner=sam, target=owner).exists())
        self.assertEqual(sam_user.notifications.count(), 0)

        # Phone added later still matches, and the manual contact is not rewritten.
        sam.phone = "(555) 0199"
        sam.save(update_fields=["phone"])
        phone_suggestions = self.client.get(reverse("connection-match-suggestions"))
        self.assertEqual(
            [(row["connection_id"], row["person_id"]) for row in phone_suggestions.data],
            [(connection.id, sam.id)],
        )

        invited = self.client.post(
            reverse("connection-list"),
            {"target_person_id": sam.id},
            format="json",
        )
        self.assertEqual(invited.status_code, status.HTTP_201_CREATED)
        connection.refresh_from_db()
        manual.refresh_from_db()
        self.assertEqual(connection.target_id, manual.id)
        self.assertEqual(connection.notes, "Met at the park")
        self.assertEqual(list(connection.tags.values_list("name", flat=True)), ["Friends"])
        self.assertEqual(list(event.people.values_list("id", flat=True)), [manual.id])
        self.assertTrue(Person.objects.filter(pk=manual.id).exists())

        pending = Connection.objects.get(owner=owner, target=sam)
        self.assertEqual(pending.status, Connection.PENDING)
        detail = self.client.get(reverse("connection-detail", args=[pending.id]))
        self.assertFalse(detail.data["target"]["details_visible"])
        self.assertEqual(detail.data["target"]["email"], "")
        self.assertEqual(detail.data["target"]["phone"], "")
        self.assertEqual(
            self.client.get(reverse("connection-match-suggestions")).data,
            [],
        )
