import base64
import json
import mimetypes

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.core.serializers.json import DjangoJSONEncoder
from django.utils import timezone
from rest_framework.request import Request
from rest_framework.test import APIRequestFactory, force_authenticate

from accounts import views
from accounts.models import EventInvite, Person, events_for_user
from accounts.serializers import EventSerializer, UserProfileSerializer


def request_for(user):
    host = next((h for h in settings.ALLOWED_HOSTS if h != "*"), "localhost").lstrip(".")
    raw = APIRequestFactory().get("/", HTTP_HOST=host, secure=True)
    force_authenticate(raw, user=user)
    return Request(raw)


def as_seen_by(viewset, user):
    """Rows exactly as the API returns them to `user`.

    Going through the API's own querysets and serializers keeps other people's
    private notes out, including any private field added to the API later.
    """
    view = viewset(action="list", kwargs={}, format_kwarg=None, request=request_for(user))
    return [dict(row) for row in view.get_serializer(view.get_queryset(), many=True).data]


def photo_data(field_file):
    # Signed URLs expire within hours, so the export carries the image itself.
    if not field_file:
        return None
    try:
        with field_file.open("rb") as photo:
            encoded = base64.b64encode(photo.read()).decode()
    except Exception as exc:
        raise CommandError(f"Could not read {field_file.name} from storage.") from exc
    return f"data:{mimetypes.guess_type(field_file.name)[0] or 'image/jpeg'};base64,{encoded}"


def name_only(person):
    return person and {key: person.get(key) for key in ("id", "first_name", "last_name")}


def export_user_data(user):
    account = user.account
    person = account.person
    context = {"request": request_for(user)}
    manual = {p.id: p for p in Person.objects.filter(owner=person)}

    profile = dict(UserProfileSerializer(person, context=context).data)
    profile.pop("email")
    profile["profile_picture"] = photo_data(person.profile_picture)
    if person.notes:
        profile["notes"] = person.notes

    connections = as_seen_by(views.ConnectionViewSet, user)
    for row in connections:
        contact = manual.get(row["target"]["id"])
        if contact:
            row["target"] = {**row["target"], "profile_picture_url": photo_data(contact.profile_picture)}
        else:
            row["target"] = name_only(row["target"])
        row["owner"] = name_only(row["owner"])

    interactions = as_seen_by(views.InteractionViewSet, user)
    for row in interactions:
        row["actor"], row["target"] = name_only(row["actor"]), name_only(row["target"])

    # The API's list holds only accepted invites, so ask for every status here.
    visible = events_for_user(user, [status for status, _ in EventInvite.STATUS_CHOICES])
    visible = visible.prefetch_related("people", "tags", "invites")
    events = []
    for row in EventSerializer(visible, many=True, context=context).data:
        row = dict(row)
        if "host" in row:
            row["host"] = name_only(row["host"])
            row["guests"] = [name_only(g) for g in row["guests"]]
        if row.get("invite_status") == EventInvite.DECLINED:
            # Declining ends access to the event, so the host's later edits stay out.
            row = {key: row[key] for key in ("id", "host", "invite_status")}
        else:
            row["people"] = [name_only(p) for p in row.get("people") or []]
        events.append(row)

    return {
        "exported_at": timezone.now(),
        "account": {
            "login_email": user.email,
            "pending_login_email": account.pending_login_email,
            "date_joined": user.date_joined,
            "active": user.is_active,
            "suspended": account.suspended,
            "timezone": account.timezone,
            "terms_version": account.terms_version,
            "terms_accepted_at": account.terms_accepted_at,
        },
        "profile": profile,
        "connections": connections,
        "interactions": interactions,
        "events": events,
        # Only the requester's own uploads; the other person's photos are theirs.
        "gallery_photos": [
            {
                "id": photo.id,
                "contact": name_only(vars(photo.contact)),
                "created_at": photo.created_at,
                "image": photo_data(photo.image),
            }
            for photo in person.photos_uploaded.select_related("contact")
        ],
        "tags": as_seen_by(views.TagViewSet, user),
        "notifications": list(user.notifications.values("type", "message", "date", "created_at")),
        "push_devices": list(user.push_devices.values("token", "last_seen")),
        "blocked_people": as_seen_by(views.BlockViewSet, user),
        # Reports and blocks by other people are left out to protect them.
        "reports_made": [
            {
                "reason": report.get_reason_display(),
                "reported": name_only(report.content.get("profile")),
                "created_at": report.created_at,
            }
            for report in person.reports_made.all()
        ],
    }


class Command(BaseCommand):
    help = "Write one user's data as JSON for a privacy request."

    def add_arguments(self, parser):
        parser.add_argument("email", help="The account's sign-in email.")

    def handle(self, *args, email, **options):
        User = get_user_model()
        try:
            user = User.objects.select_related("account__person").get(
                email__iexact=email, account__isnull=False
            )
        except (User.DoesNotExist, User.MultipleObjectsReturned):
            raise CommandError("No single account matches that email.")
        self.stdout.write(json.dumps(export_user_data(user), cls=DjangoJSONEncoder, indent=2))
