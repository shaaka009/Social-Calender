import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { ENDPOINTS, apiFetch, hasLikelySession } from './api';
import { storePushToken } from './auth';
import { notificationRoute } from './notifications';

// Push is iOS only. The tap API throws on web, so the library isn't loaded elsewhere.
export const pushSupported = Platform.OS === 'ios';
const Notifications = pushSupported ? require('expo-notifications') : null;

/** Register this phone for the signed-in user when iOS allows notifications. Never throws. */
export async function registerForPush() {
  if (!pushSupported) return;
  try {
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted) return;
    const { data: token } = await Notifications.getExpoPushTokenAsync();
    // Stored first so a sign-out during the request still removes it.
    await storePushToken(token);
    await apiFetch(ENDPOINTS.PUSH_DEVICES, { method: 'POST', body: JSON.stringify({ token }) });
  } catch (error) {
    // The next launch or return to the foreground tries again.
    console.warn('Push registration failed:', error.message);
  }
}

const PROMPTED_KEY = 'push_prompted';

/** iOS permission for notifications, or null where push isn't supported. */
export async function getPushPermission() {
  return pushSupported ? Notifications.getPermissionsAsync() : null;
}

export async function enablePush() {
  const permission = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  if (permission.granted) registerForPush();
  return permission;
}

export async function shouldOfferPush() {
  if (!pushSupported || (await SecureStore.getItemAsync(PROMPTED_KEY))) return false;
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'undetermined';
}

export async function answerPushOffer(accept) {
  await SecureStore.setItemAsync(PROMPTED_KEY, '1');
  if (accept) await enablePush();
}

const payloadOf = (notification) => notification.request.content.data || {};

function refreshFor(queryClient, data) {
  const keys = [['dashboard'], ['connections']];
  if (data.event) keys.push(['event', String(data.event)]);
  if (data.connection_id) keys.push(['connection', String(data.connection_id)]);
  keys.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
}

/** Register for push and handle taps while the signed-in tabs are mounted. */
export function usePushNotifications() {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!pushSupported) return undefined;
    registerForPush();
    const appState = AppState.addEventListener('change', (status) => {
      if (status === 'active') registerForPush();
    });

    const open = async (response) => {
      if (!response) return;
      Notifications.clearLastNotificationResponse();
      if (!(await hasLikelySession())) return;
      const data = payloadOf(response.notification);
      refreshFor(queryClient, data);
      const route = notificationRoute(data);
      if (route) router.push(route);
      else router.dismissTo('/home');
    };
    const tapped = Notifications.addNotificationResponseReceivedListener(open);
    const received = Notifications.addNotificationReceivedListener((n) => refreshFor(queryClient, payloadOf(n)));
    open(Notifications.getLastNotificationResponse());

    return () => [appState, tapped, received].forEach((sub) => sub.remove());
  }, [queryClient]);
}

/** Drop taps made while signed out so they can't open under the next account. */
export function ignorePushTaps() {
  if (!pushSupported) return undefined;
  const drop = () => Notifications.clearLastNotificationResponse();
  drop();
  const tapped = Notifications.addNotificationResponseReceivedListener(drop);
  return () => tapped.remove();
}
