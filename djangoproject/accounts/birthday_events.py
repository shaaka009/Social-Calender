from __future__ import annotations

import calendar
from datetime import date
from types import SimpleNamespace
from typing import Dict, Iterable, List

from .dates import today_for_person
from .models import Connection, Person
from .serializers import PersonSerializer, TagSerializer, can_view_person_details


def add_months(value: date, months: int) -> date:
    """Return a date shifted by whole calendar months."""
    month_index = value.month - 1 + months
    year = value.year + month_index // 12
    month = month_index % 12 + 1
    max_day = calendar.monthrange(year, month)[1]
    day = min(value.day, max_day)
    return date(year, month, day)


def _safe_date(year: int, month: int, day: int) -> date:
    """Build date and clamp invalid day-of-month (e.g., Feb 29 in non-leap years)."""
    max_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(day, max_day))


def _birthday_occurrences_around_today(birthday: date, today: date) -> tuple[date, date]:
    this_year = _safe_date(today.year, birthday.month, birthday.day)

    if this_year <= today:
        last_occurrence = this_year
    else:
        last_occurrence = _safe_date(today.year - 1, birthday.month, birthday.day)

    if this_year >= today:
        next_occurrence = this_year
    else:
        next_occurrence = _safe_date(today.year + 1, birthday.month, birthday.day)

    return last_occurrence, next_occurrence


def _display_name(person_data: Dict, person_id: int) -> str:
    full_name = f"{person_data.get('first_name') or ''} {person_data.get('last_name') or ''}".strip()
    # email here is the shared contact email (or blank), never the login email.
    return full_name or person_data.get("email") or f"Person {person_id}"


def _birthday_title(name: str) -> str:
    if name.endswith("s"):
        return f"{name}' Birthday"
    return f"{name}'s Birthday"


def _birthday_tags_by_person_id(user_person: Person, context: Dict) -> Dict[int, list]:
    """One tag per contact, using the same pick as guest event tags."""
    # views imports this module, so the shared picker is loaded here.
    from .views import _suggested_tag_name

    tags_by_person: Dict[int, list] = {}
    connections = (
        Connection.objects.filter(owner=user_person, status=Connection.ACCEPTED)
        .prefetch_related("tags")
    )
    for conn in connections:
        tags = list(conn.tags.all())
        chosen = _suggested_tag_name([[tag.name for tag in tags]])
        tag = next((item for item in tags if item.name == chosen), None) if chosen else None
        tags_by_person[conn.target_id] = (
            TagSerializer([tag], many=True, context=context).data if tag else []
        )
    return tags_by_person


def _build_virtual_birthday_event(
    person: Person, occurrence: date, source_today: date, person_data: Dict, tags: list
) -> Dict:
    name = _display_name(person_data, person.id)
    title = _birthday_title(name)
    display_title = title
    # Age is private when the birthday itself is private.
    if person_data.get("details_visible") and person.birthday:
        turning_age = occurrence.year - person.birthday.year
        if turning_age > 0:
            display_title = f"{title} (turning {turning_age})"

    event_id = f"virtual-birthday-{person.id}-{occurrence.isoformat()}"
    return {
        "id": event_id,
        "start_date": occurrence.isoformat(),
        "end_date": None,
        "type": "birthday",
        "title": title,
        "display_title": display_title,
        "notes": "",
        "people": [person_data],
        "person": person_data,
        "tags": tags,
        "created_at": None,
        "updated_at": None,
        "is_virtual": True,
        "source": "person_birthday",
        "person_id": person.id,
        "time_bucket": "upcoming" if occurrence >= source_today else "past",
    }


def birthday_people_for_user(user_person: Person) -> Iterable[Person]:
    """This user, plus everyone they have accepted."""
    people_by_id: Dict[int, Person] = {user_person.id: user_person}
    accepted_connections = (
        Connection.objects.filter(owner=user_person, status=Connection.ACCEPTED)
        .select_related("target")
    )
    for conn in accepted_connections:
        people_by_id[conn.target.id] = conn.target
    return people_by_id.values()


def birthday_contacts_on(user, today: date) -> List[Person]:
    """Contacts whose birthday falls on `today`, under the same visibility rule as the calendar."""
    context = {"request": SimpleNamespace(user=user)}
    user_person = user.account.person
    return [
        person for person in birthday_people_for_user(user_person)
        if person.id != user_person.id
        and person.birthday
        and _safe_date(today.year, person.birthday.month, person.birthday.day) == today
        and can_view_person_details(context, person)
    ]


def build_virtual_birthday_events(user_person: Person, today: date | None = None, request=None) -> List[Dict]:
    """Return birthday events that fall within +/- 6 months of today.

    People whose contact details are hidden (a one-sided accept) are skipped.
    Their birthday date is itself a private field.
    """
    today = today or today_for_person(user_person)
    window_start = add_months(today, -6)
    window_end = add_months(today, 6)
    context = {"request": request}
    tags_by_person = _birthday_tags_by_person_id(user_person, context)

    result: List[Dict] = []
    for person in birthday_people_for_user(user_person):
        if not person.birthday or not can_view_person_details(context, person):
            continue
        person_data = PersonSerializer(person, context=context).data
        tags = tags_by_person.get(person.id, [])

        last_occurrence, next_occurrence = _birthday_occurrences_around_today(person.birthday, today)
        candidates = [last_occurrence, next_occurrence]

        seen_dates = set()
        for occurrence in candidates:
            if occurrence in seen_dates:
                continue
            seen_dates.add(occurrence)

            if window_start <= occurrence <= window_end:
                result.append(_build_virtual_birthday_event(person, occurrence, today, person_data, tags))

    result.sort(key=lambda item: item["start_date"])
    return result
