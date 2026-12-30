from django.db import migrations, models


def mark_existing_no_contact(apps, schema_editor):
    # Otherwise turning push on would release every old alert at once.
    apps.get_model("accounts", "Notification").objects.filter(type="NO_CONTACT").update(pushed=True)


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0039_push_device'),
    ]

    operations = [
        migrations.AddField(
            model_name='notification',
            name='pushed',
            field=models.BooleanField(db_default=False, default=False, help_text='The reminder push was handled.'),
        ),
        migrations.RunPython(mark_existing_no_contact, migrations.RunPython.noop),
    ]
