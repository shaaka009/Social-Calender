"""Civil 'today' for a person, from the timezone their phone last reported."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

UTC = ZoneInfo("UTC")


def _zone(name):
    if not name or len(name) > 64:
        return None
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return None


def now_for_person(person):
    account = getattr(person, "account", None) if person is not None else None
    tz = _zone(getattr(account, "timezone", None)) or UTC
    return datetime.now(tz)


def today_for_person(person):
    return now_for_person(person).date()


def remember_client_timezone(user, request):
    """Store X-Client-Timezone when it is a real zone and different from the saved one."""
    if request is None or user is None or not getattr(user, "is_authenticated", False):
        return
    headers = getattr(request, "headers", None)
    raw = (headers.get("X-Client-Timezone") if headers is not None else "") or ""
    raw = raw.strip()
    if _zone(raw) is None:
        return
    from .models import Account

    try:
        account = user.account
    except Account.DoesNotExist:
        return
    if account.timezone == raw:
        return
    account.timezone = raw
    account.save(update_fields=["timezone"])


def today_for_request(request):
    user = getattr(request, "user", None)
    remember_client_timezone(user, request)
    if user is not None and getattr(user, "is_authenticated", False):
        from .models import Account

        try:
            return today_for_person(user.account.person)
        except Account.DoesNotExist:
            pass
    return datetime.now(UTC).date()


MINIMUM_AGE = 18
UNDERAGE_MESSAGE = f"You must be at least {MINIMUM_AGE} to use Social Calendar."


def is_underage(birth_date):
    # One day of slack for time zones ahead of UTC.
    today = datetime.now(UTC).date() + timedelta(days=1)
    had_birthday = (today.month, today.day) >= (birth_date.month, birth_date.day)
    return today.year - birth_date.year - (not had_birthday) < MINIMUM_AGE
