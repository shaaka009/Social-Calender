"""Match a saved manual contact to an app user by email or phone."""

from django.db import transaction

from .models import (
    Connection,
    ContactPhoto,
    Event,
    Interaction,
    Notification,
    Person,
    blocked_person_ids,
    recompute_last_contact_date,
)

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


def _app_people_for(owner):
    blocked = blocked_person_ids(owner.id)
    return (
        Person.objects.filter(account__user__is_active=True, account__suspended=False)
        .exclude(id=owner.id)
        .exclude(id__in=blocked)
        .select_related("account")
    )


def suggestions_for(owner):
    """Manual contacts whose email or phone matches an active app user."""
    manuals = list(
        Connection.objects.filter(
            owner=owner, status=Connection.ACCEPTED, target__owner=owner
        ).select_related("target")
    )
    if not manuals:
        return []
    app_people = list(_app_people_for(owner))
    found = []
    for connection in manuals:
        for person in app_people:
            if _same_person(connection.target, person):
                found.append((connection, person))
    return found


def _retarget_links(owner_id, old_id, new_id):
    Interaction.objects.filter(actor_id=owner_id, target_id=old_id).update(target_id=new_id)
    Interaction.objects.filter(actor_id=old_id, target_id=owner_id).update(actor_id=new_id)
    for event in Event.objects.filter(people=old_id):
        event.people.add(new_id)
        event.people.remove(old_id)
    ContactPhoto.objects.filter(uploader_id=owner_id, contact_id=old_id).update(contact_id=new_id)
    ContactPhoto.objects.filter(uploader_id=old_id, contact_id=owner_id).update(uploader_id=new_id)
    Notification.objects.filter(person_id=old_id).update(person_id=new_id)


def _merge_connection(kept, manual):
    if manual.notes and manual.notes not in (kept.notes or ""):
        kept.notes = "\n\n".join(part for part in (kept.notes, manual.notes) if part)
    if not kept.nickname and manual.nickname:
        kept.nickname = manual.nickname
    if not kept.organization and manual.organization:
        kept.organization = manual.organization
    if kept.no_contact_threshold is None and manual.no_contact_threshold is not None:
        kept.no_contact_threshold = manual.no_contact_threshold
    kept.save()
    kept.tags.add(*manual.tags.all())


def replace_manual_contact(owner, connection, app_person):
    """Point this manual contact at the app user and keep notes, tags, and events."""
    manual = connection.target
    if connection.owner_id != owner.id or manual.owner_id != owner.id:
        raise ValueError("Not your manual contact.")
    if not _same_person(manual, app_person):
        raise ValueError("That account does not match this contact.")
    if not app_person.account.user.is_active or app_person.account.suspended:
        raise ValueError("That account is not available.")
    if app_person.id in blocked_person_ids(owner.id) or app_person.id == owner.id:
        raise ValueError("That account is not available.")

    with transaction.atomic():
        connection = Connection.objects.select_for_update().get(pk=connection.pk)
        manual = Person.objects.select_for_update().get(pk=connection.target_id)
        if not connection.notes and manual.notes:
            connection.notes = manual.notes
            connection.save(update_fields=["notes"])
        _retarget_links(owner.id, manual.id, app_person.id)
        existing = (
            Connection.objects.select_for_update()
            .filter(owner=owner, target=app_person)
            .first()
        )
        if existing:
            _merge_connection(existing, connection)
            if existing.status != Connection.ACCEPTED:
                existing.status = Connection.ACCEPTED
                existing.save(update_fields=["status"])
            connection.delete()
            kept = existing
        else:
            # One-sided: the new user is not told and is not connected back.
            connection.target = app_person
            connection.status = Connection.ACCEPTED
            connection.save(update_fields=["target", "status"])
            kept = connection
        manual.delete()
        recompute_last_contact_date(owner.id, app_person.id)
    return kept
