"""Rate limiting for auth endpoints.

Client-IP resolution is configured in settings (TRUST_CF_CONNECTING_IP,
NUM_PROXIES); see the comment there for the trade-offs.
"""

import hashlib
import ipaddress
from collections.abc import Mapping

from django.conf import settings
from rest_framework import throttling


def _valid_ip(value):
    try:
        return str(ipaddress.ip_address((value or "").strip()))
    except ValueError:
        return None


def get_client_ip(request):
    if getattr(settings, "TRUST_CF_CONNECTING_IP", False):
        cf_ip = _valid_ip(request.META.get("HTTP_CF_CONNECTING_IP"))
        if cf_ip:
            return cf_ip
    return throttling.BaseThrottle().get_ident(request)


class ClientIPMixin:
    def get_ident(self, request):
        return get_client_ip(request)


class AnonRateThrottle(ClientIPMixin, throttling.AnonRateThrottle):
    pass


class UserRateThrottle(ClientIPMixin, throttling.UserRateThrottle):
    pass


class _ClientScopeThrottle(ClientIPMixin, throttling.SimpleRateThrottle):
    """Limit per authenticated user, or per client IP for anonymous requests."""

    def get_cache_key(self, request, view):
        user = getattr(request, "user", None)
        if user is not None and user.is_authenticated:
            ident = f"user-{user.pk}"
        else:
            ident = self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class SigninRateThrottle(_ClientScopeThrottle):
    scope = "auth_signin"


class AuthEmailRateThrottle(_ClientScopeThrottle):
    scope = "auth_email"


class AuthCodeRateThrottle(_ClientScopeThrottle):
    scope = "auth_code"


class _TargetEmailThrottle(throttling.SimpleRateThrottle):
    """Limit per email address named in the request body, regardless of client IP.

    Stops one account / inbox from being hammered through many IPs.
    """

    email_field = "email"

    def get_cache_key(self, request, view):
        data = request.data
        if not isinstance(data, Mapping):
            return None
        email = data.get(self.email_field)
        if not isinstance(email, str):
            return None
        email = email.strip().lower()
        if not email:
            return None
        # Hash so raw addresses don't end up in cache keys.
        digest = hashlib.sha256(email.encode("utf-8")).hexdigest()
        return self.cache_format % {"scope": self.scope, "ident": digest}


class SigninEmailRateThrottle(_TargetEmailThrottle):
    scope = "auth_signin_email"


class EmailTargetRateThrottle(_TargetEmailThrottle):
    """Shared budget for every endpoint that sends mail to `email`."""

    scope = "auth_email_target"


class NewLoginEmailTargetRateThrottle(EmailTargetRateThrottle):
    email_field = "new_email"
