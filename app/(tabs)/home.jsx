import React from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import CalendarPreview from "../../components/home/CalendarPreview";
import HeaderGreeting from "../../components/home/HeaderGreeting";
import NotificationList from "../../components/home/NotificationList";
import PushPrompt from "../../components/home/PushPrompt";
import ScreenState from "../../components/ScreenState";
import ScreenWrapper from "../../components/ScreenWrapper";
import { screenPadding, useTheme } from "../../constants/theme";
import { handleNotificationPress } from "../../helpers/notifications";
import useDashboard from "../../helpers/useDashboard";
import useRefresh from "../../helpers/useRefresh";

const Home = () => {
  const theme = useTheme();
  const { data: dashboard, isLoading, error, refetch } = useDashboard();
  const { refreshing, onRefresh } = useRefresh(refetch);

  if (isLoading) {
    return <ScreenState loading showBack={false} showSettings />;
  }
  if (error && !dashboard) {
    return <ScreenState error={error} onRetry={refetch} showBack={false} showSettings />;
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
        <PushPrompt />

        <CalendarPreview events={dashboard?.events || []} />
        <NotificationList
          notifications={dashboard?.notifications || []}
          events={dashboard?.events || []}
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
