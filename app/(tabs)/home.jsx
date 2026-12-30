import { router } from "expo-router";
import React, { useCallback } from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import CalendarPreview from "../../components/home/CalendarPreview";
import HeaderGreeting from "../../components/home/HeaderGreeting";
import NotificationList from "../../components/home/NotificationList";
import ScreenState from "../../components/ScreenState";
import ScreenWrapper from "../../components/ScreenWrapper";
import { screenPadding, useTheme } from "../../constants/theme";
import useDashboard from "../../helpers/useDashboard";
import useRefresh from "../../helpers/useRefresh";

const Home = () => {
  const theme = useTheme();
  const { data: dashboard, isLoading, error, refetch } = useDashboard();
  const { refreshing, onRefresh } = useRefresh(refetch);

  const handleNotificationPress = useCallback((notification) => {
    if (notification.type === 'UPCOMING_EVENT' || notification.type === 'EVENT_INVITE') {
      // `notification.event` can be the event ID (number) or an object
      let eventId = null;
      if (notification.event && typeof notification.event === 'object') {
        eventId = notification.event.id;
      } else if (notification.event) {
        eventId = notification.event;
      }

      if (eventId) {
        router.push(`/events/${eventId}`);
      }
    } else if (notification.type === 'NO_CONTACT' || notification.type === 'BIRTHDAY') {
      const connId = notification.connection_id;
      if (connId) {
        router.push(`/contacts/${connId}`);
      }
    }
  }, []);

  if (isLoading) {
    return <ScreenState loading showBack={false} />;
  }
  if (error && !dashboard) {
    return <ScreenState error={error} onRetry={refetch} showBack={false} />;
  }

  return (
    <ScreenWrapper>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.primaryDark} />
        }
      >
        <HeaderGreeting user={dashboard?.user} />

        <CalendarPreview events={dashboard?.events || []} />
        <NotificationList
          notifications={dashboard?.notifications || []}
          onNotificationPress={handleNotificationPress}
        />
      </ScrollView>
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: screenPadding,
  },
});

export default Home;
