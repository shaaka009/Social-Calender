import { todayLocalISO } from './common.js';

const ABOUT_EVENT = new Set(['UPCOMING_EVENT', 'EVENT_INVITE']);

const eventIdOf = (notification) => {
  const event = notification?.event;
  return event && typeof event === 'object' ? event.id : event;
};

const eventForNotification = (notification, events) => {
  const eventId = eventIdOf(notification);
  return eventId == null ? null : events.find((item) => String(item.id) === String(eventId)) || null;
};

/** Host first name, or last name if that is all we have. Same rule as event cards. */
export function notificationHostName(notification, events = []) {
  if (!ABOUT_EVENT.has(notification?.type)) return null;
  const event = eventForNotification(notification, events);
  const host = event?.host
    || (notification.type === 'EVENT_INVITE' ? notification.person : null);
  return host?.first_name || host?.last_name || null;
}

const eventStartOf = (notification, events) => {
  const event = eventForNotification(notification, events);
  return event?.start_date || notification?.date || null;
};

/**
 * Home notifications: soonest upcoming event first, then past events
 * (most recently past first), then undated events, then everything else
 * in the order the server sent it.
 */
export function sortHomeNotifications(notifications = [], events = [], today = todayLocalISO()) {
  const upcoming = [];
  const past = [];
  const undated = [];
  const other = [];

  notifications.forEach((note, index) => {
    if (!ABOUT_EVENT.has(note?.type)) {
      other.push(note);
      return;
    }
    const date = eventStartOf(note, events);
    const item = { note, index, date };
    if (!date) undated.push(item);
    else if (date < today) past.push(item);
    else upcoming.push(item);
  });

  const byDate = (direction) => (a, b) => {
    if (a.date !== b.date) return direction * a.date.localeCompare(b.date);
    return a.index - b.index;
  };

  upcoming.sort(byDate(1));
  past.sort(byDate(-1));

  return [
    ...upcoming.map((item) => item.note),
    ...past.map((item) => item.note),
    ...undated.map((item) => item.note),
    ...other,
  ];
}
