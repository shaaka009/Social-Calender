from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0025_backfill_manual_contact_owner"),
    ]

    operations = [
        migrations.AddField(
            model_name="account",
            name="timezone",
            field=models.CharField(
                default="UTC",
                help_text="IANA name from the device. Used to decide which calendar day is today.",
                max_length=64,
            ),
        ),
    ]
