import { router } from 'expo-router';

/** Screen a Home notification or push payload opens, or null. */
export function notificationRoute({ type, event, connection_id: connectionId }) {
  switch (type) {
    case 'UPCOMING_EVENT':
    case 'EVENT_INVITE': {
      // `event` can be the event ID (number) or an object
      const eventId = event && typeof event === 'object' ? event.id : event;
      return eventId ? `/events/${eventId}` : null;
    }
    case 'NO_CONTACT':
    case 'BIRTHDAY':
      return connectionId ? `/contacts/${connectionId}` : null;
    case 'CONNECTION_REQUEST':
      return '/contacts/requests';
    default:
      return null;
  }
}

export function handleNotificationPress(notification) {
  const route = notificationRoute(notification);
  if (route) router.push(route);
}
