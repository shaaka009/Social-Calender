from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0041_push_preferences"),
    ]

    operations = [
        migrations.AddField(
            model_name="eventinvite",
            name="tags",
            field=models.ManyToManyField(blank=True, related_name="event_invites", to="accounts.tag"),
        ),
    ]
