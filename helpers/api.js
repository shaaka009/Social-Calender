import Constants from 'expo-constants';
import { clearTokens, getAccessToken, getPushToken, getRefreshToken, isTokenExpired, storeTokens } from './auth';
import { shouldEndSession } from './sessionExpiry';

// Callback invoked when a session definitively expires (refresh token rejected).
// Registered by the root layout to redirect to /welcome and clear cached data.
let _onSessionExpired = null;
export function setOnSessionExpired(fn) {
  _onSessionExpired = fn;
}

const DEFAULT_API_BASE = 'http://127.0.0.1:8000';

/** Dev-only. Release builds always use EXPO_PUBLIC_API_URL. */
function shouldUseLocalApi() {
  const flag = process.env.EXPO_PUBLIC_USE_LOCAL_API?.trim().toLowerCase();
  return flag === '1' || flag === 'true' || flag === 'yes';
}

/**
 * EXPO_PUBLIC_API_URL wins (production, tunnels, custom setups), unless
 * EXPO_PUBLIC_USE_LOCAL_API is set in a dev build. In that case use the same
 * host Expo uses for Metro (LAN IP when you scan the QR code) so Django on
 * :8000 is reachable from a physical device. A release build with no URL
 * uses https://api.join-social.com instead of crashing.
 */
function resolveApiBaseUrl() {
  if (!__DEV__ || !shouldUseLocalApi()) {
    const fromEnv = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
    if (fromEnv) return fromEnv;
  }

  // Release builds must not fall back to localhost. The public API is the
  // production default when EXPO_PUBLIC_API_URL was not inlined at build time.
  if (!__DEV__) {
    return 'https://api.join-social.com';
  }

  const raw = Constants.expoConfig?.hostUri;
  if (!raw) return DEFAULT_API_BASE;

  let hostname;
  try {
    const normalized = raw.includes('://') ? raw : `http://${raw}`;
    hostname = new URL(normalized).hostname;
  } catch {
    return DEFAULT_API_BASE;
  }

  if (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname === '::1'
  ) {
    return DEFAULT_API_BASE;
  }

  const privateLan =
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(hostname);

  if (privateLan || hostname === '10.0.2.2' || hostname.endsWith('.local')) {
    return `http://${hostname}:8000`;
  }

  // e.g. Expo tunnel — set EXPO_PUBLIC_API_URL to a reachable API base
  return DEFAULT_API_BASE;
}

export const API_BASE_URL = resolveApiBaseUrl();

function clientTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export const ENDPOINTS = {
  SIGN_IN: `${API_BASE_URL}/api/signin/`,
  SIGN_UP: `${API_BASE_URL}/api/signup/`,
  VERIFY_EMAIL: `${API_BASE_URL}/api/verify-email/`,
  RESEND_VERIFICATION_EMAIL: `${API_BASE_URL}/api/verify-email/resend/`,
  REQUEST_LOGIN_EMAIL_CHANGE: `${API_BASE_URL}/api/login-email/change/request/`,
  VERIFY_LOGIN_EMAIL_CHANGE: `${API_BASE_URL}/api/login-email/change/verify/`,
  SIGN_OUT: `${API_BASE_URL}/api/signout/`,
  TOKEN_REFRESH: `${API_BASE_URL}/api/token/refresh/`,
  PASSWORD_RESET: `${API_BASE_URL}/api/password-reset/`,
  PASSWORD_RESET_CONFIRM: (uid, token) => {
    const u = encodeURIComponent(String(uid ?? ''));
    const t = encodeURIComponent(String(token ?? ''));
    return `${API_BASE_URL}/api/password-reset/${u}/${t}/`;
  },
  USER: `${API_BASE_URL}/api/user/`,
  PUSH_DEVICES: `${API_BASE_URL}/api/push-devices/`,
  DASHBOARD: `${API_BASE_URL}/api/dashboard/`,
  CONNECTIONS: `${API_BASE_URL}/api/connections/`,
  CONTACT_MATCHES: `${API_BASE_URL}/api/connections/match-suggestions/`,
  CONTACT_REPLACE: (id) => `${API_BASE_URL}/api/connections/${id}/replace-match/`,
  USER_SEARCH: `${API_BASE_URL}/api/users/search/`,
  USER_MATCH: `${API_BASE_URL}/api/users/match/`,
  INTERACTIONS: `${API_BASE_URL}/api/interactions/`,
  EVENTS: `${API_BASE_URL}/api/events/`,
  EVENT_DETAIL: (id) => `${API_BASE_URL}/api/events/${id}/`,
  PROFILE: `${API_BASE_URL}/api/profile/`,
  CHANGE_PASSWORD: `${API_BASE_URL}/api/account/change-password/`,
  DELETE_ACCOUNT: `${API_BASE_URL}/api/account/delete/`,
  BLOCKS: `${API_BASE_URL}/api/blocks/`,
  REPORTS: `${API_BASE_URL}/api/reports/`,
  TAGS: `${API_BASE_URL}/api/tags/`,
  TAG_DETAIL: (id) => `${API_BASE_URL}/api/tags/${id}/`,
};

// -----------------------------------------------------------------
// Internal: attempt to refresh the access token using the refresh
// token.  Returns `true` if successful.
// -----------------------------------------------------------------
let _refreshPromise = null;

async function _refreshAccessToken() {
  // Deduplicate concurrent refreshes
  if (_refreshPromise) return _refreshPromise;

  _refreshPromise = (async () => {
    const refreshToken = await getRefreshToken();
    if (!refreshToken) {
      await clearTokens();
      _onSessionExpired?.();
      return false;
    }

    try {
      const res = await fetch(ENDPOINTS.TOKEN_REFRESH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh: refreshToken }),
      });

      if (shouldEndSession({ status: res.status, refreshToken })) {
        // Refresh token expired, revoked, or invalid → force logout
        await clearTokens();
        _onSessionExpired?.();
        return false;
      }
      // Throttled (429) or server trouble: keep the session and let the caller retry later.
      if (!res.ok) return false;

      const data = await res.json();
      await storeTokens({
        access: data.access,
        refresh: data.refresh ?? refreshToken, // keep old refresh if server didn't rotate
      });
      return true;
    } catch {
      return false;
    } finally {
      _refreshPromise = null;
    }
  })();

  return _refreshPromise;
}

// -----------------------------------------------------------------
// Sign out: ask the server to revoke the refresh token (best effort,
// bounded by a timeout), then always clear local tokens.
// -----------------------------------------------------------------
const SIGN_OUT_TIMEOUT_MS = 5000;

export async function signOut() {
  const refresh = await getRefreshToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SIGN_OUT_TIMEOUT_MS);
  try {
    if (refresh) {
      const pushToken = await getPushToken();
      await fetch(ENDPOINTS.SIGN_OUT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh, ...(pushToken && { push_token: pushToken }) }),
        signal: controller.signal,
      });
    }
  } catch {
    // Offline or timed out: the token still expires on its own.
  } finally {
    clearTimeout(timer);
    await clearTokens();
  }
}

/**
 * Local-only check for app launch: never waits on the network. With an
 * expired access token but a live refresh token, the refresh runs in the
 * background; if the server rejects it, onSessionExpired sends the user to
 * /welcome.
 */
export async function hasLikelySession() {
  const access = await getAccessToken();
  if (access && !isTokenExpired(access)) return true;
  const refresh = await getRefreshToken();
  if (!refresh || isTokenExpired(refresh, 0)) return false;
  _refreshAccessToken().catch(() => {});
  return true;
}

// -----------------------------------------------------------------
// Public fetch wrapper: attaches JWT, auto-refreshes on 401, throws
// on non-2xx.
// -----------------------------------------------------------------
export const apiFetch = async (url, options = {}, _retried = false) => {
  const accessToken = await getAccessToken();

  // Build headers
  const isFormData = options.body instanceof FormData;
  const headers = {
    'X-Client-Timezone': clientTimezone(),
    ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...options.headers,
  };

  try {
    const response = await fetch(url, {
      ...options,
      headers,
    });

    // 401 and we haven't retried yet → try refreshing
    if (response.status === 401 && !_retried) {
      const refreshed = await _refreshAccessToken();
      if (refreshed) {
        return apiFetch(url, options, true);
      }
      // Refresh failed — surface the 401
    }

    // 204 No Content
    if (response.status === 204) return null;

    let data = null;
    const text = await response.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        // Non-JSON body (e.g. an HTML 500/502 error page from the server or a
        // proxy). Don't crash on the parse — keep the raw text so we can still
        // surface a meaningful error with the real HTTP status below.
        data = null;
      }
    }

    if (!response.ok) {
      let fieldMessage = null;
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        for (const value of Object.values(data)) {
          if (typeof value === 'string' && value) {
            fieldMessage = value;
            break;
          }
          if (Array.isArray(value) && value.length) {
            const first = value.find((item) => typeof item === 'string' && item);
            if (first) {
              fieldMessage = first;
              break;
            }
          }
        }
      }
      const message =
        data?.message ||
        data?.detail ||
        fieldMessage ||
        (response.status >= 500
          ? 'Something went wrong on our end. Please try again.'
          : 'Request failed. Please try again.');
      const error = new Error(message);
      error.status = response.status;
      error.data = data;
      throw error;
    }

    // Response was OK but the body wasn't valid JSON — genuinely unexpected.
    if (text && data === null) {
      const error = new Error('Invalid JSON response from server');
      error.status = response.status;
      throw error;
    }

    return data;
  } catch (error) {
    if (error.status >= 500 || !error.status) {
      console.error(`API Request to ${url} failed:`, error.message);
    }
    throw error;
  }
};
