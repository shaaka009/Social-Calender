from django.db import migrations, models
from django.db.models import F


def move_personal_notes(apps, schema_editor):
    """Keep existing personal notes private, so sharing later can't expose them."""
    Interaction = apps.get_model("accounts", "Interaction")
    Interaction.objects.filter(shared=False).update(actor_private_note=F("notes"), notes="")


def restore_personal_notes(apps, schema_editor):
    Interaction = apps.get_model("accounts", "Interaction")
    Interaction.objects.filter(shared=False).update(notes=F("actor_private_note"))


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0032_account_terms_acceptance"),
    ]

    operations = [
        migrations.AddField(
            model_name="interaction",
            name="actor_private_note",
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name="interaction",
            name="target_private_note",
            field=models.TextField(blank=True),
        ),
        migrations.RunPython(move_personal_notes, restore_personal_notes),
    ]
