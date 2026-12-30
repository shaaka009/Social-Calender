from django.db.models.signals import post_save, pre_save
from django.dispatch import receiver
from django.contrib.auth import get_user_model

from .dates import today_for_person
from .models import Account, Interaction, Notification, Connection, recompute_last_contact_date

User = get_user_model()


@receiver(post_save, sender=User)
def sync_user_to_person(sender, instance, **kwargs):
    """Keep Person duplicate fields in sync when they are NULL.

    This lets legacy code that still reads person.first_name continue to work
    until we remove those columns, while ensuring the canonical source of
    truth is auth_user.
    """
    if not hasattr(instance, "account"):
        return

    person = instance.account.person
    updated = False
    for attr in ("first_name", "last_name", "email"):
        if getattr(person, attr) is None:
            setattr(person, attr, getattr(instance, attr))
            updated = True
    if updated:
        person.save(update_fields=["first_name", "last_name", "email"])


@receiver(pre_save, sender=User)
def sync_suspension_with_is_active(sender, instance, raw=False, update_fields=None, **kwargs):
    """Deactivating an account suspends it, so the ops console's is_active toggle holds.

    Signup deactivates before the Account exists, so unverified users are unaffected.
    """
    if raw or instance._state.adding or (update_fields is not None and "is_active" not in update_fields):
        return
    account = (
        Account.objects.select_related("user")
        .filter(user_id=instance.pk, user__is_active=not instance.is_active)
        .first()
    )
    if account is None or account.suspended == (not instance.is_active):
        return
    account.suspended = not instance.is_active
    account.save(update_fields=["suspended"])
    # Keep a cached copy in step so a later save of it can't undo this.
    if User.account.is_cached(instance):
        instance.account.suspended = account.suspended


@receiver(post_save, sender=Interaction)
def check_no_contact_notification_after_interaction(sender, instance, created, **kwargs):
    """
    After an interaction is logged or edited, check if the NO_CONTACT
    notification should be removed (if the threshold is no longer met).
    
    Recompute last_contact_date first (post_save runs before Interaction.save
    returns). Drop a no-contact alert once that date is back under the threshold.
    """
    recompute_last_contact_date(instance.actor_id, instance.target_id)
    # Check both directions (actor -> target and target -> actor)
    for person_a, person_b in ((instance.actor, instance.target), (instance.target, instance.actor)):
        # Get the connection
        conn = Connection.objects.filter(owner=person_a, target=person_b).first()
        if not conn or not hasattr(person_a, 'account'):
            continue

        today = today_for_person(person_a)
        # If threshold is set and we're now under it, remove the notification
        if conn.no_contact_threshold is not None and conn.last_contact_date:
            days_since = (today - conn.last_contact_date).days
            if days_since < conn.no_contact_threshold:
                # Remove the notification since we're back under the threshold
                Notification.objects.filter(
                    user=person_a.account.user,
                    type=Notification.NO_CONTACT,
                    person=person_b
                ).delete()
