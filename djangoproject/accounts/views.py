import logging
import re
import secrets
import string

from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.db import IntegrityError
from django.db import models
from django.db.models import Q, Value
from django.db.models.functions import Concat, Lower
from django.db import transaction
from django.core.mail import send_mail
from django.shortcuts import get_object_or_404
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_encode, urlsafe_base64_decode
from urllib.parse import urlencode
from django.utils import timezone
from django.conf import settings
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework import status
from rest_framework.decorators import action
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
from datetime import timedelta
# New imports for DRF class-based view
from rest_framework.views import APIView
from rest_framework import viewsets, mixins
from .serializers import (
    BlockSerializer,
    ReportSerializer,
    DashboardSerializer,
    ConnectionSerializer,
    ContactPhotoSerializer,
    UserSearchSerializer,
    InteractionSerializer,
    EventSerializer,
    UserProfileSerializer,
    TagSerializer,
)
from .models import PushDevice, ContactPhoto, delete_user_account, Block, blocked_person_ids, are_mutually_connected, disconnect_people, Connection, Interaction, Person, Account, Event, EventInvite, events_for_user, Tag, Notification, recompute_last_contact_date
from . import push
from .content_filter import BLOCKED_MESSAGE, has_blocked_terms
from .birthday_events import build_virtual_birthday_events
from .contact_match import replace_manual_contact, suggestions_for
from .dates import remember_client_timezone, today_for_person, today_for_request

from .forms import UserRegistrationForm

logger = logging.getLogger(__name__)


# -------------------------------------------------
# JWT helper
# -------------------------------------------------

def _tokens_for_user(user):
    """Return access + refresh token pair for a given user."""
    try:
        refresh = RefreshToken.for_user(user)
        return {
            'access': str(refresh.access_token),
            'refresh': str(refresh),
        }
    except Exception:
        # Common prod cause: token_blacklist tables missing after a partial deploy.
        logger.exception("Failed to mint JWT for user_id=%s", getattr(user, "pk", None))
        raise


def _revoke_all_refresh_tokens(user):
    """Blacklist every outstanding refresh token for `user` (signs out all devices)."""
    pending = OutstandingToken.objects.filter(user=user).exclude(blacklistedtoken__isnull=False)
    BlacklistedToken.objects.bulk_create(
        [BlacklistedToken(token=token) for token in pending],
        ignore_conflicts=True,
    )
    PushDevice.objects.filter(user=user).delete()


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
        return Account.objects.select_related("person").get(user=user).person
    except Account.DoesNotExist:
        try:
            with transaction.atomic():
                person = Person.objects.create(
                    first_name=user.first_name,
                    last_name=user.last_name,
                    email=user.email,
                    contact_email=user.email,
                )
                Account.objects.create(user=user, person=person)
                return person
        except IntegrityError:
            return Account.objects.select_related("person").get(user=user).person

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
                terms_version=settings.TERMS_VERSION,
                terms_accepted_at=timezone.now(),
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

    email = email.strip()
    # Match client lowercasing; store/lookup is case-sensitive on some DBs.
    email_lookup = email.lower()

    # Try authenticating with the provided value as both username and email
    user = authenticate(username=email, password=password)  # Try direct username auth
    if user is None and email_lookup != email:
        user = authenticate(username=email_lookup, password=password)

    if user is None:
        # If username auth failed, try to find user by email
        User = get_user_model()
        user_obj = None
        try:
            user_obj = User.objects.get(email__iexact=email)
        except (User.DoesNotExist, User.MultipleObjectsReturned):
            user_obj = None
        if user_obj is not None:
            if user_obj.check_password(password) and not user_obj.is_active:
                if Account.objects.filter(user=user_obj, suspended=True).exists():
                    return Response(
                        {
                            "success": False,
                            "message": "This account is suspended. Contact support@join-social.com for help.",
                        },
                        status=403,
                    )
                return Response(
                    {
                        "success": False,
                        "message": "Please verify your email before signing in.",
                        "requires_verification": True,
                    },
                    status=403,
                )
            user = authenticate(username=user_obj.username, password=password)

    if user is None:
        return Response(
            {"success": False, "message": "Invalid username/email or password"},
            status=401,
        )
    try:
        tokens = _tokens_for_user(user)
    except Exception:
        return Response(
            {
                "success": False,
                "message": "Login temporarily unavailable. Please try again shortly.",
            },
            status=503,
        )
    return Response(
        {
            "success": True,
            "message": "Login successful!",
            "tokens": tokens,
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

    if account.suspended:
        return Response({"success": False, "message": "Invalid verification code."}, status=400)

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
        if not user.is_active and not user.account.suspended:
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
    data = _request_data(request)
    refresh = _str_field(data, "refresh")
    if refresh:
        try:
            token = RefreshToken(refresh)
            token.blacklist()
        except TokenError:
            pass
        else:
            push_token = _str_field(data, "push_token")
            if PUSH_TOKEN_FORMAT.fullmatch(push_token):
                PushDevice.objects.filter(token=push_token, user_id=token["user_id"]).delete()
    return Response({"message": "Logged out successfully!"})


PUSH_TOKEN_FORMAT = re.compile(r"Expo(nent)?PushToken\[[\w-]{1,200}\]", re.ASCII)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def register_push_device(request):
    """Save this phone's Expo push token for the caller, taking it over from any earlier account."""
    token = _str_field(_request_data(request), "token")
    if not PUSH_TOKEN_FORMAT.fullmatch(token):
        return Response({"message": "Invalid push token."}, status=400)
    remember_client_timezone(request.user, request)
    PushDevice.objects.update_or_create(token=token, defaults={"user": request.user, "last_seen": timezone.now()})
    newest_first = request.user.push_devices.order_by("-last_seen", "-id").values_list("id", flat=True)
    PushDevice.objects.filter(id__in=list(newest_first[PushDevice.MAX_PER_USER:])).delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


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

    def get(self, request):
        user_person = get_or_create_person_for_user(request.user)
        today = today_for_request(request)
        window_start = today - timedelta(days=365)
        window_end = today + timedelta(days=365)

        # Keep a trip that started before the window if it is still going.
        persisted_events = events_for_user(request.user).prefetch_related('invites__invitee__account', 'invites__tags').filter(
            Q(end_date__gte=window_start, start_date__lte=window_end)
            | Q(end_date__isnull=True, start_date__gte=window_start, start_date__lte=window_end)
        ).order_by('start_date')
        serialized_events = EventSerializer(persisted_events, many=True, context={'request': request}).data
        birthday_events = build_virtual_birthday_events(
            user_person=user_person, today=today, request=request
        )
        events = list(serialized_events) + birthday_events
        events.sort(key=lambda item: (item.get("start_date") or "", str(item.get("id"))))

        # Invites are reachable only from here, so all of them come before the capped reminders.
        notifications = request.user.notifications.select_related('event', 'person').order_by('-created_at')
        notifications = [
            *notifications.filter(type=Notification.EVENT_INVITE, event__user__account__suspended=False),
            *notifications.exclude(type=Notification.EVENT_INVITE)[:10],
        ]

        data = {
            'user': request.user,
            'events': events,
            'notifications': notifications,
        }

        serializer = DashboardSerializer(data, context={'request': request})
        return Response(serializer.data)


class UserSearchViewSet(viewsets.ReadOnlyModelViewSet):
    """Search for users to add as contacts.

    Queries containing '@' only match an exact contact email, the address
    the person chose to show. The sign-in email is never searched.
    Other queries match names only, so emails cannot be enumerated.
    """
    serializer_class = UserSearchSerializer
    permission_classes = [IsAuthenticated]
    throttle_scope = "search"
    MIN_QUERY_LENGTH = 3
    MAX_RESULTS = 20

    def visible_users(self):
        User = get_user_model()
        queryset = User.objects.filter(
            is_active=True,
            account__isnull=False,
        ).exclude(id=self.request.user.id)
        return queryset.exclude(
            account__person_id__in=blocked_person_ids(get_or_create_person_for_user(self.request.user).id)
        ).select_related("account__person")

    def get_queryset(self):
        query = self.request.query_params.get('q', '').strip()
        if self.action != "retrieve" and len(query) < self.MIN_QUERY_LENGTH:
            return get_user_model().objects.none()

        queryset = self.visible_users()
        if self.action == "retrieve":
            return queryset

        if '@' in query:
            queryset = queryset.filter(account__person__contact_email__iexact=query)
        else:
            # Signup counts first and last name together toward the 3-letter minimum.
            queryset = queryset.alias(
                full_name=Concat("first_name", Value(" "), "last_name"),
                person_full_name=Concat("account__person__first_name", Value(" "), "account__person__last_name"),
            ).filter(Q(full_name__icontains=query) | Q(person_full_name__icontains=query))

        return queryset.order_by(
            "account__person__first_name", "account__person__last_name", "id"
        )

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())[:self.MAX_RESULTS]
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    def retrieve(self, request, *args, **kwargs):
        # Share links use the person id, which is what Add contact posts.
        person_id = str(kwargs.get("pk", ""))
        if not person_id.isdigit():
            return Response(status=status.HTTP_404_NOT_FOUND)
        user = get_object_or_404(self.get_queryset(), account__person_id=int(person_id))
        return Response(self.get_serializer(user).data)


class UserMatchAPIView(APIView):
    """Match address-book emails to app users.

    Matches the contact email. New accounts start with that set to the
    sign-in email, until the person changes it. The posted list is not stored.
    """
    permission_classes = [IsAuthenticated]
    throttle_scope = "match"
    MAX_EMAILS = 500

    def post(self, request):
        if not isinstance(request.data, Mapping):
            return Response(
                {"detail": "JSON object body required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        raw = request.data.get("emails")
        if not isinstance(raw, list):
            return Response(
                {"emails": ["Provide a list of emails."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(raw) > self.MAX_EMAILS:
            return Response(
                {"emails": [f"Send at most {self.MAX_EMAILS} emails."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        emails = []
        seen = set()
        for item in raw:
            if not isinstance(item, str):
                continue
            email = item.strip().lower()
            if "@" not in email or email in seen:
                continue
            seen.add(email)
            emails.append(email)

        if not emails:
            return Response([])

        User = get_user_model()
        users = (
            User.objects.filter(is_active=True, account__isnull=False)
            .exclude(id=request.user.id)
            .exclude(account__person_id__in=blocked_person_ids(get_or_create_person_for_user(request.user).id))
            .annotate(contact_email_lower=Lower("account__person__contact_email"))
            .filter(contact_email_lower__in=emails)
            .select_related("account__person")
            .order_by(
                "account__person__first_name",
                "account__person__last_name",
                "id",
            )
        )
        serializer = UserSearchSerializer(users, many=True, context={"request": request})
        return Response(serializer.data)


# =========================================================================
# VIEWSETS FOR MAIN MODELS
# =========================================================================

class ConnectionViewSet(viewsets.ModelViewSet):
    """Manage connections between people."""
    serializer_class = ConnectionSerializer
    permission_classes = [IsAuthenticated]

    def check_throttles(self, request):
        # Only uploads share the tighter budget; listing uses the same action.
        if self.action == 'photos' and request.method == 'POST':
            self.throttle_scope = "photo_upload"
        elif self.action == 'create' and isinstance(request.data, Mapping) and "target_person_id" in request.data:
            self.throttle_scope = "connection_request"
        super().check_throttles(request)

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
        connection = serializer.instance
        threshold = connection.no_contact_threshold
        still_due = (
            threshold is not None
            and (today_for_person(user_person) - connection.contact_since).days >= threshold
        )
        if not still_due:
            Notification.objects.filter(
                user=self.request.user,
                type=Notification.NO_CONTACT,
                person_id=connection.target_id,
            ).delete()

    @action(detail=True, methods=['post'])
    def accept(self, request, pk=None):
        """Accept a connection request."""
        user_person = get_or_create_person_for_user(request.user)
        with transaction.atomic():
            connection = (
                Connection.objects.select_for_update()
                .filter(pk=pk, target=user_person, status=Connection.PENDING)
                .first()
            )
            if not connection:
                return Response(
                    {"detail": "Connection is not in pending state"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            connection.status = Connection.ACCEPTED
            connection.save(update_fields=["status"])

            recip, created = Connection.objects.get_or_create(
                owner=user_person,
                target=connection.owner,
                defaults={"status": Connection.ACCEPTED},
            )
            if not created and recip.status != Connection.ACCEPTED:
                recip.status = Connection.ACCEPTED
                recip.save(update_fields=["status"])

        recompute_last_contact_date(connection.owner_id, connection.target_id)
        return Response({"detail": "Connection accepted"})

    @action(detail=True, methods=['post'])
    def decline(self, request, pk=None):
        """Decline a connection request."""
        user_person = get_or_create_person_for_user(request.user)
        with transaction.atomic():
            connection = (
                Connection.objects.select_for_update()
                .filter(pk=pk, target=user_person, status=Connection.PENDING)
                .first()
            )
            if not connection:
                return Response(
                    {"detail": "Connection is not in pending state"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            connection.status = Connection.DECLINED
            connection.save(update_fields=["status"])
        return Response({"detail": "Connection declined"})

    def destroy(self, request, *args, **kwargs):
        """Delete a connection and its reciprocal."""
        connection = self.get_object()
        user_person = get_or_create_person_for_user(request.user)

        if connection.owner != user_person:
            raise PermissionDenied("You can only delete connections you own")

        target_person = connection.target
        delete_manual_person = (
            not target_person.is_app_user and target_person.owner_id == user_person.id
        )
        pair = (user_person.id, connection.target_id)

        with transaction.atomic():
            disconnect_people(*pair)

            if delete_manual_person:
                target_person.delete()
            else:
                recompute_last_contact_date(pair[0], pair[1])

        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=False, methods=["get"], url_path="match-suggestions")
    def match_suggestions(self, request):
        """Manual contacts that share an email or phone with an app user.

        Looked up when the owner opens Contacts, so a phone added in onboarding
        is included. The new user is not notified.
        """
        owner = get_or_create_person_for_user(request.user)
        payload = []
        for connection, person in suggestions_for(owner):
            payload.append({
                "connection_id": connection.id,
                "manual_name": f"{connection.target.first_name or ''} {connection.target.last_name or ''}".strip(),
                "person_id": person.id,
                "first_name": person.first_name or "",
                "last_name": person.last_name or "",
            })
        return Response(payload)

    @action(detail=True, methods=["post"], url_path="replace-match")
    def replace_match(self, request, pk=None):
        owner = get_or_create_person_for_user(request.user)
        connection = self.get_object()
        person_id = request.data.get("person_id") if isinstance(request.data, Mapping) else None
        if not str(person_id or "").isdigit():
            return Response({"person_id": ["Choose the matching account."]}, status=status.HTTP_400_BAD_REQUEST)
        app_person = Person.objects.filter(pk=int(person_id), account__isnull=False).select_related("account__user").first()
        if app_person is None:
            return Response({"person_id": ["Choose the matching account."]}, status=status.HTTP_400_BAD_REQUEST)
        try:
            kept = replace_manual_contact(owner, connection, app_person)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        serializer = self.get_serializer(kept)
        return Response(serializer.data)

    def _gallery_pair(self):
        """(caller id, contact id) for a gallery the caller may open, else 404."""
        connection = self.get_object()
        me, target = self.request.user.account.person_id, connection.target
        if connection.owner_id != me or not (
            target.owner_id == me
            or (connection.is_mutual and target.id not in blocked_person_ids(me))
        ):
            raise NotFound()
        return me, target.id

    def _gallery(self, pair):
        # Suspending someone hides their photos and keeps the rows for review.
        return ContactPhoto.between(*pair).exclude(uploader__account__suspended=True)

    @action(detail=True, methods=['get', 'post'])
    def photos(self, request, pk=None):
        context = {"request": request}
        pair = self._gallery_pair()
        if request.method == 'GET':
            return Response(ContactPhotoSerializer(self._gallery(pair), many=True, context=context).data)

        uploader_id, contact_id = pair
        serializer = ContactPhotoSerializer(data=request.data, context=context)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            # Lock both connections so uploads to one gallery queue up and a disconnect can't miss this one.
            # shortcut: simultaneous uploads to different galleries can pass the 500 cap, lock per uploader if abused.
            list(Connection.objects.select_for_update().filter(
                Q(owner_id=uploader_id, target_id=contact_id) | Q(owner_id=contact_id, target_id=uploader_id)
            ).order_by("pk"))
            self._gallery_pair()
            error = ContactPhoto.limit_error(*pair)
            if error:
                return Response({"message": error}, status=status.HTTP_400_BAD_REQUEST)
            serializer.save(uploader_id=uploader_id, contact_id=contact_id)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['delete'], url_path=r'photos/(?P<photo_id>[0-9]{1,18})')
    def remove_photo(self, request, pk=None, photo_id=None):
        get_object_or_404(self._gallery(self._gallery_pair()), pk=photo_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class BlockViewSet(mixins.ListModelMixin,
                   mixins.CreateModelMixin,
                   mixins.DestroyModelMixin,
                   viewsets.GenericViewSet):
    """List, add, and remove the people the current user has blocked."""
    serializer_class = BlockSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        person = get_or_create_person_for_user(self.request.user)
        return Block.objects.filter(blocker=person).select_related("blocked")

    def perform_create(self, serializer):
        blocker = get_or_create_person_for_user(self.request.user)
        blocked = serializer.validated_data["person_id"]
        with transaction.atomic():
            serializer.instance, _ = Block.objects.get_or_create(blocker=blocker, blocked=blocked)
            disconnect_people(blocker.id, blocked.id)


class ReportAPIView(APIView):
    """File a report about another user and tell support."""
    permission_classes = [IsAuthenticated]
    throttle_scope = "report"

    def post(self, request):
        get_or_create_person_for_user(request.user)
        serializer = ReportSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        report = serializer.save()
        message = (
            f"Report #{report.id}: {report.get_reason_display()}\n"
            f"Reported account: {report.content['reported_email']}\n\n"
            "Review the saved content under Reports in the ops console or Django admin."
        )
        try:
            send_mail(f"New report #{report.id}", message, settings.DEFAULT_FROM_EMAIL, [settings.SUPPORT_EMAIL])
        except Exception:
            logger.exception("Report email failed for report_id=%s", report.id)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class InteractionViewSet(viewsets.ModelViewSet):
    """Manage interactions between people."""
    serializer_class = InteractionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user_person = get_or_create_person_for_user(self.request.user)
        # Own logs, plus interactions the other person explicitly shared.
        queryset = Interaction.objects.filter(
            Q(actor=user_person) | Q(target=user_person, shared=True)
        ).select_related('actor', 'target').order_by('-date', '-created_at')
        if self.action in ('update', 'partial_update', 'destroy'):
            # Both people write to one row; a stale copy could drop the other's note.
            queryset = queryset.select_for_update(of=('self',))

        target_person_id = self.request.query_params.get('target')
        if target_person_id:
            if not target_person_id.isdigit():
                return queryset.none()
            other_id = int(target_person_id)
            queryset = queryset.filter(
                Q(actor=user_person, target_id=other_id)
                | Q(actor_id=other_id, target=user_person)
            )

        return queryset

    def perform_create(self, serializer):
        user_person = get_or_create_person_for_user(self.request.user)
        # The serializer handles actor assignment from request data
        serializer.save()

    def update(self, request, *args, **kwargs):
        with transaction.atomic():
            return super().update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        with transaction.atomic():
            return super().destroy(request, *args, **kwargs)

    def perform_destroy(self, instance):
        if instance.shared:
            caller_id = self.request.user.account.person_id
            if caller_id == instance.actor_id:
                owner_id, note = instance.target_id, instance.target_private_note
            else:
                owner_id, note = instance.actor_id, instance.actor_private_note
            if note:
                instance.keep_private_copy(owner_id, note)
        instance.delete()


def _suggested_tag_name(people_tag_names):
    counts = {}
    for names in people_tag_names:
        for name in set(names or []):
            if name:
                counts[name] = counts.get(name, 0) + 1
    if not counts:
        return None
    return sorted(counts, key=lambda name: (-counts[name], name))[0]


def _default_guest_event_tag(request, event):
    """When a guest accepts, tag the event from the host contact if that contact has a tag."""
    guest = get_or_create_person_for_user(request.user)
    invite = event.invites.filter(invitee=guest, status=EventInvite.ACCEPTED).first()
    if invite is None or invite.tags.exists():
        return
    host = event.user.account.person
    connection = Connection.objects.filter(owner=guest, target=host).prefetch_related("tags").first()
    if connection is None:
        return
    chosen = _suggested_tag_name([list(connection.tags.values_list("name", flat=True))])
    tag = connection.tags.filter(name=chosen).first() if chosen else None
    if tag:
        invite.tags.set([tag])


class EventViewSet(viewsets.ModelViewSet):
    """Manage events."""
    serializer_class = EventSerializer
    permission_classes = [IsAuthenticated]
    throttle_scope = None

    def get_queryset(self):
        # Guests get read and leave access only; every other action is owner-only.
        statuses = ()
        if self.action == 'list':
            statuses = (EventInvite.ACCEPTED,)
        elif self.action in ('retrieve', 'accept', 'decline', 'destroy'):
            statuses = (EventInvite.PENDING, EventInvite.ACCEPTED)
        elif self.action in ('update', 'partial_update'):
            statuses = (EventInvite.ACCEPTED,)
        return events_for_user(self.request.user, statuses).prefetch_related(
            'people', 'tags', 'invites__invitee__account', 'invites__tags'
        ).order_by('start_date')

    def _invite_person(self, event, owner, person_id):
        """Send one invite. Returns an error message, or None when the invite was created."""
        with transaction.atomic():
            # Lock the connection so a concurrent disconnect or block can't miss this invite.
            list(Connection.objects.select_for_update().filter(owner=owner, target_id=person_id))
            invitee = event.people.filter(id=person_id, account__isnull=False).select_related("account").first()
            if (
                invitee is None
                or not are_mutually_connected(owner.id, invitee.id)
                or invitee.id in blocked_person_ids(owner.id)
            ):
                return "You can only invite connected contacts who are on this event."
            _, created = EventInvite.objects.get_or_create(event=event, invitee=invitee)
            if not created:
                return "This person has already been invited."
            notification = Notification(
                user_id=invitee.account.user_id, type=Notification.EVENT_INVITE, event=event, person=owner
            )
            notification.message = notification.invite_message()
            notification.save()
            push.notify_invite(notification.user_id, owner, event)
        return None

    @action(detail=True, methods=['post'], throttle_scope="event_invite")
    def invite(self, request, pk=None):
        event = self.get_object()
        owner = get_or_create_person_for_user(request.user)
        person_id = _request_data(request).get('person_id')
        if not isinstance(person_id, int) or not 0 < person_id < 2**63:
            return Response({"message": "person_id is required."}, status=status.HTTP_400_BAD_REQUEST)
        if has_blocked_terms(event.title) or has_blocked_terms(event.guest_note):
            return Response({"message": f"{BLOCKED_MESSAGE} Edit the event before inviting guests."}, status=status.HTTP_400_BAD_REQUEST)

        error = self._invite_person(event, owner, person_id)
        if error:
            return Response({"message": error}, status=status.HTTP_400_BAD_REQUEST)
        return Response(self.get_serializer(self.get_object()).data, status=status.HTTP_201_CREATED)

    def _respond(self, request, new_status):
        event = self.get_object()
        updated = event.invites.filter(
            invitee__account__user=request.user, status=EventInvite.PENDING
        ).update(status=new_status)
        if not updated:
            return Response({"message": "This invite is no longer pending."}, status=status.HTTP_400_BAD_REQUEST)
        event.notifications.filter(user=request.user, type=Notification.EVENT_INVITE).delete()
        if new_status == EventInvite.DECLINED:
            return Response(status=status.HTTP_204_NO_CONTENT)
        _default_guest_event_tag(request, event)
        return Response(self.get_serializer(self.get_object()).data)

    def update(self, request, *args, **kwargs):
        event = self.get_object()
        if event.user_id != request.user.id:
            return self._update_guest_tags(request, event)
        return super().update(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        event = self.get_object()
        if event.user_id != request.user.id:
            return self._update_guest_tags(request, event)
        return super().partial_update(request, *args, **kwargs)

    def _update_guest_tags(self, request, event):
        # Guests may change only their own tags. The host's event stays otherwise read-only.
        if set(request.data) - {"tag_ids"}:
            return Response({"message": "Guests can only change their own tags."}, status=status.HTTP_403_FORBIDDEN)
        tag_ids = request.data.get("tag_ids")
        if not isinstance(tag_ids, list) or any(not isinstance(tag_id, int) for tag_id in tag_ids):
            return Response({"tag_ids": "Choose your own tags."}, status=status.HTTP_400_BAD_REQUEST)
        guest = get_or_create_person_for_user(request.user)
        tags = list(Tag.objects.filter(owner=guest, id__in=tag_ids))
        if len(tags) != len(set(tag_ids)):
            return Response({"tag_ids": "One or more tags are not valid for this user."}, status=status.HTTP_400_BAD_REQUEST)
        invite = event.invites.get(invitee=guest, status=EventInvite.ACCEPTED)
        invite.tags.set(tags)
        event = self.get_queryset().get(pk=event.pk)
        return Response(self.get_serializer(event).data)

    @action(detail=True, methods=['post'])
    def accept(self, request, pk=None):
        return self._respond(request, EventInvite.ACCEPTED)

    @action(detail=True, methods=['post'])
    def decline(self, request, pk=None):
        return self._respond(request, EventInvite.DECLINED)

    def perform_create(self, serializer):
        event = serializer.save(user=self.request.user)
        # shortcut: create sends every eligible invite at once, so this skips the per-invite rate limit.
        if has_blocked_terms(event.title) or has_blocked_terms(event.guest_note):
            return
        owner = get_or_create_person_for_user(self.request.user)
        for person_id in event.people.values_list("id", flat=True):
            if person_id != owner.id:
                self._invite_person(event, owner, person_id)

    def perform_destroy(self, instance):
        if instance.user_id == self.request.user.id:
            instance.delete()
            return
        # A guest leaves. Keeping the row as declined stops the owner from re-inviting.
        instance.invites.filter(invitee__account__user=self.request.user).update(status=EventInvite.DECLINED)
        instance.notifications.filter(user=self.request.user).delete()

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        serialized_events = self.get_serializer(queryset, many=True).data

        user_person = get_or_create_person_for_user(request.user)
        today = today_for_request(request)
        birthday_events = build_virtual_birthday_events(
            user_person=user_person, today=today, request=request
        )

        merged_events = list(serialized_events) + birthday_events
        when = request.query_params.get("when")
        if when in ("upcoming", "past"):
            today_iso = today.isoformat()
            merged_events = [
                item for item in merged_events
                if ((item.get("end_date") or item.get("start_date") or "") < today_iso) == (when == "past")
            ]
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

        try:
            tag, created = Tag.objects.get_or_create(
                owner=user_person, name=name, defaults={"color": color}
            )
        except IntegrityError:
            tag = Tag.objects.get(owner=user_person, name=name)
            created = False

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

        delete_user_account(user)

        return Response({"message": "Account deleted successfully."}, status=status.HTTP_204_NO_CONTENT)
