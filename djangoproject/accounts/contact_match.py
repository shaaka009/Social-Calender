"""Match a saved manual contact to an app user by email or phone."""

from .models import Connection, Person, blocked_person_ids

_PHONE_TYPE = ("phone", "mobile", "cell", "whatsapp")


def _email(value):
    email = (value or "").strip().lower()
    return email if "@" in email else ""


def _phone(value):
    # shortcut: phones match on digits, with a leading US 1 ignored, upgrade if numbers need full E.164.
    digits = "".join(ch for ch in str(value or "") if ch.isdigit())
    if len(digits) == 11 and digits.startswith("1"):
        digits = digits[1:]
    return digits


def _extra_values(person, phone):
    values = []
    for row in person.extra_contacts or []:
        if not isinstance(row, dict):
            continue
        kind = str(row.get("type") or "").lower()
        if phone and any(token in kind for token in _PHONE_TYPE):
            values.append(row.get("value"))
        elif not phone and "email" in kind:
            values.append(row.get("value"))
    return values


def _keys(person, app_user):
    # App users are found by the contact email they chose to show, not the sign-in email.
    emails = {_email(person.contact_email if app_user else person.email)}
    if not app_user:
        emails.update(_email(value) for value in _extra_values(person, phone=False))
    emails.discard("")
    phones = {_phone(person.phone)}
    phones.update(_phone(value) for value in _extra_values(person, phone=True))
    phones.discard("")
    return emails, phones


def _same_person(manual, app_person):
    manual_emails, manual_phones = _keys(manual, app_user=False)
    app_emails, app_phones = _keys(app_person, app_user=True)
    return bool(manual_emails & app_emails or manual_phones & app_phones)


def suggestions_for(owner):
    """Manual contacts whose email or phone matches an active app user."""
    manuals = list(
        Connection.objects.filter(
            owner=owner, status=Connection.ACCEPTED, target__owner=owner
        ).select_related("target")
    )
    if not manuals:
        return []
    blocked = blocked_person_ids(owner.id)
    # Already invited or connected: the owner can use the normal request instead.
    invited = set(
        Connection.objects.filter(owner=owner)
        .exclude(status=Connection.DECLINED)
        .values_list("target_id", flat=True)
    )
    app_people = list(
        Person.objects.filter(account__user__is_active=True, account__suspended=False)
        .exclude(id=owner.id)
        .exclude(id__in=blocked)
        .exclude(id__in=invited)
        .select_related("account")
    )
    found = []
    for connection in manuals:
        for person in app_people:
            if _same_person(connection.target, person):
                found.append((connection, person))
    return found
