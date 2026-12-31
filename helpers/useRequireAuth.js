import { router, usePathname, useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { rememberAddLink } from './addLink';
import { hasLikelySession } from './api';
import { ignorePushTaps } from './push';

const PUBLIC_SEGMENTS = new Set([
  'welcome',
  '(auth)',
  'onboarding',
  'reset-password',
  'verify-email',
]);

/**
 * Redirect unauthenticated users away from protected routes.
 * Splash (`index`) handles its own session check.
 */
export default function useRequireAuth() {
  const segments = useSegments();
  const pathname = usePathname();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const root = segments[0];

    // Splash route manages its own redirect.
    if (!root || root === 'index') {
      setChecking(false);
      return undefined;
    }

    if (PUBLIC_SEGMENTS.has(root)) {
      setChecking(false);
      return ignorePushTaps();
    }

    (async () => {
      const ok = await hasLikelySession();
      if (cancelled) return;
      if (!ok) {
        if (root === 'add') rememberAddLink(pathname.split('/')[2]);
        router.replace('/welcome');
      }
      setChecking(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [segments, pathname]);

  return checking;
}
