from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from accounts.dates import today_for_person
from accounts.models import Account, Connection, Event, Notification


def refresh_notifications_for_user(user):
    """Rebuild one user's reminders. Returns (created, removed).

    No-contact reminders exist only for accepted contacts still over their
    threshold. Upcoming-event reminders cover events starting in the next 7 days.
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
        last_contact_date__isnull=False,
    ).select_related("target")

    for conn in connections:
        days_since = (today - conn.last_contact_date).days
        threshold = conn.no_contact_threshold
        existing = Notification.objects.filter(
            user=user, type=Notification.NO_CONTACT, person=conn.target
        )
        if threshold is None or days_since < threshold:
            deleted, _ = existing.delete()
            removed += deleted
            continue

        count = existing.count()
        if count == 0:
            Notification.objects.create(
                user=user,
                type=Notification.NO_CONTACT,
                person=conn.target,
                message=(
                    f"You haven't talked to {conn.target.first_name or 'them'} in {days_since} "
                    f"{'day' if days_since == 1 else 'days'} – reach out!"
                ),
                date=conn.last_contact_date,
            )
            created += 1
        elif count > 1:
            keep = existing.order_by("-created_at").first()
            deleted, _ = existing.exclude(id=keep.id).delete()
            removed += deleted

    deleted, _ = Notification.objects.filter(
        user=user,
        type=Notification.UPCOMING_EVENT,
        event__start_date__lt=today - timedelta(days=1),
    ).delete()
    removed += deleted

    upcoming = Event.objects.filter(
        user=user,
        start_date__gte=today,
        start_date__lte=today + timedelta(days=7),
    )
    for event in upcoming:
        existing = Notification.objects.filter(
            user=user, type=Notification.UPCOMING_EVENT, event=event
        )
        count = existing.count()
        if count == 0:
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
        elif count > 1:
            keep = existing.order_by("-created_at").first()
            deleted, _ = existing.exclude(id=keep.id).delete()
            removed += deleted

    return created, removed


class Command(BaseCommand):
    help = "Rebuild no-contact and upcoming-event reminders for every user."

    def handle(self, *args, **options):
        created = 0
        removed = 0
        users = (
            get_user_model()
            .objects.filter(account__isnull=False)
            .select_related("account__person")
        )
        for user in users.iterator():
            user_created, user_removed = refresh_notifications_for_user(user)
            created += user_created
            removed += user_removed

        self.stdout.write(
            self.style.SUCCESS(
                f"Processed reminders: {created} created, {removed} removed"
            )
        )
