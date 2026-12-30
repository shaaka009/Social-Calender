from django.db import migrations
from django.db.models import Exists, F, OuterRef


def remove_disconnected_event_people(apps, schema_editor):
    """Take app users off events whose owner is no longer connected to them.

    Manual contacts, the owner themself, and events of users without an
    account are left alone.
    """
    Event = apps.get_model("accounts", "Event")
    Connection = apps.get_model("accounts", "Connection")

    connected = Connection.objects.filter(
        owner_id=OuterRef("event__user__account__person_id"),
        target_id=OuterRef("person_id"),
        status="accepted",
    )
    Event.people.through.objects.filter(
        person__account__isnull=False,
        person__owner__isnull=True,
        event__user__account__isnull=False,
    ).exclude(person_id=F("event__user__account__person_id")).exclude(Exists(connected)).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0036_contact_photo"),
    ]

    operations = [
        migrations.RunPython(remove_disconnected_event_people, migrations.RunPython.noop),
    ]
