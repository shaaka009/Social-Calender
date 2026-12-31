from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from accounts import push
from accounts.birthday_events import birthday_contacts_on
from accounts.dates import today_for_person
from accounts.models import Account, Connection, Notification, PushDevice, events_for_user


def refresh_notifications_for_user(user):
    """Rebuild one user's reminders. Returns (created, removed).

    No-contact reminders exist only for accepted contacts still over their
    threshold. Upcoming-event reminders cover events starting in the next 7 days.
    Birthday reminders last for that day only.
    """
    try:
        person = user.account.person
    except Account.DoesNotExist:
        return 0, 0

    today = today_for_person(person)
    created = 0
    removed = 0

    accepted_ids = list(
        Connection.objects.filter(
            owner=person, status=Connection.ACCEPTED
        ).values_list("target_id", flat=True)
    )
    stale = Notification.objects.filter(user=user, type=Notification.NO_CONTACT)
    # exclude(id__in=[]) drops nothing in Django, so an empty contact list must delete all.
    if accepted_ids:
        stale = stale.exclude(person_id__in=accepted_ids)
    deleted, _ = stale.delete()
    removed += deleted

    connections = Connection.objects.filter(
        owner=person,
        status=Connection.ACCEPTED,
    ).select_related("target")
    no_contact = {}
    for note in Notification.objects.filter(user=user, type=Notification.NO_CONTACT).order_by("-created_at"):
        no_contact.setdefault(note.person_id, []).append(note)

    for conn in connections:
        days_since = (today - conn.contact_since).days
        threshold = conn.no_contact_threshold
        existing = no_contact.get(conn.target_id, [])
        if threshold is None or days_since < threshold:
            if existing:
                deleted, _ = Notification.objects.filter(id__in=[note.id for note in existing]).delete()
                removed += deleted
            continue

        if not existing:
            Notification.objects.create(
                user=user,
                type=Notification.NO_CONTACT,
                person=conn.target,
                message=(
                    f"You haven't talked to {conn.target.first_name or 'them'} in {days_since} "
                    f"{'day' if days_since == 1 else 'days'} – reach out!"
                ),
                date=conn.contact_since,
            )
            created += 1
        elif len(existing) > 1:
            deleted, _ = Notification.objects.filter(id__in=[note.id for note in existing[1:]]).delete()
            removed += deleted

    deleted, _ = Notification.objects.filter(
        user=user,
        type=Notification.UPCOMING_EVENT,
        event__start_date__lt=today - timedelta(days=1),
    ).delete()
    removed += deleted

    upcoming = events_for_user(user).filter(
        start_date__gte=today,
        start_date__lte=today + timedelta(days=7),
    )
    upcoming_notes = {}
    for note in Notification.objects.filter(user=user, type=Notification.UPCOMING_EVENT).order_by("-created_at"):
        upcoming_notes.setdefault(note.event_id, []).append(note)
    for event in upcoming:
        existing = upcoming_notes.get(event.id, [])
        if not existing:
            days_until = (event.start_date - today).days
            Notification.objects.create(
                user=user,
                type=Notification.UPCOMING_EVENT,
                message=(
                    f"{event.title} is in {days_until} "
                    f"{'day' if days_until == 1 else 'days'}"
                ),
                event=event,
                date=event.start_date,
            )
            created += 1
        elif len(existing) > 1:
            deleted, _ = Notification.objects.filter(id__in=[note.id for note in existing[1:]]).delete()
            removed += deleted

    celebrating = birthday_contacts_on(user, today)
    birthdays = Notification.objects.filter(user=user, type=Notification.BIRTHDAY)
    deleted, _ = birthdays.exclude(date=today, person__in=celebrating).delete()
    removed += deleted
    reminded = set(birthdays.values_list("person_id", flat=True))
    for contact in celebrating:
        if contact.id not in reminded:
            Notification.objects.create(
                user=user,
                type=Notification.BIRTHDAY,
                person=contact,
                message=f"It's {contact.first_name or 'a contact'}'s birthday today",
                date=today,
            )
            created += 1

    return created, removed


class Command(BaseCommand):
    help = "Rebuild no-contact, upcoming-event, and birthday reminders for every user."

    def handle(self, *args, **options):
        created = 0
        removed = 0
        due = {}
        users = (
            get_user_model()
            .objects.filter(account__isnull=False)
            .select_related("account__person")
        )
        for user in users.iterator():
            user_created, user_removed = refresh_notifications_for_user(user)
            created += user_created
            removed += user_removed
            ids, message = push.due_reminders(user)
            if ids:
                due[user.id] = (ids, message)

        PushDevice.objects.filter(last_seen__lt=PushDevice.expiry_cutoff()).delete()
        push.check_receipts()
        push.send_reminders(due)

        self.stdout.write(
            self.style.SUCCESS(
                f"Processed reminders: {created} created, {removed} removed"
            )
        )
