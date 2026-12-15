/**
 * Home becomes the only screen. Welcome, sign-in, and onboarding are dropped
 * so the back gesture has nothing behind the tabs.
 */
export function resetToHome(navigation) {
  navigation.reset({
    index: 0,
    routes: [{ name: "(tabs)" }],
  });
}
