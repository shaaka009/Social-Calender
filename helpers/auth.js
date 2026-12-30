import { Image } from 'expo-image';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const ACCESS_TOKEN_KEY = 'auth_access_token';
const REFRESH_TOKEN_KEY = 'auth_refresh_token';

// SecureStore works on iOS/Android. Web uses localStorage so a reload keeps the session.
const isNative = Platform.OS === 'ios' || Platform.OS === 'android';

// Used only when localStorage is missing (tests, or a render with no window).
const _mem = {};

function _browserStorage() {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // Private mode or a non-browser runtime.
  }
  return null;
}

async function _get(key) {
  if (isNative) {
    return SecureStore.getItemAsync(key);
  }
  const store = _browserStorage();
  if (store) return store.getItem(key);
  return _mem[key] ?? null;
}

async function _set(key, value) {
  if (isNative) {
    return SecureStore.setItemAsync(key, value);
  }
  const store = _browserStorage();
  if (store) {
    store.setItem(key, value);
    return;
  }
  _mem[key] = value;
}

async function _del(key) {
  if (isNative) {
    return SecureStore.deleteItemAsync(key);
  }
  const store = _browserStorage();
  if (store) store.removeItem(key);
  delete _mem[key];
}

// -------------------------------------------------------
// Public API
// -------------------------------------------------------

export async function getAccessToken() {
  return _get(ACCESS_TOKEN_KEY);
}

export async function getRefreshToken() {
  return _get(REFRESH_TOKEN_KEY);
}

export async function storeTokens({ access, refresh }) {
  await _set(ACCESS_TOKEN_KEY, access);
  await _set(REFRESH_TOKEN_KEY, refresh);
}

export async function clearTokens() {
  await _del(ACCESS_TOKEN_KEY);
  await _del(REFRESH_TOKEN_KEY);
  // Every way a session ends lands here. A cache failure must not block it.
  await Promise.allSettled([Image.clearMemoryCache(), Image.clearDiskCache()]);
}

/**
 * Decode a JWT and decide whether it is expired.
 * Returns `true` if the token is missing, unreadable, or past its `exp`
 * (minus a small clock-skew buffer). When we can't decode it we return
 * `true` so the caller falls back to a server-side refresh, which validates
 * the token for real.
 */
export function isTokenExpired(token, skewSeconds = 30) {
  if (!token) return true;
  try {
    const payload = token.split('.')[1];
    if (!payload || typeof atob !== 'function') return true;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const { exp } = JSON.parse(atob(normalized + '='.repeat(padLen)));
    if (!exp) return true;
    return Date.now() / 1000 >= exp - skewSeconds;
  } catch {
    return true;
  }
}

// Remember a failed age check for a day so it can't be retried at once.
const AGE_BLOCK_KEY = 'signup_age_blocked_until';
const AGE_BLOCK_MS = 24 * 60 * 60 * 1000;

export async function isAgeBlocked() {
  return Number(await _get(AGE_BLOCK_KEY)) > Date.now();
}

export async function rememberAgeBlock() {
  await _set(AGE_BLOCK_KEY, String(Date.now() + AGE_BLOCK_MS));
}
