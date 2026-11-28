from django.db import migrations


def backfill_manual_contact_owner(apps, schema_editor):
    """Assign an owner to legacy manual contacts created before Person.owner existed.

    Only unambiguous rows are touched: no account, no owner, and exactly one
    connection pointing at them.
    """
    Person = apps.get_model("accounts", "Person")
    Connection = apps.get_model("accounts", "Connection")

    orphans = Person.objects.filter(owner__isnull=True, account__isnull=True)
    for person in orphans.iterator():
        owner_ids = list(
            Connection.objects.filter(target=person).values_list("owner_id", flat=True)[:2]
        )
        if len(owner_ids) == 1:
            Person.objects.filter(pk=person.pk).update(owner_id=owner_ids[0])


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0024_account_code_attempts"),
    ]

    operations = [
        migrations.RunPython(backfill_manual_contact_owner, migrations.RunPython.noop),
    ]
