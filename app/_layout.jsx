import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform, StatusBar } from 'react-native';
import { useTheme } from '../constants/theme';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { RootSiblingParent } from 'react-native-root-siblings';
import KeyboardDoneAccessory from '../components/KeyboardDoneAccessory';
import { setOnSessionExpired } from '../helpers/api';
import useRequireAuth from '../helpers/useRequireAuth';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Keep recently fetched screen data warm across quick tab/screen switches.
      staleTime: 60 * 1000,
      gcTime: 10 * 60 * 1000,
      retry: 1,
    },
  },
});

export default function Layout() {
  const theme = useTheme();
  useRequireAuth();

  useEffect(() => {
    // When a session dies mid-use (refresh token rejected), drop cached data
    // and send the user back to the welcome screen instead of leaving them on
    // an authenticated screen with failing requests.
    setOnSessionExpired(() => {
      queryClient.clear();
      router.replace('/welcome');
    });
    return () => setOnSessionExpired(null);
  }, []);

  useEffect(() => {
    // React Query only knows about window focus on web; on native, treat the
    // app returning to the foreground as focus so stale screens refetch.
    if (Platform.OS === 'web') return undefined;
    const sub = AppState.addEventListener('change', (status) => {
      focusManager.setFocused(status === 'active');
    });
    return () => sub.remove();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <StatusBar
        barStyle={theme.dark ? 'light-content' : 'dark-content'}
        backgroundColor={theme.colors.background}
      />
      <QueryClientProvider client={queryClient}>
        <RootSiblingParent>
          <KeyboardDoneAccessory />
          <Stack
            screenOptions={{
              headerShown: false,
            }}
          >
            {/* The tab shell is the app root. Swiping it must not reveal login. */}
            <Stack.Screen name="(tabs)" options={{ gestureEnabled: false }} />
          </Stack>
        </RootSiblingParent>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
