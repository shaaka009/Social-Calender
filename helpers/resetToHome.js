import { router } from "expo-router";
import { takeAddLink } from "./addLink";

/**
 * Home becomes the only screen. Welcome, sign-in, and onboarding are dropped
 * so the back gesture has nothing behind the tabs.
 *
 * The root router ignores a partial reset. Copy the current state and mark it
 * complete (`stale: false`) or Get Started and sign-in stay put.
 */
export function resetToHome(navigation) {
  const state = navigation.getState();
  navigation.reset({
    ...state,
    stale: false,
    index: 0,
    routes: [{ name: "(tabs)" }],
  });
  const addId = takeAddLink();
  if (addId) router.push(`/add/${addId}`);
}
