import json
import logging
import secrets
import string

from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.db import IntegrityError
from django.db import models
from django.db.models import Q
from django.db import transaction
from django.core.mail import send_mail
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_encode, urlsafe_base64_decode
from urllib.parse import urlencode
from django.utils import timezone
from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.exceptions import PermissionDenied
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.generics import RetrieveUpdateAPIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework.decorators import authentication_classes, throttle_classes
from rest_framework.exceptions import ParseError
from collections.abc import Mapping
from .throttles import (
    AuthCodeRateThrottle,
    AuthEmailRateThrottle,
    EmailTargetRateThrottle,
    NewLoginEmailTargetRateThrottle,
    SigninEmailRateThrottle,
    SigninRateThrottle,
)
from datetime import date, timedelta
from django.views.decorators.http import require_http_methods

# New imports for DRF class-based view
from rest_framework.views import APIView
from rest_framework import viewsets, serializers, mixins
from .serializers import (
    DashboardSerializer,
    ConnectionSerializer,
    UserSearchSerializer,
    InteractionSerializer,
    EventSerializer,
    UserProfileSerializer,
    TagSerializer,
)
from .models import Connection, Interaction, Person, Account, Event, Tag
from .birthday_events import build_virtual_birthday_events

from .forms import UserRegistrationForm

logger = logging.getLogger(__name__)


# -------------------------------------------------
# JWT helper
# -------------------------------------------------

def _tokens_for_user(user):
    """Return access + refresh token pair for a given user."""
    refresh = RefreshToken.for_user(user)
    return {
        'access': str(refresh.access_token),
        'refresh': str(refresh),
    }


def _revoke_all_refresh_tokens(user):
    """Blacklist every outstanding refresh token for `user` (signs out all devices)."""
    pending = OutstandingToken.objects.filter(user=user).exclude(blacklistedtoken__isnull=False)
    BlacklistedToken.objects.bulk_create(
        [BlacklistedToken(token=token) for token in pending],
        ignore_conflicts=True,
    )


def _request_data(request):
    """request.data as a mapping; a JSON array/scalar body is a 400, like malformed JSON."""
    data = request.data
    if not isinstance(data, Mapping):
        raise ParseError("Request body must be a JSON object.")
    return data


def _str_field(data, key):
    value = data.get(key)
    return value.strip() if isinstance(value, str) else ""


def _generate_verification_code():
    return "".join(secrets.choice(string.digits) for _ in range(6))


MAX_CODE_ATTEMPTS = 5
CODE_LOCKED_MESSAGE = "Too many incorrect attempts. Please request a new code."


def _consume_code_attempt(account, code_field, attempts_field, submitted_code):
    """Check a 6-digit code against `account`, counting the attempt.

    Returns "ok", "invalid", or "locked". The attempt is reserved atomically
    before comparing, so parallel guesses can't exceed MAX_CODE_ATTEMPTS. On
    the last failed attempt the stored code is wiped and a new one is needed.
    """
    reserved = Account.objects.filter(
        pk=account.pk, **{f"{attempts_field}__lt": MAX_CODE_ATTEMPTS}
    ).update(**{attempts_field: models.F(attempts_field) + 1})
    if not reserved:
        Account.objects.filter(pk=account.pk).update(**{code_field: ""})
        return "locked"

    stored_code = getattr(account, code_field) or ""
    if stored_code and secrets.compare_digest(stored_code.encode(), submitted_code.encode()):
        return "ok"

    account.refresh_from_db(fields=[attempts_field])
    if getattr(account, attempts_field) >= MAX_CODE_ATTEMPTS:
        Account.objects.filter(pk=account.pk).update(**{code_field: ""})
        return "locked"
    return "invalid"


def _send_verification_email(user, verification_code):
    """Send 6-digit verification code. Failures are logged, never raised to the client."""
    subject = "Verify your email address"
    message = (
        f"Hi {user.first_name or 'there'},\n\n"
        "Thanks for signing up for Social Calendar.\n"
        "Please verify your email address using this 6-digit code:\n\n"
        f"{verification_code}\n\n"
        "This code expires in 15 minutes.\n\n"
        "If you did not create this account, you can ignore this email."
    )
    try:
        send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [user.email])
    except Exception:
        logger.exception("Verification email failed for user_id=%s", user.pk)


def _send_login_email_change_code(first_name, new_email, verification_code):
    """Send 6-digit code for login email change."""
    subject = "Confirm your new login email"
    message = (
        f"Hi {first_name or 'there'},\n\n"
        "Use this code to confirm your new login email:\n\n"
        f"{verification_code}\n\n"
        "This code expires in 15 minutes.\n\n"
        "If you did not request this change, you can ignore this email."
    )
    try:
        send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [new_email])
    except Exception:
        logger.exception("Login email change code failed to send")


def _send_password_reset_email(user, web_reset_url, app_reset_url=None):
    """Send plain-text reset instructions (no HTML template dependency)."""
    first = (user.first_name or "").strip() or "there"
    parts = [
        f"Hi {first},",
        "",
        "We received a request to reset your Social Calendar password.",
        "",
        "Open this link in your browser to choose a new password:",
        web_reset_url,
        "",
        "This link expires in 1 hour.",
        "",
        "Then sign in to the Social Calendar app with your new password.",
        "",
        "If you did not request a password reset, you can ignore this email.",
    ]
    # App-scheme links only help once a native build + Universal Links are set up.
    # Keep them out of production emails for now so users aren't sent a dead link.
    if app_reset_url and settings.DEBUG:
        parts.extend(
            [
                "",
                "(Dev) In-app deep link:",
                app_reset_url,
            ]
        )
    send_mail(
        "Password reset — Social Calendar",
        "\n".join(parts),
        settings.DEFAULT_FROM_EMAIL,
        [user.email],
    )


# Create your views here.

# -------------------------------------------------
# Utility helpers
# -------------------------------------------------

def get_or_create_person_for_user(user):
    """Get the Person object for a given User, creating one if it doesn't exist."""
    try:
        account = Account.objects.get(user=user)
        return account.person
    except Account.DoesNotExist:
        # Create a person and account for this user
        person = Person.objects.create(
            first_name=user.first_name,
            last_name=user.last_name,
            email=user.email,
            contact_email=user.email,
        )
        Account.objects.create(user=user, person=person)
        return person

# =========================================================================
# AUTHENTICATION VIEWS (function based)
# =========================================================================

# Public auth endpoints use authentication_classes([]) so a stale Bearer token
# the app still sends can't turn them into a 401.

@api_view(["POST"])
@permission_classes([AllowAny])
@authentication_classes([])
@throttle_classes([AuthEmailRateThrottle, EmailTargetRateThrottle])
def signup(request):
    form = UserRegistrationForm(_request_data(request))
    if not form.is_valid():
        return Response({"message": "Invalid form data", "errors": form.errors}, status=400)
    try:
        with transaction.atomic():
            user = form.save()
            user.is_active = False
            user.save(update_fields=["is_active"])
            verification_code = _generate_verification_code()
            verification_expiry = timezone.now() + timedelta(minutes=15)

            # Create a Person and Account for this user
            person = Person.objects.create(
                first_name=user.first_name,
                last_name=user.last_name,
                email=user.email,
                contact_email=user.email,
            )
            Account.objects.create(
                user=user,
                person=person,
                verification_code=verification_code,
                verification_code_expires_at=verification_expiry,
            )
            _send_verification_email(user, verification_code)
    except IntegrityError:
        return Response(
            {"message": "Invalid form data", "errors": {"email": ["An account with this email already exists."]}},
            status=400,
        )
    return Response(
        {
            "message": "Account created. Please verify your email to continue.",
            "success": True,
            "requires_verification": True,
            "user": {
                "id": user.id,
                "email": user.email,
                "first_name": user.first_name,
                "last_name": user.last_name,
            },
        },
        status=201,
    )


@api_view(["POST"])
@permission_classes([AllowAny])
@authentication_classes([])
@throttle_classes([SigninRateThrottle, SigninEmailRateThrottle])
def signin(request):
    data = _request_data(request)
    email = data.get("email")
    password = data.get("password")

    if not email or not password or not isinstance(email, str) or not isinstance(password, str):
        return Response(
            {"success": False, "message": "Email and password are required"},
            status=400,
        )

    # Try authenticating with the provided value as both username and email
    user = authenticate(username=email, password=password)  # Try direct username auth

    if user is None:
        # If username auth failed, try to find user by email
        try:
            user_obj = get_user_model().objects.get(email=email)
            if user_obj.check_password(password) and not user_obj.is_active:
                return Response(
                    {
                        "success": False,
                        "message": "Please verify your email before signing in.",
                        "requires_verification": True,
                    },
                    status=403,
                )
            user = authenticate(username=user_obj.username, password=password)
        except (get_user_model().DoesNotExist, get_user_model().MultipleObjectsReturned):
            user = None

    if user is None:
        return Response(
            {"success": False, "message": "Invalid username/email or password"},
            status=401,
        )
    return Response(
        {
            "success": True,
            "message": "Login successful!",
            "tokens": _tokens_for_user(user),
            "user": {
                "id": user.id,
                "email": user.email,
                "first_name": user.first_name,
                "last_name": user.last_name,
            },
        }
    )


@api_view(["POST"])
@permission_classes([AllowAny])
@authentication_classes([])
@throttle_classes([AuthCodeRateThrottle])
def verify_email(request):
    data = _request_data(request)
    email = _str_field(data, "email").lower()
    code = _str_field(data, "code")

    if not email or not code:
        return Response({"success": False, "message": "Email and code are required."}, status=400)

    try:
        user = get_user_model().objects.get(email__iexact=email)
    except get_user_model().DoesNotExist:
        return Response({"success": False, "message": "Invalid verification code."}, status=400)

    # Already-active accounts must sign in with a password. Never mint JWTs
    # here — that would let anyone with a known email bypass authentication
    # by posting any non-empty verification code.
    if user.is_active:
        return Response(
            {
                "success": False,
                "message": "This email is already verified. Please sign in.",
            },
            status=400,
        )

    try:
        account = user.account
    except Account.DoesNotExist:
        return Response({"success": False, "message": "Unable to verify account."}, status=400)

    if not account.verification_code:
        if account.verification_code_attempts >= MAX_CODE_ATTEMPTS:
            return Response({"success": False, "message": CODE_LOCKED_MESSAGE}, status=400)
        return Response({"success": False, "message": "Invalid verification code."}, status=400)
    if not account.verification_code_expires_at or timezone.now() > account.verification_code_expires_at:
        return Response({"success": False, "message": "Verification code expired. Please request a new code."}, status=400)

    result = _consume_code_attempt(account, "verification_code", "verification_code_attempts", code)
    if result == "locked":
        return Response({"success": False, "message": CODE_LOCKED_MESSAGE}, status=400)
    if result != "ok":
        return Response({"success": False, "message": "Invalid verification code."}, status=400)

    user.is_active = True
    user.save(update_fields=["is_active"])
    account.verification_code = ""
    account.verification_code_expires_at = None
    account.verification_code_attempts = 0
    account.save(update_fields=["verification_code", "verification_code_expires_at", "verification_code_attempts"])

    return Response(
        {
            "success": True,
            "message": "Email verified successfully.",
            "tokens": _tokens_for_user(user),
        }
    )


@api_view(["POST"])
@permission_classes([AllowAny])
@authentication_classes([])
@throttle_classes([AuthEmailRateThrottle, EmailTargetRateThrottle])
def resend_verification_email(request):
    data = _request_data(request)
    email = _str_field(data, "email").lower()
    if not email:
        return Response({"success": False, "message": "Email is required."}, status=400)

    try:
        user = get_user_model().objects.get(email__iexact=email)
        if not user.is_active:
            account = user.account
            verification_code = _generate_verification_code()
            account.verification_code = verification_code
            account.verification_code_expires_at = timezone.now() + timedelta(minutes=15)
            account.verification_code_attempts = 0
            account.save(
                update_fields=["verification_code", "verification_code_expires_at", "verification_code_attempts"]
            )
            _send_verification_email(user, verification_code)
    except get_user_model().DoesNotExist:
        # Avoid leaking account existence.
        pass
    except Account.DoesNotExist:
        pass

    return Response(
        {
            "success": True,
            "message": "If this email exists and is unverified, a verification code has been sent.",
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([AuthEmailRateThrottle, NewLoginEmailTargetRateThrottle])
def request_login_email_change(request):
    data = _request_data(request)
    current_password = _str_field(data, "current_password")
    new_email = _str_field(data, "new_email").lower()
    user = request.user

    if not current_password or not new_email:
        return Response(
            {"success": False, "message": "Current password and new login email are required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if new_email == (user.email or "").strip().lower():
        return Response(
            {"success": False, "message": "New login email must be different from current login email."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not user.check_password(current_password):
        return Response(
            {"success": False, "message": "Current password is incorrect."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if get_user_model().objects.filter(Q(email__iexact=new_email) | Q(username__iexact=new_email)).exclude(
        id=user.id
    ).exists():
        return Response(
            {"success": False, "message": "That email is already in use."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        account = user.account
    except Account.DoesNotExist:
        return Response(
            {"success": False, "message": "Unable to update login email for this account."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    verification_code = _generate_verification_code()
    account.pending_login_email = new_email
    account.login_email_change_code = verification_code
    account.login_email_change_code_expires_at = timezone.now() + timedelta(minutes=15)
    account.login_email_change_code_attempts = 0
    account.save(
        update_fields=[
            "pending_login_email",
            "login_email_change_code",
            "login_email_change_code_expires_at",
            "login_email_change_code_attempts",
        ]
    )
    _send_login_email_change_code(user.first_name, new_email, verification_code)
    return Response(
        {
            "success": True,
            "message": "Verification code sent to your new login email.",
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([AuthCodeRateThrottle])
def verify_login_email_change(request):
    code = _str_field(_request_data(request), "code")
    if not code:
        return Response(
            {"success": False, "message": "Verification code is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    user = request.user
    try:
        account = user.account
    except Account.DoesNotExist:
        return Response(
            {"success": False, "message": "Unable to verify login email change."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if account.pending_login_email and not account.login_email_change_code and (
        account.login_email_change_code_attempts >= MAX_CODE_ATTEMPTS
    ):
        return Response(
            {"success": False, "message": CODE_LOCKED_MESSAGE},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not account.pending_login_email or not account.login_email_change_code:
        return Response(
            {"success": False, "message": "No login email change is pending."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if (
        not account.login_email_change_code_expires_at
        or timezone.now() > account.login_email_change_code_expires_at
    ):
        return Response(
            {"success": False, "message": "Verification code expired. Request a new code."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    result = _consume_code_attempt(account, "login_email_change_code", "login_email_change_code_attempts", code)
    if result == "locked":
        return Response(
            {"success": False, "message": CODE_LOCKED_MESSAGE},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if result != "ok":
        return Response(
            {"success": False, "message": "Invalid verification code."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    normalized_email = account.pending_login_email.strip().lower()
    if get_user_model().objects.filter(Q(email__iexact=normalized_email) | Q(username__iexact=normalized_email)).exclude(
        id=user.id
    ).exists():
        return Response(
            {"success": False, "message": "That email is already in use."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    user.email = normalized_email
    user.username = normalized_email
    user.save(update_fields=["email", "username"])

    # Keep Person.email aligned so connection/search UIs don't show the old login email.
    person = account.person
    if person.email != normalized_email:
        person.email = normalized_email
        person.save(update_fields=["email"])

    account.pending_login_email = None
    account.login_email_change_code = ""
    account.login_email_change_code_expires_at = None
    account.login_email_change_code_attempts = 0
    account.save(
        update_fields=[
            "pending_login_email",
            "login_email_change_code",
            "login_email_change_code_expires_at",
            "login_email_change_code_attempts",
        ]
    )
    return Response(
        {
            "success": True,
            "message": "Login email updated successfully.",
            "login_email": user.email,
        }
    )


@api_view(["POST"])
@permission_classes([AllowAny])
@authentication_classes([])
def signout(request):
    """Blacklist the refresh token in `{"refresh": "..."}`, if any.

    Always 200: the client discards its tokens either way, and an expired or
    unknown token is already unusable.
    """
    refresh = _str_field(_request_data(request), "refresh")
    if refresh:
        try:
            RefreshToken(refresh).blacklist()
        except TokenError:
            pass
    return Response({"message": "Logged out successfully!"})


@api_view(["GET"])
@permission_classes([AllowAny])
@authentication_classes([])
@throttle_classes([])
def healthz(request):
    return Response({"status": "ok"})

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_user(request):
    person_id = None
    try:
        person_id = request.user.account.person_id
    except Account.DoesNotExist:
        person_id = None

    return Response({
        "success": True,
        "user": {
            "id": request.user.id,
            "person_id": person_id,
            "email": request.user.email,
            "first_name": request.user.first_name,
            "last_name": request.user.last_name,
        }
    })

@api_view(["POST"])
@permission_classes([AllowAny])
@authentication_classes([])
@throttle_classes([AuthEmailRateThrottle, EmailTargetRateThrottle])
def password_reset(request):
    email = _str_field(_request_data(request), "email").lower()
    if not email:
        return Response({"message": "Email is required"}, status=400)

    User = get_user_model()
    try:
        user = User.objects.get(email__iexact=email)
    except User.DoesNotExist:
        return Response({"message": "Password reset email sent if account exists"})

    token = default_token_generator.make_token(user)
    uid = urlsafe_base64_encode(force_bytes(user.pk))

    frontend_url = getattr(settings, "FRONTEND_BASE_URL", "http://localhost:8081").rstrip("/")
    # Query-param URL hits a static page on join-social.com (no dynamic routing needed).
    web_reset_url = f"{frontend_url}/reset.html?{urlencode({'uid': uid, 'token': token})}"

    scheme = getattr(settings, "PASSWORD_RESET_APP_SCHEME", "") or ""
    app_reset_url = f"{scheme}://reset-password/{uid}/{token}" if scheme else None
    # In DEBUG, expose the in-app deep link so simulators/devices open Expo, not the web URL.
    dev_reset_link = app_reset_url or web_reset_url

    generic_ok = {"message": "Password reset email sent if account exists"}

    try:
        _send_password_reset_email(user, web_reset_url, app_reset_url)
    except Exception:
        logger.exception("Password reset email failed for user_id=%s", user.pk)
        if settings.DEBUG:
            out = dict(generic_ok)
            out["reset_link"] = dev_reset_link
            out["email_error"] = True
            return Response(out)
        return Response(generic_ok)

    response_data = dict(generic_ok)
    if settings.DEBUG:
        response_data["reset_link"] = dev_reset_link
    return Response(response_data)

@api_view(["POST"])
@permission_classes([AllowAny])
@authentication_classes([])
@throttle_classes([AuthCodeRateThrottle])
def password_reset_confirm(request, uid, token):
    new_password = _request_data(request).get("password")
    if not new_password or not isinstance(new_password, str):
        return Response({"message": "Password is required."}, status=400)

    User = get_user_model()
    try:
        user_id = force_str(urlsafe_base64_decode(uid))
        user = User.objects.get(pk=user_id)
    except (ValueError, TypeError, OverflowError, User.DoesNotExist):
        return Response({"message": "Invalid request"}, status=400)

    if not default_token_generator.check_token(user, token):
        return Response(
            {"message": "Invalid or expired reset link. Please request a new one."},
            status=400,
        )

    try:
        validate_password(new_password, user=user)
    except DjangoValidationError as exc:
        return Response({"message": " ".join(exc.messages)}, status=400)

    with transaction.atomic():
        user.set_password(new_password)
        user.save()
        _revoke_all_refresh_tokens(user)
    return Response({"message": "Password reset successful"})

# =========================================================================
# API VIEWS (class based)
# =========================================================================

class DashboardAPIView(APIView):
    permission_classes = [IsAuthenticated]

    # -----------------------------------------------------------------
    # Lightweight per-user notification refresh.  We keep a simple
    # in-memory dict so that repeated fast refreshes (pull-to-refresh,
    # tab switching) don't rescan on every request.  The worst case is
    # that after a deploy / restart, the first request per user does a
    # scan — which is fine.
    # -----------------------------------------------------------------
    _last_notif_refresh = {}  # {user_id: datetime}

    def _refresh_notifications(self, request):
        """Update no-contact + upcoming-event notifications for current user only."""
        from .models import Notification
        from django.utils import timezone
        import datetime as _dt

        user = request.user
        user_person = get_or_create_person_for_user(user)
        now = timezone.now()

        # Throttle: skip if we refreshed for this user in the last 60 min
        last = self._last_notif_refresh.get(user.id)
        if last and (now - last) < _dt.timedelta(hours=1):
            return
        self._last_notif_refresh[user.id] = now

        today = timezone.localdate()

        # --- No-contact notifications (scoped to THIS user's connections) ---
        connections = Connection.objects.filter(
            owner=user_person,
            status=Connection.ACCEPTED,
            last_contact_date__isnull=False,
        ).select_related('target')

        for conn in connections:
            days_since = (today - conn.last_contact_date).days
            threshold = conn.no_contact_threshold
            if threshold is None:
                Notification.objects.filter(user=user, type=Notification.NO_CONTACT, person=conn.target).delete()
                continue
            if days_since >= threshold:
                existing = Notification.objects.filter(user=user, type=Notification.NO_CONTACT, person=conn.target)
                if not existing.exists():
                    Notification.objects.create(
                        user=user,
                        type=Notification.NO_CONTACT,
                        person=conn.target,
                        message=f"You haven't talked to {conn.target.first_name or 'them'} in {days_since} {'day' if days_since == 1 else 'days'} – reach out!",
                        date=conn.last_contact_date,
                    )
                elif existing.count() > 1:
                    keep = existing.order_by('-created_at').first()
                    existing.exclude(id=keep.id).delete()
            else:
                Notification.objects.filter(user=user, type=Notification.NO_CONTACT, person=conn.target).delete()

        # --- Upcoming-event notifications (7 days out) ---
        Notification.objects.filter(
            user=user,
            type=Notification.UPCOMING_EVENT,
            event__start_date__lt=today - timedelta(days=1),
        ).delete()

        upcoming_events = Event.objects.filter(
            user=user,
            start_date__gte=today,
            start_date__lte=today + timedelta(days=7),
        )
        for event in upcoming_events:
            if not Notification.objects.filter(user=user, type=Notification.UPCOMING_EVENT, event=event).exists():
                days_until = (event.start_date - today).days
                Notification.objects.create(
                    user=user,
                    type=Notification.UPCOMING_EVENT,
                    message=f"{event.title} is in {days_until} {'day' if days_until == 1 else 'days'}",
                    event=event,
                    date=event.start_date,
                )

    def get(self, request):
        user_person = get_or_create_person_for_user(request.user)
        today = timezone.localdate()
        start_date = today - timedelta(days=365)
        end_date = today + timedelta(days=365)

        persisted_events = Event.objects.filter(
            user=request.user,
            start_date__gte=start_date,
            start_date__lte=end_date,
        ).order_by('start_date')
        serialized_events = EventSerializer(persisted_events, many=True, context={'request': request}).data
        birthday_events = build_virtual_birthday_events(user_person=user_person, today=today)
        events = list(serialized_events) + birthday_events
        events.sort(key=lambda item: (item.get("start_date") or "", str(item.get("id"))))

        # Refresh notifications (scoped + throttled)
        self._refresh_notifications(request)

        notifications = request.user.notifications.order_by('-created_at')[:10]

        data = {
            'user': request.user,
            'events': events,
            'notifications': notifications,
        }

        serializer = DashboardSerializer(data, context={'request': request})
        return Response(serializer.data)


class UserSearchViewSet(viewsets.ReadOnlyModelViewSet):
    """Search for users to add as contacts.

    Queries containing '@' only match an exact (case-insensitive) email;
    other queries match names only, so emails cannot be enumerated.
    """
    serializer_class = UserSearchSerializer
    permission_classes = [IsAuthenticated]
    throttle_scope = "search"
    MIN_QUERY_LENGTH = 3
    MAX_RESULTS = 20

    def get_queryset(self):
        User = get_user_model()
        query = self.request.query_params.get('q', '').strip()
        if len(query) < self.MIN_QUERY_LENGTH:
            return User.objects.none()

        queryset = User.objects.filter(
            is_active=True,
            account__isnull=False,
        ).exclude(id=self.request.user.id)

        if '@' in query:
            queryset = queryset.filter(email__iexact=query)
        else:
            queryset = queryset.filter(
                Q(first_name__icontains=query) |
                Q(last_name__icontains=query) |
                Q(account__person__first_name__icontains=query) |
                Q(account__person__last_name__icontains=query)
            )

        return queryset.select_related("account").order_by(
            "account__person__first_name", "account__person__last_name", "id"
        )

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())[:self.MAX_RESULTS]
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)


# =========================================================================
# VIEWSETS FOR MAIN MODELS
# =========================================================================

class ConnectionViewSet(viewsets.ModelViewSet):
    """Manage connections between people."""
    serializer_class = ConnectionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user_person = get_or_create_person_for_user(self.request.user)
        # Show connections where user is owner, plus pending connections where user is target
        return Connection.objects.filter(
            Q(owner=user_person) | 
            Q(target=user_person, status=Connection.PENDING)
        ).select_related('owner', 'target').prefetch_related('tags').order_by('target__first_name', 'target__last_name')

    def perform_create(self, serializer):
        user_person = get_or_create_person_for_user(self.request.user)
        serializer.save(owner=user_person)

    def perform_update(self, serializer):
        user_person = get_or_create_person_for_user(self.request.user)
        if serializer.instance.owner != user_person:
            raise PermissionDenied("You can only edit connections you own")
        serializer.save()

    @action(detail=True, methods=['post'])
    def accept(self, request, pk=None):
        """Accept a connection request."""
        connection = self.get_object()
        user_person = get_or_create_person_for_user(request.user)
        
        if connection.target != user_person:
            raise PermissionDenied("You can only accept requests sent to you")
        if connection.status != Connection.PENDING:
            return Response(
                {"detail": "Connection is not in pending state"},
                status=status.HTTP_400_BAD_REQUEST
            )

        connection.status = Connection.ACCEPTED
        connection.save()
        
        # Create reciprocal connection
        Connection.objects.update_or_create(
            owner=user_person,
            target=connection.owner,
            defaults={'status': Connection.ACCEPTED, 'no_contact_threshold': connection.no_contact_threshold}
        )
        
        return Response({"detail": "Connection accepted"})

    @action(detail=True, methods=['post'])
    def decline(self, request, pk=None):
        """Decline a connection request."""
        connection = self.get_object()
        user_person = get_or_create_person_for_user(request.user)
        
        if connection.target != user_person:
            raise PermissionDenied("You can only decline requests sent to you")
        if connection.status != Connection.PENDING:
            return Response(
                {"detail": "Connection is not in pending state"},
                status=status.HTTP_400_BAD_REQUEST
            )

        connection.status = Connection.DECLINED
        connection.save()
        return Response({"detail": "Connection declined"})

    def destroy(self, request, *args, **kwargs):
        """Delete a connection and its reciprocal."""
        connection = self.get_object()
        user_person = get_or_create_person_for_user(request.user)
        
        # Only allow deletion if user is the owner
        if connection.owner != user_person:
            raise PermissionDenied("You can only delete connections you own")
        
        # Delete reciprocal connection if it exists
        Connection.objects.filter(
            owner=connection.target,
            target=connection.owner
        ).delete()
        
        # Delete the original connection
        connection.delete()
        
        return Response(status=status.HTTP_204_NO_CONTENT)


class InteractionViewSet(viewsets.ModelViewSet):
    """Manage interactions between people."""
    serializer_class = InteractionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user_person = get_or_create_person_for_user(self.request.user)
        # Interactions (and their notes) are private to the person who logged them.
        queryset = Interaction.objects.filter(actor=user_person).select_related(
            'actor', 'target'
        ).order_by('-date', '-created_at')

        target_person_id = self.request.query_params.get('target')
        if target_person_id:
            if not target_person_id.isdigit():
                return queryset.none()
            queryset = queryset.filter(target_id=int(target_person_id))

        return queryset

    def perform_create(self, serializer):
        user_person = get_or_create_person_for_user(self.request.user)
        # The serializer handles actor assignment from request data
        serializer.save()


class EventViewSet(viewsets.ModelViewSet):
    """Manage events."""
    serializer_class = EventSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Event.objects.filter(user=self.request.user).prefetch_related('people', 'tags').order_by('start_date')

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        serialized_events = self.get_serializer(queryset, many=True).data

        user_person = get_or_create_person_for_user(request.user)
        birthday_events = build_virtual_birthday_events(user_person=user_person, today=timezone.localdate())

        merged_events = list(serialized_events) + birthday_events
        merged_events.sort(key=lambda item: (item.get("start_date") or "", str(item.get("id"))))
        return Response(merged_events)

    def create(self, request, *args, **kwargs):
        """Custom create to handle validation errors."""
        serializer = self.get_serializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        self.perform_create(serializer)
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)


# -------------------------------------------------
# Tag ViewSet – list & create, scoped to request user
# -------------------------------------------------


class TagViewSet(mixins.ListModelMixin,
                 mixins.CreateModelMixin,
                 mixins.RetrieveModelMixin,
                 mixins.UpdateModelMixin,
                 mixins.DestroyModelMixin,
                 viewsets.GenericViewSet):
    serializer_class = TagSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user_person = get_or_create_person_for_user(self.request.user)
        return Tag.objects.filter(owner=user_person).order_by("name")

    def perform_create(self, serializer):
        user_person = get_or_create_person_for_user(self.request.user)
        name = serializer.validated_data.get("name")
        color = serializer.validated_data.get("color", "#cccccc")

        tag, created = Tag.objects.get_or_create(owner=user_person, name=name, defaults={"color": color})

        # If tag existed but color changed, update it
        if not created and tag.color != color:
            tag.color = color
            tag.save(update_fields=["color"])

        self._created = created  # flag for custom status
        self.tag_instance = tag
        serializer.instance = tag

    def create(self, request, *args, **kwargs):
        response = super().create(request, *args, **kwargs)
        if hasattr(self, "tag_instance"):
            response.data = TagSerializer(self.tag_instance).data
        if hasattr(self, "_created") and not self._created:
            response.status_code = status.HTTP_200_OK
        return response


class UserProfileAPIView(APIView):
    """Get and update user profile data."""
    serializer_class = UserProfileSerializer
    permission_classes = [IsAuthenticated]

    def get(self, request):
        person = get_or_create_person_for_user(request.user)
        serializer = self.serializer_class(person, context={'request': request})
        return Response(serializer.data)

    def patch(self, request):
        person = get_or_create_person_for_user(request.user)
        serializer = self.serializer_class(person, data=request.data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class ChangePasswordAPIView(APIView):
    """Update password for the authenticated user (settings flow).

    Signs out every other device and returns a fresh token pair for this one.
    """

    permission_classes = [IsAuthenticated]
    # Guesses at the current password are limited like sign-in attempts.
    throttle_scope = "auth_signin"

    def post(self, request):
        user = request.user
        data = _request_data(request)
        current_password = _str_field(data, "current_password")
        new_password = _str_field(data, "new_password")

        if not current_password or not new_password:
            return Response(
                {"success": False, "message": "Current password and new password are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not user.check_password(current_password):
            return Response(
                {"success": False, "message": "Current password is incorrect."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if user.check_password(new_password):
            return Response(
                {"success": False, "message": "New password must be different from your current password."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as exc:
            return Response(
                {"success": False, "message": " ".join(exc.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            user.set_password(new_password)
            user.save(update_fields=["password"])
            _revoke_all_refresh_tokens(user)
            tokens = _tokens_for_user(user)
        return Response(
            {"success": True, "message": "Your password has been updated.", "tokens": tokens},
            status=status.HTTP_200_OK,
        )


class DeleteAccountAPIView(APIView):
    """Permanently delete the authenticated user's account and all related data.
    Required by Apple App Store guidelines for apps that support account creation.
    """
    permission_classes = [IsAuthenticated]
    throttle_scope = "auth_signin"

    def delete(self, request):
        user = request.user
        password = request.data.get("password") if isinstance(request.data, dict) else None
        if not password or not isinstance(password, str):
            return Response(
                {"message": "Password is required to delete account."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not user.check_password(password):
            return Response(
                {"message": "Incorrect password."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            # Get the user's Person record if it exists
            try:
                person = user.account.person

                # Delete manual contacts owned by this person
                Person.objects.filter(owner=person).delete()

                # Delete connections (both directions)
                Connection.objects.filter(Q(owner=person) | Q(target=person)).delete()

                # Delete interactions involving this person
                Interaction.objects.filter(Q(actor=person) | Q(target=person)).delete()

                # Delete the Person (cascades to Account, Tags, Notifications, etc.)
                person.delete()
            except (Account.DoesNotExist, AttributeError):
                pass

            # Delete events owned by this user
            Event.objects.filter(user=user).delete()

            # Token rows outlive the user (user FK is SET_NULL), so revoke first.
            _revoke_all_refresh_tokens(user)

            # Delete the auth User itself (cascades remaining FKs)
            user.delete()

        return Response({"message": "Account deleted successfully."}, status=status.HTTP_204_NO_CONTENT)
