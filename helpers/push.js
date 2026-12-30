import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { ENDPOINTS, apiFetch } from './api';
import { storePushToken } from './auth';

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

export function usePushNotifications() {
  useEffect(() => {
    if (!pushSupported) return undefined;
    registerForPush();
    const appState = AppState.addEventListener('change', (status) => {
      if (status === 'active') registerForPush();
    });
    return () => appState.remove();
  }, []);
}
