import logging

from django.conf import settings
from django.db import models, router, transaction
from django.db.models.signals import post_delete, pre_delete
from django.dispatch import receiver
from django.utils import timezone
from django.contrib.auth import get_user_model

from .image_utils import resize_profile_picture

User = get_user_model()

logger = logging.getLogger(__name__)


def _safe_delete_storage_file(field_file):
    """Delete a FileField/ImageField from storage without raising."""
    if not field_file or not getattr(field_file, "name", None):
        return
    try:
        field_file.delete(save=False)
    except Exception:
        logger.warning(
            "Failed to delete storage file %s", field_file.name, exc_info=True
        )


# ---------------------------------------------------
# Event & Notification
# ---------------------------------------------------
class Event(models.Model):
    BIRTHDAY = "birthday"
    GENERAL = "general"
    WORK_MEETING = "work_meeting"
    DEADLINE = "deadline"
    PARTY = "party"
    LUNCH = "lunch"
    DINNER = "dinner"
    BREAKFAST = "breakfast"
    VACATION = "vacation"
    OTHER = "other"

    EVENT_TYPE_CHOICES = [
        (BIRTHDAY, "Birthday"),
        (GENERAL, "General"),
        (WORK_MEETING, "Work Meeting"),
        (DEADLINE, "Deadline"),
        (PARTY, "Party"),
        (LUNCH, "Lunch"),
        (DINNER, "Dinner"),
        (BREAKFAST, "Breakfast"),
        (VACATION, "Vacation"),
        (OTHER, "Other"),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="events")
    start_date = models.DateField(null=True, blank=True, help_text="Start date for the event")
    end_date = models.DateField(
        null=True,
        blank=True,
        help_text="Optional end date (inclusive). Leave blank for single-day events.",
    )
    type = models.CharField(max_length=32, choices=EVENT_TYPE_CHOICES, default=GENERAL)
    title = models.CharField(max_length=255)
    notes = models.TextField(blank=True)
    # `notes`, `people`, and `tags` stay private to the owner. Guests see `guest_note`,
    # and guests who accepted see each other's names and photos.
    guest_note = models.TextField(blank=True)
    people = models.ManyToManyField(
        'Person',
        related_name='events_related',
        blank=True,
        help_text='People associated with this event.',
    )

    # Many-to-many tags (share same Tag model as connections)
    tags = models.ManyToManyField(
        'Tag',
        related_name='events',
        blank=True,
        help_text='User-defined tags to group events and connect them to contacts.',
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def clean(self):
        from django.core.exceptions import ValidationError
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValidationError({"end_date": "End date cannot be before start date."})

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)

    class Meta:
        ordering = ["start_date"]

    def __str__(self):
        if self.end_date and self.end_date != self.start_date:
            return f"{self.title} ({self.start_date}–{self.end_date})"
        return f"{self.title} on {self.start_date}"


class EventInvite(models.Model):
    PENDING = "pending"
    ACCEPTED = "accepted"
    DECLINED = "declined"

    STATUS_CHOICES = [
        (PENDING, "Pending"),
        (ACCEPTED, "Accepted"),
        (DECLINED, "Declined"),
    ]

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="invites")
    invitee = models.ForeignKey('Person', on_delete=models.CASCADE, related_name="event_invites")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=PENDING)
    # The guest's own tags for this event. The host's event tags stay private.
    tags = models.ManyToManyField("Tag", related_name="event_invites", blank=True)

    class Meta:
        unique_together = ("event", "invitee")

    def __str__(self):
        return f"{self.invitee} invited to {self.event} ({self.status})"


def events_for_user(user, invite_statuses=(EventInvite.ACCEPTED,)):
    """Events this user owns, plus events they were invited to."""
    # Suspending a host hides their events from guests and keeps the rows for review.
    invited = EventInvite.objects.filter(
        invitee__account__user=user, status__in=invite_statuses, event__user__account__suspended=False
    )
    return Event.objects.filter(models.Q(user=user) | models.Q(id__in=invited.values("event_id")))


class Notification(models.Model):
    UPCOMING_EVENT = "UPCOMING_EVENT"
    NO_CONTACT = "NO_CONTACT"
    EVENT_INVITE = "EVENT_INVITE"
    BIRTHDAY = "BIRTHDAY"

    NOTIFICATION_TYPE_CHOICES = [
        (UPCOMING_EVENT, "Upcoming Event"),
        (NO_CONTACT, "No Contact"),
        (EVENT_INVITE, "Event Invite"),
        (BIRTHDAY, "Birthday"),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="notifications")
    type = models.CharField(max_length=32, choices=NOTIFICATION_TYPE_CHOICES)
    message = models.TextField()
    event = models.ForeignKey(Event, on_delete=models.CASCADE, null=True, blank=True, related_name="notifications")
    person = models.ForeignKey(
        'Person',
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name='notifications_related',
    )
    date = models.DateField(null=True, blank=True)
    pushed = models.BooleanField(default=False, db_default=False, help_text="The reminder push was handled.")

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.type}: {self.message[:30]}"

    def invite_message(self):
        return f"{self.person.first_name or 'Someone'} invited you to {self.event.title}"


@receiver(post_delete, sender=EventInvite)
def _delete_guest_notifications(sender, instance, **kwargs):
    Notification.objects.filter(event_id=instance.event_id, user__account__person_id=instance.invitee_id).delete()

# ---------------------------------------------------
# Core "Person" model (applies to EVERY individual)
# ---------------------------------------------------
class Person(models.Model):
    # Identity fields are now optional because for app users we defer to the linked
    # auth_user record.  For manual contacts (no account), they behave as before.
    first_name = models.CharField(max_length=100, blank=True, null=True)
    last_name = models.CharField(max_length=100, blank=True, null=True)
    organization = models.CharField(max_length=255, blank=True, help_text="Organization/company name shared with contacts.")
    contact_email = models.EmailField(blank=True, null=True)
    email = models.EmailField(blank=True, null=True)
    phone = models.CharField(max_length=30, blank=True)
    # Home city / region the Person decides to share (not editable by other users)
    location = models.CharField(max_length=255, blank=True, help_text="City, region, and country, like Austin, Texas, United States. Read-only for contacts.")
    birthday = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)
    # Flexible additional contact methods (e.g. social links)
    # Stored as a list of objects: [{"type": "LinkedIn", "value": "https://…"}, …]
    extra_contacts = models.JSONField(
        default=list,
        blank=True,
        help_text="Additional contact infos beyond phone/email. List of {type, value} objects.",
    )
    profile_picture = models.ImageField(upload_to='profile_pictures/', null=True, blank=True)
    
    # For manual contacts, points to the Person who created this record
    # Null for app users (who have an Account instead)
    owner = models.ForeignKey(
        'self',
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name='manual_contacts',
        help_text='For manual contacts, the Person who created this record. Null for app users.'
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["first_name", "last_name"]

    def save(self, *args, **kwargs):
        # Resize/re-encode only freshly uploaded images (uncommitted files),
        # so routine saves that don't touch the picture stay cheap.
        # Also remove the previous storage object on replace OR clear, otherwise
        # old avatars pile up in R2 forever.
        old_picture = None
        previous_picture = None
        if self.pk:
            try:
                previous_picture = type(self).objects.get(pk=self.pk).profile_picture
            except type(self).DoesNotExist:
                previous_picture = None

        is_new_upload = bool(
            self.profile_picture and not getattr(self.profile_picture, "_committed", True)
        )
        if is_new_upload:
            resize_profile_picture(self.profile_picture)
            old_picture = previous_picture
        elif previous_picture and not self.profile_picture:
            # Explicit clear (profile_picture set to None / empty).
            old_picture = previous_picture

        super().save(*args, **kwargs)

        # Delete the now-orphaned previous image. Guarded so a storage/network
        # hiccup during cleanup never fails an otherwise-successful save.
        if old_picture and old_picture.name:
            new_name = self.profile_picture.name if self.profile_picture else None
            if old_picture.name != new_name:
                _safe_delete_storage_file(old_picture)

    def __str__(self):
        name = f"{self.first_name} {self.last_name}".strip()
        return name or self.contact_email or self.email or f"Person {self.id}"

    # Convenience for UI – do we have a full app account?
    @property
    def is_app_user(self):
        return hasattr(self, "account")


@receiver(pre_delete, sender=Person)
def _delete_person_profile_picture_from_storage(sender, instance, **kwargs):
    """Remove the avatar from R2/local storage when a Person row is deleted.

    Fires for both instance.delete() and queryset.delete() (e.g. account
    deletion cascading through manual contacts), so we don't leave orphans.
    """
    _safe_delete_storage_file(instance.profile_picture)


# ---------------------------------------------------
# Tag model – scoped to the owner (Person) so each user maintains
# their own tag namespace.  A tag can be attached to many connections
# for that owner.
# ---------------------------------------------------


class Tag(models.Model):
    owner = models.ForeignKey(
        Person,
        on_delete=models.CASCADE,
        related_name="tags",
        help_text="The user (Person) who created this tag.",
    )
    name = models.CharField(max_length=50)
    color = models.CharField(max_length=7, default="#cccccc", help_text="Hex color like #FF0000")

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("owner", "name")
        ordering = ["name"]

    def __str__(self):
        return self.name


# ---------------------------------------------------
# Account wrapper – ties `auth_user` to a `Person`
# ---------------------------------------------------
class Account(models.Model):
    person = models.OneToOneField(
        Person,
        primary_key=True,
        on_delete=models.CASCADE,
        related_name="account",
    )
    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name="account",
    )
    verification_code = models.CharField(max_length=6, blank=True, default="")
    verification_code_expires_at = models.DateTimeField(null=True, blank=True)
    verification_code_attempts = models.PositiveSmallIntegerField(default=0)
    pending_login_email = models.EmailField(blank=True, null=True)
    login_email_change_code = models.CharField(max_length=6, blank=True, default="")
    login_email_change_code_expires_at = models.DateTimeField(null=True, blank=True)
    login_email_change_code_attempts = models.PositiveSmallIntegerField(default=0)
    timezone = models.CharField(
        max_length=64,
        default="UTC",
        help_text="IANA name from the device. Used to decide which calendar day is today.",
    )
    suspended = models.BooleanField(
        default=False,
        help_text="Deactivates the user and stops email verification from reactivating them.",
    )
    terms_version = models.CharField(max_length=20, blank=True, default="")
    terms_accepted_at = models.DateTimeField(null=True, blank=True)
    push_reminders = models.BooleanField(default=True, db_default=True)
    push_invites = models.BooleanField(default=True, db_default=True)

    def save(self, *args, **kwargs):
        fields = kwargs.get("update_fields")
        if fields is not None and "suspended" not in fields:
            return super().save(*args, **kwargs)
        was_suspended = (
            not self._state.adding
            and Account.objects.filter(pk=self.pk, suspended=True).exists()
        )
        super().save(*args, **kwargs)
        if self.suspended or was_suspended:
            self.user.is_active = not self.suspended
            User.objects.filter(pk=self.user_id).update(is_active=self.user.is_active)
        if self.suspended:
            from .views import _revoke_all_refresh_tokens

            _revoke_all_refresh_tokens(self.user)

    def __str__(self):
        return str(self.user)


class PushDevice(models.Model):
    """A phone that receives push notifications for `user` while its session lasts."""

    MAX_PER_USER = 5

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="push_devices")
    token = models.CharField(max_length=255, unique=True)
    last_seen = models.DateTimeField(default=timezone.now)
    receipt_id = models.CharField(max_length=64, blank=True, default="")

    def __str__(self):
        return f"Push device {self.pk} of user {self.user_id}"

    @staticmethod
    def expiry_cutoff():
        return timezone.now() - settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"]


def delete_user_account(user):
    """Delete a user with their profile and everything attached to either."""
    from .views import _revoke_all_refresh_tokens

    with transaction.atomic(using=router.db_for_write(User, instance=user)):
        # Cascades to manual contacts, connections, interactions, gallery photos, tags, and blocks.
        Person.objects.filter(account__user=user).delete()
        # Token rows outlive the user (user FK is SET_NULL), so revoke first.
        _revoke_all_refresh_tokens(user)
        # Cascades to events and notifications.
        user.delete()


# ---------------------------------------------------
# Connection (replaces old Contact model)
# ---------------------------------------------------
class Connection(models.Model):
    PENDING = "pending"
    ACCEPTED = "accepted"
    DECLINED = "declined"

    STATUS_CHOICES = [
        (PENDING, "Pending"),
        (ACCEPTED, "Accepted"),
        (DECLINED, "Declined"),
    ]

    owner = models.ForeignKey(
        Person,
        on_delete=models.CASCADE,
        related_name="connections",
        help_text="Person who owns this connection entry (the list it appears in).",
    )
    target = models.ForeignKey(
        Person,
        on_delete=models.CASCADE,
        related_name="connected_to",
        help_text="The person this entry points to.",
    )
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=PENDING)
    # Per-connection nickname and organisation labels – fully controlled by the owner
    nickname = models.CharField(max_length=100, blank=True, help_text="Personal nickname for this contact (owner-specific)")
    organization = models.CharField(max_length=255, blank=True, help_text="Organization label shown in this owner\'s contact list.")
    notes = models.TextField(blank=True, help_text="Private notes about this contact, scoped to the connection owner.")
    last_contact_date = models.DateField(
        null=True,
        blank=True,
        help_text="Latest interaction this person can see: their own, plus ones the other person shared.",
    )
    no_contact_threshold = models.IntegerField(
        null=True,
        blank=True,
        help_text="Number of days after which to generate a no-contact notification for this connection. Null means no notifications."
    )
    # Many-to-many tag assignments (owned by `owner` via Tag.owner)
    tags = models.ManyToManyField(
        "Tag",
        related_name="connections",
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("owner", "target")
        ordering = ["owner__first_name", "owner__last_name", "target__first_name"]

    def __str__(self):
        return f"{self.owner} ➜ {self.target} ({self.status})"

    @property
    def contact_since(self):
        """Day the no-contact count starts: the last interaction, else when the contact was added."""
        return self.last_contact_date or self.created_at.date()

    @property
    def is_mutual(self):
        """Both sides marked as accepted."""
        return (
            self.status == self.ACCEPTED
            and Connection.objects.filter(
                owner=self.target,
                target=self.owner,
                status=self.ACCEPTED,
            ).exists()
        )


# ---------------------------------------------------
# Interaction – now uses Person ↔ Person
# ---------------------------------------------------
class Interaction(models.Model):
    CALL = "call"
    MEETING = "meeting"
    MESSAGE = "message"
    EMAIL = "email"
    VIDEO_CALL = "video_call"
    SOCIAL = "social"
    OTHER = "other"

    INTERACTION_TYPE_CHOICES = [
        (CALL, "Phone Call"),
        (MEETING, "In-person Meeting"),
        (MESSAGE, "Message/Text"),
        (EMAIL, "Email"),
        (VIDEO_CALL, "Video Call"),
        (SOCIAL, "Social Media"),
        (OTHER, "Other"),
    ]

    actor = models.ForeignKey(
        Person, on_delete=models.CASCADE, related_name="interactions_made"
    )
    target = models.ForeignKey(
        Person, on_delete=models.CASCADE, related_name="interactions_received"
    )
    date = models.DateField()
    type = models.CharField(max_length=20, choices=INTERACTION_TYPE_CHOICES)
    notes = models.TextField(blank=True)
    # `notes` is the shared note. Each private note is visible only to its author.
    actor_private_note = models.TextField(blank=True)
    target_private_note = models.TextField(blank=True)
    # Personal (default): only the person who logged it can see it.
    # Shared: the other person sees it and can edit or delete it.
    shared = models.BooleanField(
        default=False,
        help_text="When true, the other person can see and change this interaction.",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-date", "-created_at"]

    def __str__(self):
        return f"{self.get_type_display()} {self.actor} → {self.target} on {self.date}"

    def save(self, *args, **kwargs):
        if self.shared:
            return super().save(*args, **kwargs)
        # Personal rows hold no shared text, so sharing later can't expose it.
        self.actor_private_note = "\n\n".join(t for t in (self.notes, self.actor_private_note) if t)
        self.notes = ""
        target_note, self.target_private_note = self.target_private_note, ""
        with transaction.atomic():
            super().save(*args, **kwargs)
            if target_note:
                self.keep_private_copy(self.target_id, target_note)

    def keep_private_copy(self, owner_id, note):
        """Give one side a personal copy of this interaction holding only their note."""
        Interaction.objects.create(
            actor_id=owner_id,
            target_id=self.target_id if owner_id == self.actor_id else self.actor_id,
            date=self.date,
            type=self.type,
            actor_private_note=note,
        )

def _latest_visible_interaction_date(owner_id, other_id):
    """Newest interaction `owner` can see with `other`.

    Their own logs count whether or not they shared them. The other person's
    log counts only when it was shared.
    """
    return Interaction.objects.filter(
        models.Q(actor_id=owner_id, target_id=other_id)
        | models.Q(actor_id=other_id, target_id=owner_id, shared=True)
    ).aggregate(latest=models.Max("date"))["latest"]


def recompute_last_contact_date(person_a_id, person_b_id):
    """Set each direction's last_contact_date from interactions that side can see.

    Uses queryset.update() so no Connection signals fire and updated_at is
    left untouched.
    """
    Connection.objects.filter(owner_id=person_a_id, target_id=person_b_id).update(
        last_contact_date=_latest_visible_interaction_date(person_a_id, person_b_id)
    )
    Connection.objects.filter(owner_id=person_b_id, target_id=person_a_id).update(
        last_contact_date=_latest_visible_interaction_date(person_b_id, person_a_id)
    )


@receiver(post_delete, sender=Interaction)
def _recompute_last_contact_after_interaction_delete(sender, instance, **kwargs):
    # Ids only: during a Person cascade the related rows may already be gone.
    recompute_last_contact_date(instance.actor_id, instance.target_id)


def are_mutually_connected(person_a_id, person_b_id):
    return Connection.objects.filter(
        models.Q(owner_id=person_a_id, target_id=person_b_id)
        | models.Q(owner_id=person_b_id, target_id=person_a_id),
        status=Connection.ACCEPTED,
    ).count() == 2


class ContactPhoto(models.Model):
    """A photo in the gallery two people share. The gallery is every row in either direction."""

    MAX_PER_GALLERY = 20
    MAX_PER_UPLOADER = 500

    uploader = models.ForeignKey(Person, on_delete=models.CASCADE, related_name="photos_uploaded")
    contact = models.ForeignKey(Person, on_delete=models.CASCADE, related_name="photos_received")
    image = models.ImageField(upload_to="contact_photos/")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"Photo {self.pk} from {self.uploader} to {self.contact}"

    @classmethod
    def between(cls, person_a_id, person_b_id):
        return cls.objects.filter(
            models.Q(uploader_id=person_a_id, contact_id=person_b_id)
            | models.Q(uploader_id=person_b_id, contact_id=person_a_id)
        )

    @classmethod
    def limit_error(cls, uploader_id, contact_id):
        """Why `uploader` can't add another photo to this gallery, or None."""
        if cls.between(uploader_id, contact_id).count() >= cls.MAX_PER_GALLERY:
            return f"A gallery holds up to {cls.MAX_PER_GALLERY} photos. Remove one to add another."
        if cls.objects.filter(uploader_id=uploader_id).count() >= cls.MAX_PER_UPLOADER:
            return f"You can upload up to {cls.MAX_PER_UPLOADER} photos. Remove one to add another."
        return None

    def save(self, *args, **kwargs):
        if not self.image._committed:
            # The app shrinks photos to 1600 px first, so anything far larger is refused.
            resize_profile_picture(self.image, max_size=1600, max_input_size=2048)
        super().save(*args, **kwargs)


@receiver(pre_delete, sender=ContactPhoto)
def _delete_contact_photo_from_storage(sender, instance, **kwargs):
    _safe_delete_storage_file(instance.image)


def disconnect_people(person_a_id, person_b_id):
    """Unshare the pair's interactions, drop their invites, photos, and places on each other's events, and remove the connection both ways."""
    pair = models.Q(actor_id=person_a_id, target_id=person_b_id) | models.Q(
        actor_id=person_b_id, target_id=person_a_id
    )
    for interaction in Interaction.objects.select_for_update().filter(pair, shared=True):
        interaction.shared = False
        interaction.save()
    Connection.objects.filter(
        models.Q(owner_id=person_a_id, target_id=person_b_id)
        | models.Q(owner_id=person_b_id, target_id=person_a_id)
    ).delete()
    # After the connections, so an invite or photo that was mid-creation is caught too.
    ContactPhoto.between(person_a_id, person_b_id).delete()
    EventInvite.objects.filter(
        models.Q(event__user__account__person_id=person_a_id, invitee_id=person_b_id)
        | models.Q(event__user__account__person_id=person_b_id, invitee_id=person_a_id)
    ).delete()
    Event.people.through.objects.filter(
        models.Q(event__user__account__person_id=person_a_id, person_id=person_b_id)
        | models.Q(event__user__account__person_id=person_b_id, person_id=person_a_id)
    ).delete()


class Block(models.Model):
    blocker = models.ForeignKey(Person, on_delete=models.CASCADE, related_name="blocks_made")
    blocked = models.ForeignKey(Person, on_delete=models.CASCADE, related_name="blocks_received")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("blocker", "blocked")
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.blocker} blocked {self.blocked}"


def blocked_person_ids(person_id):
    """Ids of everyone this person blocked or was blocked by."""
    rows = Block.objects.filter(
        models.Q(blocker_id=person_id) | models.Q(blocked_id=person_id)
    ).values_list("blocker_id", "blocked_id")
    return {blocked if blocker == person_id else blocker for blocker, blocked in rows}


class Report(models.Model):
    REASON_CHOICES = [
        ("harassment", "Harassment or bullying"),
        ("inappropriate", "Inappropriate content"),
        ("impersonation", "Impersonation"),
        ("spam", "Spam or scam"),
        ("other", "Something else"),
    ]

    # SET_NULL keeps the evidence in `content` after either account is deleted.
    reporter = models.ForeignKey(
        Person, null=True, blank=True, on_delete=models.SET_NULL, related_name="reports_made"
    )
    reported = models.ForeignKey(
        Person, null=True, blank=True, on_delete=models.SET_NULL, related_name="reports_received"
    )
    reason = models.CharField(max_length=20, choices=REASON_CHOICES)
    content = models.JSONField(default=dict, blank=True, help_text="Copy of what was reported.")
    photo = models.ImageField(upload_to="report_photos/", null=True, blank=True)
    resolved = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Report {self.pk}: {self.get_reason_display()}"


@receiver(pre_delete, sender=Report)
def _delete_report_photo_from_storage(sender, instance, **kwargs):
    _safe_delete_storage_file(instance.photo)
