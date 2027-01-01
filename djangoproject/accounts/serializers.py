import json
import logging
import os
from datetime import datetime, timedelta

from django.contrib.auth.models import User
from django.core.files.base import ContentFile
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils.datastructures import MultiValueDict
from rest_framework import serializers
from rest_framework.exceptions import APIException
from .models import (
    Block,
    Person,
    Account,
    Connection,
    ContactPhoto,
    Interaction,
    Report,
    Event,
    EventInvite,
    Notification,
    Tag,
    are_mutually_connected,
    blocked_person_ids,
)
from . import push
from .content_filter import BLOCKED_MESSAGE, has_blocked_terms
from .dates import UNDERAGE_MESSAGE, UTC, is_underage, today_for_request
from .image_utils import validate_image_upload

logger = logging.getLogger(__name__)


# -------------------------------------------------------------------
# Visibility helpers
# -------------------------------------------------------------------
_REQUESTER_PERSON_KEY = "_requester_person"
_MUTUAL_PERSON_IDS_KEY = "_mutual_person_ids"
_BLOCKED_PERSON_IDS_KEY = "_blocked_person_ids"


def get_requester_person(context):
    """Return (and cache on the context) the requesting user's Person, or None."""
    if _REQUESTER_PERSON_KEY in context:
        return context[_REQUESTER_PERSON_KEY]
    request = context.get("request")
    user = getattr(request, "user", None)
    person = None
    if user is not None and user.is_authenticated:
        account = getattr(user, "account", None)
        person = getattr(account, "person", None) if account else None
    context[_REQUESTER_PERSON_KEY] = person
    return person


def _mutual_person_ids(context, requester):
    """Ids of people with an accepted connection in BOTH directions with requester."""
    cached = context.get(_MUTUAL_PERSON_IDS_KEY)
    if cached is None:
        cached = set(
            Connection.objects.filter(
                owner=requester,
                status=Connection.ACCEPTED,
                target__connections__target=requester,
                target__connections__status=Connection.ACCEPTED,
            ).values_list("target_id", flat=True)
        )
        context[_MUTUAL_PERSON_IDS_KEY] = cached
    return cached


def can_view_person_details(context, person):
    """Full person details are visible to: themself, the owner of a manual
    contact, and mutually accepted connections."""
    requester = get_requester_person(context)
    if requester is None or person is None:
        return False
    if person.id == requester.id or person.owner_id == requester.id:
        return True
    return person.id in _mutual_person_ids(context, requester)


def _copy_input_data(data):
    """Mutable copy of request data that doesn't deep-copy uploaded files.

    ``QueryDict.copy()`` deep-copies values, which crashes on uploads large
    enough to be spooled to a temporary file.
    """
    if hasattr(data, "lists"):
        return MultiValueDict({key: list(values) for key, values in data.lists()})
    return dict(data)


def _decode_json_list(mutable_data, key):
    """Multipart clients send list fields as a single JSON string; expand it."""
    value = mutable_data.get(key)
    if not isinstance(value, str):
        return
    try:
        parsed = json.loads(value)
    except (TypeError, ValueError):
        return
    if not isinstance(parsed, list):
        return
    if isinstance(mutable_data, MultiValueDict):
        mutable_data.setlist(key, parsed)
    else:
        mutable_data[key] = parsed


def _profile_picture_url(context, person):
    if not person.profile_picture:
        return None
    request = context.get("request")
    if request is not None:
        return request.build_absolute_uri(person.profile_picture.url)
    return person.profile_picture.url


# -------------------------------------------------------------------
# Person / Account
# -------------------------------------------------------------------
class PersonSerializer(serializers.ModelSerializer):
    """Person representation that hides contact details from non-connections.

    Limited shape keeps every key (blanked) so clients can render safely;
    ``details_visible`` tells the client which shape it received.
    """

    is_app_user = serializers.BooleanField(read_only=True)
    profile_picture_url = serializers.SerializerMethodField()

    def get_profile_picture_url(self, obj):
        return _profile_picture_url(self.context, obj)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        visible = can_view_person_details(self.context, instance)
        if visible:
            if instance.is_app_user:
                data["email"] = instance.contact_email or ""
            else:
                data["email"] = data.get("email") or ""
        else:
            data.update({
                "email": "",
                "phone": "",
                "organization": "",
                "location": "",
                "birthday": None,
                "extra_contacts": [],
            })
        data["details_visible"] = visible
        return data

    class Meta:
        model = Person
        fields = (
            "id",
            "first_name",
            "last_name",
            "email",
            "phone",
            "organization",
            "location",
            "birthday",
            "extra_contacts",
            "is_app_user",
            "profile_picture_url",
        )
        read_only_fields = ("id", "is_app_user")


# -------------------------------------------------------------------
# User search – expose connection status
# -------------------------------------------------------------------
class UserSearchSerializer(serializers.ModelSerializer):
    connection_status = serializers.SerializerMethodField()
    person_id = serializers.SerializerMethodField()
    profile_picture_url = serializers.SerializerMethodField()

    def get_profile_picture_url(self, user):
        account = getattr(user, "account", None)
        if account is None:
            return None
        return _profile_picture_url(self.context, account.person)

    def get_person_id(self, user):
        """Person pk for Connection.target_person_id (differs from User.pk)."""
        account = getattr(user, "account", None)
        if account is None:
            return None
        return account.person_id

    def get_connection_status(self, user):
        request_user = self.context['request'].user
        try:
            request_person = request_user.account.person
        except Exception:
            return None

        if not hasattr(self, "_connection_lookup"):
            outgoing_map = {}
            incoming_map = {}

            outgoing_connections = Connection.objects.filter(
                owner=request_person,
                target__account__user__isnull=False,
            ).select_related("target__account__user")
            for connection in outgoing_connections:
                target_user_id = getattr(connection.target.account.user, "id", None)
                if target_user_id is not None:
                    outgoing_map[target_user_id] = connection

            incoming_connections = Connection.objects.filter(
                target=request_person,
                owner__account__user__isnull=False,
            ).select_related("owner__account__user")
            for connection in incoming_connections:
                owner_user_id = getattr(connection.owner.account.user, "id", None)
                if owner_user_id is not None:
                    incoming_map[owner_user_id] = connection

            self._connection_lookup = {
                "outgoing": outgoing_map,
                "incoming": incoming_map,
            }

        outgoing = self._connection_lookup["outgoing"].get(user.id)
        incoming = self._connection_lookup["incoming"].get(user.id)

        if not outgoing and not incoming:
            return {'status': 'none'}
        return {
            'status': outgoing.status if outgoing else 'none',
            'incoming_status': incoming.status if incoming else 'none',
            'is_mutual': bool(outgoing and incoming and outgoing.status == Connection.ACCEPTED and incoming.status == Connection.ACCEPTED)
        }

    class Meta:
        model = User
        fields = (
            'id',
            'person_id',
            'first_name',
            'last_name',
            'profile_picture_url',
            'connection_status',
        )
        read_only_fields = fields

# -------------------------------------------------------------------
# Tag
# -------------------------------------------------------------------


def _get_or_create_tag(owner, name):
    name = (name or "").strip()
    if not name:
        return None
    try:
        return Tag.objects.get_or_create(owner=owner, name=name)[0]
    except IntegrityError:
        return Tag.objects.get(owner=owner, name=name)


class TagSerializer(serializers.ModelSerializer):
    name = serializers.CharField(max_length=50)

    class Meta:
        model = Tag
        fields = ("id", "name", "color")

    def validate_name(self, value):
        value = (value or "").strip()
        if not value:
            raise serializers.ValidationError("This field may not be blank.")
        instance = self.instance
        if instance is None:
            return value
        owner = instance.owner
        qs = Tag.objects.filter(owner=owner, name=value).exclude(pk=instance.pk)
        if qs.exists():
            raise serializers.ValidationError("A tag with this name already exists.")
        return value

# -------------------------------------------------------------------
# Connection (replaces Contact)
# -------------------------------------------------------------------
class ConnectionSerializer(serializers.ModelSerializer):
    # Fields for app user connection
    target_person_id = serializers.IntegerField(write_only=True, required=False)
    profile_picture = serializers.ImageField(
        required=False, allow_null=True, validators=[validate_image_upload]
    )
    
    # Fields for manual contact creation
    first_name = serializers.CharField(write_only=True, required=False)
    last_name = serializers.CharField(write_only=True, required=False, allow_blank=True)
    email = serializers.EmailField(write_only=True, required=False, allow_blank=True)
    phone = serializers.CharField(write_only=True, required=False, allow_blank=True)
    extra_contacts = serializers.ListField(
        child=serializers.DictField(), write_only=True, required=False
    )
    birthday = serializers.DateField(write_only=True, required=False, allow_null=True)
    location = serializers.CharField(write_only=True, required=False, allow_blank=True)
    notes = serializers.CharField(required=False, allow_blank=True)
    tags = serializers.ListField(
        write_only=True, required=False, child=serializers.CharField(max_length=50)
    )
    nickname = serializers.CharField(required=False, allow_blank=True)

    # Read-only fields
    target = PersonSerializer(read_only=True)
    owner = serializers.SerializerMethodField(read_only=True)
    is_mutual = serializers.BooleanField(read_only=True)

    def get_owner(self, obj):
        return {
            "id": obj.owner.id,
            "first_name": obj.owner.first_name,
            "last_name": obj.owner.last_name,
            "profile_picture_url": _profile_picture_url(self.context, obj.owner),
        }

    def to_internal_value(self, data):
        """Ignore URL-like profile_picture strings; only accept file uploads."""
        mutable_data = _copy_input_data(data)
        profile_picture = mutable_data.get("profile_picture")
        if isinstance(profile_picture, str):
            mutable_data.pop("profile_picture", None)
        sent_lists = [key for key in ("extra_contacts", "tags") if key in mutable_data]
        for key in ("extra_contacts", "tags"):
            _decode_json_list(mutable_data, key)
        # Multipart treats an empty list as "field omitted", which would leave the old tags.
        internal = super().to_internal_value(mutable_data)
        for key in sent_lists:
            if key not in internal:
                internal[key] = []
        return internal

    def validate(self, attrs):
        # Normalize blank numeric fields
        if attrs.get('no_contact_threshold') in ['', None]:
            attrs['no_contact_threshold'] = None
        # Normalize blank date fields
        if attrs.get('birthday') == '':
            attrs['birthday'] = None
        if 'location' in attrs:
            from .cities import normalize_location

            current = ""
            if self.instance is not None:
                current = (self.instance.target.location or "").strip()
            value = " ".join((attrs.get("location") or "").split())
            # Leave an older free-text location alone until the owner edits it.
            if value == current:
                attrs["location"] = current
            else:
                try:
                    attrs["location"] = normalize_location(value)
                except ValueError as exc:
                    raise serializers.ValidationError({"location": str(exc)}) from exc

        request = self.context.get("request")
        try:
            requester = request.user.account.person
        except Exception:
            requester = None

        has_first = "first_name" in attrs
        has_target = "target_person_id" in attrs
        if self.instance is None and not has_first and not has_target:
            raise serializers.ValidationError(
                "Provide first_name for a manual contact or target_person_id for an app user."
            )

        # For manual contacts, first_name is required
        if has_first:
            if not attrs['first_name'].strip():
                raise serializers.ValidationError({'first_name': 'First name is required'})
            return attrs

        # For app-user / existing-person connections, ensure the target is
        # either an app user or a manual contact owned by the requester.
        if 'target_person_id' in attrs:
            try:
                target = Person.objects.select_related("account").get(id=attrs['target_person_id'])
            except Person.DoesNotExist:
                raise serializers.ValidationError({'target_person_id': 'Person does not exist'})

            if requester is None:
                raise serializers.ValidationError({'target_person_id': 'Unable to resolve your profile'})
            if attrs["target_person_id"] == requester.id:
                raise serializers.ValidationError(
                    {"target_person_id": "You cannot connect to yourself."}
                )

            if target.id in blocked_person_ids(requester.id) or (
                not target.is_app_user and getattr(target, "owner_id", None) != requester.id
            ):
                raise serializers.ValidationError(
                    {'target_person_id': 'You cannot connect to this contact.'}
                )
        return attrs

    def create(self, validated_data):
        owner_person: Person = self.context["request"].user.account.person

        # Extract organization override early if present (for connection-specific label)
        conn_org_override = validated_data.pop("organization", "")
        tag_names = validated_data.pop("tags", [])

        # Handle manual contact creation
        if 'first_name' in validated_data:
            target_person = Person.objects.create(
                owner=owner_person,  # Set the owner for manual contacts
                first_name=validated_data.pop('first_name'),
                last_name=validated_data.pop('last_name', ''),
                email=validated_data.pop('email', ''),
                phone=validated_data.pop('phone', ''),
                birthday=validated_data.pop('birthday', None),
                location=validated_data.pop('location', ''),
                extra_contacts=validated_data.pop('extra_contacts', []),
                profile_picture=validated_data.pop('profile_picture', None),
            )
        else:
            # Handle app user connection
            target_id = validated_data.pop("target_person_id")
            target_person = Person.objects.get(id=target_id)

        nickname = validated_data.pop("nickname", "")
        conn_defaults = {
            "status": Connection.PENDING if target_person.is_app_user else Connection.ACCEPTED,
            "organization": conn_org_override,
            "nickname": nickname,
        }
        for key in ("notes", "no_contact_threshold"):
            if key in validated_data:
                conn_defaults[key] = validated_data.pop(key)
        for key in (
            "last_name",
            "email",
            "phone",
            "extra_contacts",
            "birthday",
            "location",
            "profile_picture",
            "target_person_id",
            "first_name",
        ):
            validated_data.pop(key, None)

        try:
            with transaction.atomic():
                conn, created = Connection.objects.get_or_create(
                    owner=owner_person,
                    target=target_person,
                    defaults=conn_defaults,
                )
        except IntegrityError:
            # A second request for the same pair lost the race. Use the row that won.
            conn = Connection.objects.get(owner=owner_person, target=target_person)
            created = False
        # Only new requests push, so reopening a declined one can't be used to pester.
        if created and conn.status == Connection.PENDING:
            push.notify_connection_request(target_person.account.user_id)
        # A declined row is the same pair. Re-adding must open it again.
        if not created and conn.status == Connection.DECLINED:
            conn.status = Connection.PENDING if target_person.is_app_user else Connection.ACCEPTED
            conn.save(update_fields=["status"])

        # If connection existed and we provided a new organization override, update it
        if conn_org_override and conn.organization != conn_org_override:
            conn.organization = conn_org_override
            conn.save(update_fields=["organization"])

        # Handle tag assignments (only if the request included any)
        if tag_names:
            tag_objs = [
                t for t in (_get_or_create_tag(owner_person, n) for n in tag_names) if t is not None
            ]
            conn.tags.set(tag_objs)
        if conn.status == Connection.ACCEPTED:
            from .models import recompute_last_contact_date

            recompute_last_contact_date(owner_person.id, target_person.id)
        return conn

    def update(self, instance, validated_data):
        """Handle updates for both manual contacts and app-user connections.

        Manual contact edits (first_name, email, etc.) should modify the linked
        Person record.  For app-user connections these fields are ignored.
        """
        # Keep a reference to target person before popping fields
        target_person = instance.target

        # Fields that belong to the Person model (only editable for manual contacts)
        person_fields = [
            "first_name",
            "last_name",
            "email",
            "phone",
            "birthday",
            "location",
            "extra_contacts",
            "profile_picture",
        ]

        # Determine if this is a manual contact (target.person.owner == connection.owner)
        is_manual = getattr(target_person, "owner", None) == instance.owner

        if is_manual:
            # Skip profile_picture if it's an existing URL string (not new upload)
            if 'profile_picture' in validated_data and isinstance(validated_data['profile_picture'], str):
                validated_data.pop('profile_picture')

            # Apply person field updates and remove them from validated_data so
            # the Connection model isn't affected by unknown attrs.
            for field in person_fields:
                if field in validated_data:
                    setattr(target_person, field, validated_data.pop(field))
            target_person.save()
        else:
            validated_data.pop("location", None)

        # Organization and nickname override – always editable by the connection owner
        if "organization" in validated_data:
            instance.organization = validated_data.pop("organization")
        if "nickname" in validated_data:
            instance.nickname = validated_data.pop("nickname")

        # Handle tag updates (owner scoped)
        if "tags" in validated_data:
            tag_names = validated_data.pop("tags")
            owner = instance.owner
            tag_objs = [
                t for t in (_get_or_create_tag(owner, name) for name in tag_names) if t is not None
            ]
            instance.tags.set(tag_objs)

        return super().update(instance, validated_data)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        requester = get_requester_person(self.context)
        target = instance.target
        target_org = (target.organization or "") if can_view_person_details(self.context, target) else ""

        if requester is None or instance.owner_id != requester.id:
            # Owner-scoped labels/notes are private to the connection owner.
            data.update({
                "notes": "",
                "nickname": "",
                "tags": [],
                "organization": "",
                "effective_organization": target_org,
                "no_contact_threshold": None,
                "last_contact_date": None,
                "extra_contacts": [],
            })
            return data

        data["tags"] = [tag.name for tag in instance.tags.all()]
        data["effective_organization"] = instance.organization or target_org
        data["nickname"] = instance.nickname or ""
        # Backward compatibility for legacy manual contacts that stored notes on Person.
        if not data.get("notes") and target.owner_id == requester.id:
            data["notes"] = target.notes or ""
        return data

    class Meta:
        model = Connection
        fields = (
            "id",
            "target_person_id",
            "first_name",
            "last_name",
            "email",
            "phone",
            "birthday",
            "location",
            "notes",
            "nickname",
            "organization",
            "tags",
            "target",
            "owner",
            "status",
            "is_mutual",
            "created_at",
            "last_contact_date",
            "no_contact_threshold",
            "extra_contacts",
            "profile_picture",
        )
        read_only_fields = ("id", "owner", "status", "is_mutual", "created_at", "last_contact_date")


# -------------------------------------------------------------------
# Interaction
# -------------------------------------------------------------------
class PrivateNoteField(serializers.CharField):
    """Reads the caller's own private note on an interaction."""

    def get_attribute(self, instance):
        person_id = getattr(get_requester_person(self.context), "id", None)
        if person_id == instance.actor_id:
            return instance.actor_private_note
        if person_id == instance.target_id:
            return instance.target_private_note
        return ""


class InteractionSerializer(serializers.ModelSerializer):
    actor = PersonSerializer(read_only=True)
    target = PersonSerializer(read_only=True)
    actor_person_id = serializers.IntegerField(write_only=True, required=False, allow_null=True)
    target_person_id = serializers.IntegerField(write_only=True, required=False)
    type_display = serializers.SerializerMethodField(read_only=True)
    private_note = PrivateNoteField(required=False, allow_blank=True)

    def get_type_display(self, obj):
        if hasattr(obj, 'get_type_display'):
            return obj.get_type_display()
        # During validation/creation, obj might be a dict
        return dict(Interaction.INTERACTION_TYPE_CHOICES).get(obj.get('type', obj) if isinstance(obj, dict) else obj, '')

    def validate_date(self, value):
        request = self.context.get("request")
        if request is None:
            return value
        today = today_for_request(request)
        # One day of slack so a save at midnight isn't rejected.
        if value > today + timedelta(days=1):
            raise serializers.ValidationError("Interaction date cannot be in the future.")
        return value

    def _check_shared_notes(self, notes):
        if has_blocked_terms(notes):
            raise serializers.ValidationError({"notes": [BLOCKED_MESSAGE]})

    def _check_can_share(self, actor_id, target_id):
        if not are_mutually_connected(actor_id, target_id) or target_id in blocked_person_ids(actor_id):
            raise serializers.ValidationError("You can only share interactions with a connected contact.")

    def validate(self, attrs):
        if "private_note" in attrs:
            is_target = (
                self.instance is not None
                and get_requester_person(self.context).id != self.instance.actor_id
            )
            attrs["target_private_note" if is_target else "actor_private_note"] = attrs.pop("private_note")

        # Actor and target are fixed once an interaction exists.
        if self.instance is not None:
            attrs.pop("actor_person_id", None)
            attrs.pop("target_person_id", None)
            if attrs.get("shared", self.instance.shared):
                self._check_can_share(self.instance.actor_id, self.instance.target_id)
                self._check_shared_notes(attrs.get("notes", self.instance.notes))
            return attrs

        if "target_person_id" not in attrs:
            raise serializers.ValidationError({"target_person_id": ["This field is required."]})

        request = self.context.get("request")
        if not request:
            return attrs

        actor_person = request.user.account.person
        target_id = attrs.get("target_person_id")
        if not Person.objects.filter(id=target_id).exists():
            raise serializers.ValidationError({"target_person_id": "Person does not exist."})

        has_connection = Connection.objects.filter(
            owner=actor_person,
            target_id=target_id,
            status=Connection.ACCEPTED,
        ).exists()
        if not has_connection:
            raise serializers.ValidationError("You need an accepted connection before logging an interaction.")
        if attrs.get("shared"):
            self._check_can_share(actor_person.id, target_id)
            self._check_shared_notes(attrs.get("notes", ""))
        return attrs

    def create(self, validated_data):
        validated_data.pop("actor_person_id", None)
        target_id = validated_data.pop("target_person_id")
        actor_person = self.context["request"].user.account.person
        target_person = Person.objects.get(id=target_id)
        return Interaction.objects.create(actor=actor_person, target=target_person, **validated_data)

    class Meta:
        model = Interaction
        fields = (
            "id",
            "actor_person_id",
            "target_person_id",
            "actor",
            "target",
            "date",
            "type",
            "type_display",
            "notes",
            "private_note",
            "shared",
            "created_at",
        )
        read_only_fields = ("id", "actor", "target", "created_at", "type_display")


# -------------------------------------------------------------------
# Dashboard bits (existing)
# -------------------------------------------------------------------
class EventInviteSerializer(serializers.ModelSerializer):
    person_id = serializers.IntegerField(source="invitee_id")

    class Meta:
        model = EventInvite
        fields = ("person_id", "status")


class GuestEventSerializer(serializers.ModelSerializer):
    """What an invited guest sees. Never add the owner's notes, people, or tags."""

    display_title = serializers.CharField(source="title", read_only=True)
    host = serializers.SerializerMethodField()
    guests = serializers.SerializerMethodField()
    invite_status = serializers.SerializerMethodField()

    def _display_person(self, person):
        # Other guests may be strangers, so only the name and photo go out.
        return {
            "id": person.id,
            "first_name": person.first_name,
            "last_name": person.last_name,
            "profile_picture_url": _profile_picture_url(self.context, person),
        }

    def get_host(self, obj):
        return self._display_person(obj.user.account.person)

    def get_guests(self, obj):
        """Other guests who accepted, shown only to a guest who accepted too."""
        if self.get_invite_status(obj) != EventInvite.ACCEPTED:
            return []
        viewer = get_requester_person(self.context)
        if _BLOCKED_PERSON_IDS_KEY not in self.context:
            self.context[_BLOCKED_PERSON_IDS_KEY] = blocked_person_ids(viewer.id)
        hidden = self.context[_BLOCKED_PERSON_IDS_KEY] | {viewer.id}
        return [
            self._display_person(invite.invitee)
            for invite in sorted(obj.invites.all(), key=lambda invite: invite.id)
            if invite.status == EventInvite.ACCEPTED
            and invite.invitee_id not in hidden
            and hasattr(invite.invitee, "account")
            and not invite.invitee.account.suspended
        ]

    def get_invite_status(self, obj):
        guest = get_requester_person(self.context)
        return next(invite.status for invite in obj.invites.all() if invite.invitee_id == guest.id)

    def to_representation(self, instance):
        # Same keys as the owner's shape so event cards and the calendar render it.
        # Tags here are the guest's own, never the host's.
        guest = get_requester_person(self.context)
        invite = next(invite for invite in instance.invites.all() if invite.invitee_id == guest.id)
        tags = TagSerializer(invite.tags.all(), many=True, context=self.context).data
        return {**super().to_representation(instance), "notes": "", "people": [], "tags": tags}

    class Meta:
        model = Event
        fields = ("id", "start_date", "end_date", "type", "title", "display_title", "guest_note", "host", "guests", "invite_status")


class EventSerializer(serializers.ModelSerializer):
    people = PersonSerializer(many=True, read_only=True)
    people_ids = serializers.ListField(
        child=serializers.IntegerField(),
        write_only=True,
        required=False,
        allow_empty=True,
    )
    tags = TagSerializer(many=True, read_only=True)
    tag_ids = serializers.ListField(
        child=serializers.IntegerField(),
        write_only=True,
        required=False,
        allow_empty=True,
    )
    title = serializers.CharField(max_length=255)
    start_date = serializers.DateField()
    end_date = serializers.DateField(allow_null=True, required=False)
    display_title = serializers.CharField(source="title", read_only=True)
    invites = EventInviteSerializer(many=True, read_only=True)

    def to_representation(self, instance):
        # Lists mix owned and invited events, so the guest shape is chosen here for every caller.
        if instance.user_id != self.context["request"].user.id:
            if not hasattr(self, "_guest_serializer"):
                self._guest_serializer = GuestEventSerializer(context=self.context)
            return self._guest_serializer.to_representation(instance)
        return super().to_representation(instance)

    def validate_guest_note(self, value):
        if has_blocked_terms(value):
            raise serializers.ValidationError(BLOCKED_MESSAGE)
        return value

    def _get_owner_person(self):
        request = self.context.get("request")
        if not request or not hasattr(request.user, "account"):
            return None
        return request.user.account.person

    def _resolve_people(self, people_ids):
        owner_person = self._get_owner_person()
        if owner_person is None:
            return Person.objects.none()
        connection_target_ids = Connection.objects.filter(
            owner=owner_person,
            status=Connection.ACCEPTED,
        ).values_list("target_id", flat=True)
        return Person.objects.filter(id__in=people_ids).filter(
            Q(id__in=connection_target_ids) | Q(id=owner_person.id)
        )

    def _resolve_tags(self, tag_ids):
        owner_person = self._get_owner_person()
        if owner_person is None:
            return Tag.objects.none()
        return Tag.objects.filter(owner=owner_person, id__in=tag_ids)

    def update(self, instance, validated_data):
        people = None
        tags = None

        # Update people if people_ids is provided
        if 'people_ids' in validated_data:
            people_ids = validated_data.pop('people_ids')
            people = self._resolve_people(people_ids)
            if people.count() != len(set(people_ids)):
                raise serializers.ValidationError({"people_ids": "One or more people are not valid for this user."})

        # Update all other fields
        tag_ids = validated_data.pop('tag_ids', None)
        if tag_ids is not None:
            tags = self._resolve_tags(tag_ids)
            if tags.count() != len(set(tag_ids)):
                raise serializers.ValidationError({"tag_ids": "One or more tags are not valid for this user."})

        for field, value in validated_data.items():
            setattr(instance, field, value)

        instance.save()
        if people is not None:
            instance.people.set(people)
            instance.invites.exclude(invitee__in=people).delete()

        if tags is not None:
            instance.tags.set(tags)
        return instance

    def create(self, validated_data):
        people_ids = validated_data.pop('people_ids', [])
        tag_ids = validated_data.pop('tag_ids', [])
        people = self._resolve_people(people_ids)
        if people.count() != len(set(people_ids)):
            raise serializers.ValidationError({"people_ids": "One or more people are not valid for this user."})

        tags = self._resolve_tags(tag_ids)
        if tags.count() != len(set(tag_ids)):
            raise serializers.ValidationError({"tag_ids": "One or more tags are not valid for this user."})

        event = Event.objects.create(**validated_data)
        if people_ids:
            event.people.set(people)
        if tag_ids:
            event.tags.set(tags)
        return event

    class Meta:
        model = Event
        fields = (
            "id",
            "start_date",
            "end_date",
            "type",
            "title",
            "display_title",
            "notes",
            "guest_note",
            "invites",
            "people",  # nested read-only data
            "people_ids",
            "tags",
            "tag_ids",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at", "tags", "people")

    def validate(self, attrs):
        start = attrs.get("start_date", getattr(self.instance, "start_date", None) if self.instance else None)
        end = attrs.get("end_date", getattr(self.instance, "end_date", None) if self.instance else None)
        if end and start and end < start:
            raise serializers.ValidationError({"end_date": "End date cannot be before start_date"})
        if self.instance and has_blocked_terms(attrs.get("title")) and self.instance.invites.exists():
            raise serializers.ValidationError({"title": [BLOCKED_MESSAGE]})
        return super().validate(attrs)


class NotificationSerializer(serializers.ModelSerializer):
    person = PersonSerializer(read_only=True)
    person_id = serializers.IntegerField(write_only=True, required=False, allow_null=True)
    daysSince = serializers.SerializerMethodField()
    connection_id = serializers.SerializerMethodField()
    daysUntil = serializers.SerializerMethodField()

    def get_daysSince(self, obj):
        # For NO_CONTACT notifications, base the count on the current connection's last_contact_date
        if obj.type == Notification.NO_CONTACT and obj.person:
            request = self.context.get("request")
            if request and hasattr(request.user, "account"):
                owner_person = request.user.account.person
                conn = Connection.objects.filter(owner=owner_person, target=obj.person).first()
                if conn and conn.last_contact_date:
                    return (self._today() - conn.last_contact_date).days
        # Fallback: use the notification's stored date
        if obj.date:
            return (self._today() - obj.date).days
        return None

    def _today(self):
        request = self.context.get("request")
        if request is None:
            return datetime.now(UTC).date()
        return today_for_request(request)

    def get_daysUntil(self, obj):
        """Return days until the event date for UPCOMING_EVENT notifications."""
        if obj.type == Notification.UPCOMING_EVENT:
            # Prefer the event relation, fallback to stored date field
            event_date = None
            if obj.event and hasattr(obj.event, 'start_date'):
                event_date = obj.event.start_date
            elif obj.date:
                event_date = obj.date  # legacy fallback
            if event_date:
                return (event_date - self._today()).days
        return None

    def get_connection_id(self, obj):
        """Return the Connection id between request user and person (if any)"""
        # We need request in context; return None if missing
        request = self.context.get("request")
        if not request or not obj.person:
            return None

        try:
            owner_person = request.user.account.person
        except Exception:
            return None

        conn = Connection.objects.filter(owner=owner_person, target=obj.person).first()
        return conn.id if conn else None

    # Ensure the main message reflects current days-since value for NO_CONTACT
    def to_representation(self, instance):
        data = super().to_representation(instance)
        if instance.type == Notification.EVENT_INVITE and instance.event and instance.person:
            data["message"] = instance.invite_message()
            data["event_title"] = instance.event.title
            data["date"] = instance.event.start_date and instance.event.start_date.isoformat()
        if instance.type == Notification.NO_CONTACT and instance.person:
            days = data.get("daysSince")
            if days is not None:
                first_name = instance.person.first_name or "them"
                day_label = "day" if days == 1 else "days"
                data["message"] = f"You haven't talked to {first_name} in {days} {day_label} – reach out!"
        # Dynamically adjust UPCOMING_EVENT message so the relative days stay accurate
        if instance.type == Notification.UPCOMING_EVENT:
            days = data.get("daysUntil")
            if days is not None:
                # If the event relation exists, use its title/person to craft message if not already appropriate
                title = instance.event.title if instance.event else "Event"
                if days > 0:
                    day_label = "day" if days == 1 else "days"
                    data["message"] = f"{title} is in {days} {day_label}"
                elif days == 0:
                    data["message"] = f"{title} is today"
                else:
                    days_ago = -days
                    day_label = "day" if days_ago == 1 else "days"
                    data["message"] = f"{title} was {days_ago} {day_label} ago"
        return data

    class Meta:
        model = Notification
        fields = (
            "id",
            "type",
            "message",
            "event",
            "person",
            "person_id",
            "date",
            "daysSince",
            "connection_id",
            "daysUntil",
            "created_at",
        )


class DashboardSerializer(serializers.Serializer):
    user = serializers.SerializerMethodField()
    events = serializers.SerializerMethodField()
    notifications = NotificationSerializer(many=True)

    def get_user(self, obj):
        user = self.context["request"].user
        return {
            "id": user.id,
            "first_name": user.first_name,
            "last_name": user.last_name,
            "email": user.email,
        }

    def get_events(self, obj):
        events = obj.get("events", []) if isinstance(obj, dict) else []
        result = []
        for event in events:
            if isinstance(event, dict):
                result.append(event)
            else:
                result.append(EventSerializer(event, context=self.context).data)
        return result

    class Meta:
        fields = ("user", "events", "notifications")


# -------------------------------------------------------------------
# Current user profile
# -------------------------------------------------------------------
class UserProfileSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    first_name = serializers.CharField(required=False, allow_blank=True)
    last_name = serializers.CharField(required=False, allow_blank=True)
    email = serializers.EmailField(required=False, allow_blank=True, read_only=True)
    login_email = serializers.EmailField(required=False, allow_blank=True, read_only=True)
    contact_email = serializers.EmailField(required=False, allow_blank=True, allow_null=True)

    def validate_contact_email(self, value):
        if value is None:
            return ""
        return value
    phone = serializers.CharField(required=False, allow_blank=True)
    birthday = serializers.DateField(required=False, allow_null=True)
    organization = serializers.CharField(required=False, allow_blank=True)
    location = serializers.CharField(required=False, allow_blank=True)

    def validate_birthday(self, value):
        if value and is_underage(value):
            raise serializers.ValidationError(UNDERAGE_MESSAGE)
        return value

    def validate_location(self, value):
        from .cities import normalize_location

        current = ""
        if self.instance is not None:
            current = (self.instance.location or "").strip()
        value = " ".join((value or "").split())
        # Leave an older free-text location alone until the person edits it.
        if value == current:
            return current
        try:
            return normalize_location(value)
        except ValueError as exc:
            raise serializers.ValidationError(str(exc)) from exc

    def validate(self, attrs):
        # The app resends unchanged names on every save, so only check edits.
        for field in ("first_name", "last_name"):
            value = attrs.get(field)
            current = getattr(self.instance, field, None)
            if value != current and has_blocked_terms(value, name=True):
                raise serializers.ValidationError({field: [BLOCKED_MESSAGE]})
        return attrs

    extra_contacts = serializers.ListField(child=serializers.DictField(), required=False)
    profile_picture = serializers.ImageField(
        required=False, allow_null=True, validators=[validate_image_upload]
    )

    push_reminders = serializers.BooleanField(required=False)
    push_invites = serializers.BooleanField(required=False)

    def to_internal_value(self, data):
        """Multipart uploads send JSON lists as strings; ignore URL-like profile_picture strings."""
        mutable_data = _copy_input_data(data)
        profile_picture = mutable_data.get("profile_picture")
        if isinstance(profile_picture, str):
            mutable_data.pop("profile_picture", None)
        _decode_json_list(mutable_data, "extra_contacts")
        return super().to_internal_value(mutable_data)

    def to_representation(self, person):
        # The instance is a Person object, get the linked User
        user = getattr(person, "account", None)
        user = getattr(user, "user", None) if user else None

        data = {
            "id": person.id,
            # For account holders (person.account.user exists), the authoritative
            # data lives on auth_user.  For standalone contacts, it lives on Person.
            "first_name": (user.first_name if user and user.first_name else person.first_name) or "",
            "last_name": (user.last_name if user and user.last_name else person.last_name) or "",
            "email": (user.email if user else person.email) or "",
            "login_email": (user.email if user else person.email) or "",
            "contact_email": (person.contact_email or "") if user else (person.contact_email or person.email or ""),
            "phone": person.phone or "",
            "organization": person.organization or "",
            "location": person.location or "",
            "birthday": person.birthday,
            "extra_contacts": person.extra_contacts,
        }

        if user:
            data["push_reminders"] = person.account.push_reminders
            data["push_invites"] = person.account.push_invites

        # Add profile picture URL if it exists
        if person.profile_picture:
            request = self.context.get('request')
            if request:
                data['profile_picture'] = request.build_absolute_uri(person.profile_picture.url)
            else:
                data['profile_picture'] = person.profile_picture.url
        else:
            data['profile_picture'] = None

        return data

    def update(self, person, validated_data):
        # Backward compatibility: treat legacy email payload as contact_email.
        if "email" in validated_data and "contact_email" not in validated_data:
            validated_data["contact_email"] = validated_data.pop("email")

        # Update Person fields
        for attr in ("phone", "birthday", "profile_picture", "extra_contacts", "organization", "location", "contact_email"):
            if attr in validated_data:
                setattr(person, attr, validated_data[attr])
        person.save()

        # Update related User fields if Account & User exist
        if hasattr(person, "account") and hasattr(person.account, "user"):
            user = person.account.user
            for attr in ("first_name", "last_name"):
                if attr in validated_data:
                    setattr(user, attr, validated_data[attr])
                    # Keep Person identity in sync for connection/search displays
                    setattr(person, attr, validated_data[attr])
            user.save()
            person.save()
            prefs = [attr for attr in ("push_reminders", "push_invites") if attr in validated_data]
            for attr in prefs:
                setattr(person.account, attr, validated_data[attr])
            if prefs:
                person.account.save(update_fields=prefs)
        
        return person

class ContactPhotoSerializer(serializers.ModelSerializer):
    image = serializers.ImageField(validators=[validate_image_upload])

    class Meta:
        model = ContactPhoto
        fields = ("id", "image", "uploader", "created_at")
        read_only_fields = ("id", "uploader", "created_at")


# -------------------------------------------------------------------
# Blocking and reporting
# -------------------------------------------------------------------
def _other_app_user_field():
    return serializers.PrimaryKeyRelatedField(
        queryset=Person.objects.filter(account__isnull=False), write_only=True
    )


class BlockSerializer(serializers.ModelSerializer):
    person_id = _other_app_user_field()
    person = serializers.SerializerMethodField()

    def get_person(self, obj):
        return {
            "id": obj.blocked.id,
            "first_name": obj.blocked.first_name,
            "last_name": obj.blocked.last_name,
        }

    def validate_person_id(self, person):
        if person == get_requester_person(self.context):
            raise serializers.ValidationError("You cannot block yourself.")
        return person

    class Meta:
        model = Block
        fields = ("id", "person_id", "person", "created_at")
        read_only_fields = ("id", "created_at")


class ReportSerializer(serializers.ModelSerializer):
    person_id = _other_app_user_field()
    interaction_id = serializers.IntegerField(write_only=True, required=False)
    event_id = serializers.IntegerField(write_only=True, required=False)
    photo_id = serializers.IntegerField(write_only=True, required=False)

    def validate_person_id(self, person):
        if person == get_requester_person(self.context):
            raise serializers.ValidationError("You cannot report yourself.")
        return person

    def validate(self, attrs):
        photo_id = attrs.get("photo_id")
        if photo_id is not None:
            reporter = get_requester_person(self.context)
            attrs["gallery_photo"] = ContactPhoto.objects.filter(
                pk=photo_id, uploader=attrs["person_id"], contact=reporter, uploader__account__suspended=False
            ).first()
            if attrs["gallery_photo"] is None or not are_mutually_connected(reporter.id, attrs["person_id"].id):
                raise serializers.ValidationError({"photo_id": "Photo not found."})
        event_id = attrs.get("event_id")
        if event_id is not None:
            attrs["event"] = Event.objects.filter(
                pk=event_id,
                user=attrs["person_id"].account.user_id,
                invites__invitee=get_requester_person(self.context),
                invites__status__in=(EventInvite.PENDING, EventInvite.ACCEPTED),
            ).first()
            if attrs["event"] is None:
                raise serializers.ValidationError({"event_id": "Event not found."})
        interaction_id = attrs.get("interaction_id")
        if interaction_id is None:
            return attrs
        reporter = get_requester_person(self.context)
        reported = attrs["person_id"]
        # Either side can edit a shared interaction, so either side can report it.
        attrs["interaction"] = Interaction.objects.filter(
            Q(actor=reporter, target=reported) | Q(actor=reported, target=reporter),
            pk=interaction_id,
            shared=True,
        ).first()
        if attrs["interaction"] is None:
            raise serializers.ValidationError({"interaction_id": "Interaction not found."})
        return attrs

    def create(self, validated_data):
        reporter = get_requester_person(self.context)
        reported = validated_data["person_id"]
        profile = PersonSerializer(reported, context=self.context).data
        content = {
            "reporter_email": reporter.account.user.email,
            "reported_email": reported.account.user.email,
            "profile": {
                key: str(value) if key == "birthday" and value else value
                for key, value in profile.items()
                if key not in ("profile_picture_url", "is_app_user")
            },
        }
        interaction = validated_data.get("interaction")
        if interaction:
            content["interaction"] = {
                "id": interaction.id,
                "logged_by": interaction.actor_id,
                "date": interaction.date.isoformat(),
                "type": interaction.type,
                "notes": interaction.notes,
            }
        event = validated_data.get("event")
        if event:
            content["event"] = {
                "id": event.id,
                "title": event.title,
                "type": event.type,
                "start_date": str(event.start_date or ""),
                "end_date": str(event.end_date or ""),
                "guest_note": event.guest_note,
            }
        report = Report(
            reporter=reporter,
            reported=reported,
            reason=validated_data["reason"],
            content=content,
        )
        gallery_photo = validated_data.get("gallery_photo")
        if gallery_photo:
            content["gallery_photo"] = {
                "id": gallery_photo.id,
                "uploaded_by": gallery_photo.uploader_id,
                "uploaded_at": gallery_photo.created_at.isoformat(),
            }
            # The copy is the only evidence left, so a failed copy fails the report.
            try:
                with gallery_photo.image.open("rb") as photo:
                    report.photo.save(os.path.basename(photo.name), ContentFile(photo.read()), save=False)
            except Exception as exc:
                logger.exception("Failed to copy gallery photo %s for a report", gallery_photo.id)
                raise APIException("Couldn't save this report. Please try again.") from exc
            # Removing it looks the same to the uploader as an ordinary removal.
            with transaction.atomic():
                report.save()
                gallery_photo.delete()
            return report
        if reported.profile_picture:
            try:
                with reported.profile_picture.open("rb") as photo:
                    report.photo.save(os.path.basename(photo.name), ContentFile(photo.read()), save=False)
            except Exception:
                logger.warning("Failed to copy photo for a report on person_id=%s", reported.id, exc_info=True)
        report.save()
        return report

    class Meta:
        model = Report
        fields = ("id", "person_id", "interaction_id", "event_id", "photo_id", "reason")
        read_only_fields = ("id",)
