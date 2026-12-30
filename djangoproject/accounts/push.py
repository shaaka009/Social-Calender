"""Push notifications through the Expo Push Service. Off while EXPO_ACCESS_TOKEN is unset."""

import json
import logging
import threading
from datetime import timedelta
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from django.conf import settings
from django.db import connections, transaction
from django.db.models import Q

from .dates import now_for_person
from .models import Account, Connection, Notification, PushDevice

logger = logging.getLogger(__name__)

API = "https://exp.host/--/api/v2/push/"
# Matches `owner` and `slug` in app.json.
EXPO_PROJECT = "@yinlor/social-calendar"


class PushError(Exception):
    def __init__(self, code, details=None):
        super().__init__(code)
        self.code = code
        self.details = details or {}


def _post(path, payload):
    request = Request(
        API + path,
        data=json.dumps(payload).encode(),
        headers={
            "Accept": "application/json",
            "Content-Type": "application/json",
            "Authorization": f"Bearer {settings.EXPO_ACCESS_TOKEN}",
        },
    )
    try:
        with urlopen(request, timeout=10) as response:
            return json.load(response)["data"]
    except HTTPError as exc:
        try:
            error = json.load(exc)["errors"][0]
            failure = PushError(error["code"], error.get("details"))
        except Exception:
            failure = PushError(f"HTTP {exc.code}")
        raise failure from None
    except Exception as exc:
        raise PushError(type(exc).__name__) from None


def _chunks(items, size):
    return [items[i:i + size] for i in range(0, len(items), size)]


def _handle_error(device, result):
    # Expo's messages quote the token, so only the code is logged.
    code = (result.get("details") or {}).get("error", "unknown")
    if code == "DeviceNotRegistered":
        PushDevice.objects.filter(pk=device.pk).delete()
    else:
        logger.error("Push delivery failed: %s", code)


def _send_batch(batch):
    try:
        return batch, _post("send", [message for _, message in batch])
    except PushError as exc:
        if exc.code != "PUSH_TOO_MANY_EXPERIENCE_IDS" or EXPO_PROJECT not in exc.details:
            raise
        ours = set(exc.details[EXPO_PROJECT])
        foreign = [device.pk for device, _ in batch if device.token not in ours]
        PushDevice.objects.filter(pk__in=foreign).delete()
        logger.warning("Dropped %d push devices from other Expo projects", len(foreign))
        batch = [item for item in batch if item[0].token in ours]
        return batch, _post("send", [message for _, message in batch])


def send(messages):
    """Send `{user_id: message}` to each user's devices. Returns the ids of users Expo didn't accept."""
    if not settings.EXPO_ACCESS_TOKEN or not messages:
        return set()
    devices = PushDevice.objects.filter(
        user_id__in=messages, user__is_active=True, last_seen__gte=PushDevice.expiry_cutoff()
    ).order_by("id")
    items = [(d, {"to": d.token, "sound": "default", **messages[d.user_id]}) for d in devices]
    failed = set()
    for batch in _chunks(items, 100):
        try:
            batch, tickets = _send_batch(batch)
        except PushError as exc:
            logger.error("Push send failed: %s", exc.code)
            failed.update(device.user_id for device, _ in batch)
            continue
        for (device, _), ticket in zip(batch, tickets):
            if ticket.get("status") == "ok":
                PushDevice.objects.filter(pk=device.pk).update(receipt_id=ticket["id"])
            else:
                _handle_error(device, ticket)
    return failed


def check_receipts():
    if not settings.EXPO_ACCESS_TOKEN:
        return
    pending = {d.receipt_id: d for d in PushDevice.objects.exclude(receipt_id="")}
    for ids in _chunks(list(pending), 1000):
        try:
            receipts = _post("getReceipts", {"ids": ids})
        except PushError as exc:
            logger.error("Push receipt check failed: %s", exc.code)
            continue
        for receipt_id, receipt in receipts.items():
            if receipt.get("status") != "ok" and receipt_id in pending:
                _handle_error(pending[receipt_id], receipt)
        PushDevice.objects.filter(receipt_id__in=list(receipts)).update(receipt_id="")


def _first_name(person):
    name = (person.first_name or "").strip()
    return "" if "@" in name else name


def _send_in_thread(messages):
    try:
        send(messages)
    except Exception as exc:
        logger.error("Push failed: %s", type(exc).__name__)
    finally:
        connections.close_all()


def _send_after_commit(user_id, body, data):
    # shortcut: best-effort delivery in a thread, move to a queue and worker if lost invites matter.
    if not settings.EXPO_ACCESS_TOKEN or not Account.objects.filter(user_id=user_id, push_invites=True).exists():
        return

    def start():
        try:
            threading.Thread(
                target=_send_in_thread, args=({user_id: {"body": body, "data": data}},), daemon=True
            ).start()
        except RuntimeError:
            logger.error("Push failed: could not start a thread")

    transaction.on_commit(start)


def notify_invite(user_id, host, event):
    _send_after_commit(
        user_id,
        f"{_first_name(host) or 'Someone'} invited you to an event",
        {"type": Notification.EVENT_INVITE, "event": event.id},
    )


def notify_connection_request(user_id):
    _send_after_commit(user_id, "You have a new connection request", {"type": "CONNECTION_REQUEST"})


def _reminder(notification, today, connection_ids):
    """(text, data) for one reminder, or None when its contact is gone."""
    if notification.type == Notification.UPCOMING_EVENT:
        day = "today" if notification.event.start_date == today else "tomorrow"
        return f"You have an event {day}", {"type": notification.type, "event": notification.event_id}
    connection_id = connection_ids.get(notification.person_id)
    if connection_id is None:
        return None
    name = _first_name(notification.person)
    if notification.type == Notification.BIRTHDAY:
        text = f"It's {name}'s birthday today" if name else "One of your contacts has a birthday today"
    else:
        text = f"It's been a while since you talked to {name or 'a contact'}"
    return text, {"type": notification.type, "connection_id": connection_id}


def due_reminders(user):
    """(notification ids, message) for reminders due now in the user's daytime, else ([], None)."""
    person = user.account.person
    now = now_for_person(person)
    if not 9 <= now.hour < 21:
        return [], None
    today = now.date()
    tomorrow = today + timedelta(days=1)
    due = list(
        Notification.objects.filter(user=user, pushed=False)
        .filter(
            Q(type=Notification.NO_CONTACT)
            | Q(type=Notification.BIRTHDAY, date=today)
            | Q(type=Notification.UPCOMING_EVENT, event__start_date__in=(today, tomorrow))
        )
        .exclude(person__account__suspended=True)
        .exclude(event__user__account__suspended=True)
        .select_related("event", "person")
    )
    if not due:
        return [], None
    connection_ids = dict(
        Connection.objects.filter(
            owner=person, status=Connection.ACCEPTED, target_id__in=[n.person_id for n in due if n.person_id]
        ).values_list("target_id", "id")
    )
    reminders = [r for r in (_reminder(n, today, connection_ids) for n in due) if r]
    ids = [n.id for n in due]
    if not reminders or not user.account.push_reminders:
        return ids, None
    if len(reminders) == 1:
        body, data = reminders[0]
    else:
        body, data = f"You have {len(reminders)} reminders", {"type": "REMINDERS"}
    midnight = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return ids, {"body": body, "data": data, "expiration": int(midnight.timestamp())}


def send_reminders(due_by_user):
    """Push `{user_id: (ids, message)}` and mark what Expo accepted, including users with no device or reminders off."""
    failed = send({user_id: message for user_id, (_, message) in due_by_user.items() if message})
    handled = [i for user_id, (ids, _) in due_by_user.items() if user_id not in failed for i in ids]
    Notification.objects.filter(id__in=handled).update(pushed=True)
