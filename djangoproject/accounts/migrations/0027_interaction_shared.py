from django.db import migrations, models
from django.db.models import Max, Q


def recompute_last_contact_dates(apps, schema_editor):
    """Personal interactions no longer count toward the other person's date."""
    Interaction = apps.get_model("accounts", "Interaction")
    Connection = apps.get_model("accounts", "Connection")
    for conn in Connection.objects.all().iterator():
        latest = Interaction.objects.filter(
            Q(actor_id=conn.owner_id, target_id=conn.target_id)
            | Q(actor_id=conn.target_id, target_id=conn.owner_id, shared=True)
        ).aggregate(latest=Max("date"))["latest"]
        if conn.last_contact_date != latest:
            Connection.objects.filter(pk=conn.pk).update(last_contact_date=latest)


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0026_account_timezone"),
    ]

    operations = [
        migrations.AddField(
            model_name="interaction",
            name="shared",
            field=models.BooleanField(
                default=False,
                help_text="When true, the other person can see and change this interaction.",
            ),
        ),
        migrations.AlterField(
            model_name="connection",
            name="last_contact_date",
            field=models.DateField(
                blank=True,
                help_text="Latest interaction this person can see: their own, plus ones the other person shared.",
                null=True,
            ),
        ),
        migrations.RunPython(recompute_last_contact_dates, migrations.RunPython.noop),
    ]
