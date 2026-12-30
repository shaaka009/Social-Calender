"""Push notifications through the Expo Push Service. Off while EXPO_ACCESS_TOKEN is unset."""

import json
import logging
import threading
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from django.conf import settings
from django.db import connections, transaction

from .models import Notification, PushDevice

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
    if not settings.EXPO_ACCESS_TOKEN:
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
