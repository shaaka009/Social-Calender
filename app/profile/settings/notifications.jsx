import React, { useEffect, useMemo, useState } from "react";
import { AppState, Linking, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import CustomButton from "../../../components/CustomButton";
import ScreenState from "../../../components/ScreenState";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../../constants/theme";
import { enablePush, getPushPermission } from "../../../helpers/push";
import useProfile, { useUpdateProfileMutation } from "../../../helpers/useProfile";

const OPTIONS = [
  { key: "push_reminders", label: "Reminders", hint: "Upcoming events, birthdays, and people you haven't talked to in a while." },
  { key: "push_invites", label: "Invites and requests", hint: "Event invitations and connection requests." },
];

const NotificationSettingsScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { data: profile, isLoading, error, refetch } = useProfile();
  const mutation = useUpdateProfileMutation();
  const [changes, setChanges] = useState({});
  const [permission, setPermission] = useState(null);

  useEffect(() => {
    const check = () => getPushPermission().then(setPermission).catch(() => {});
    check();
    // Picks up a change made in iOS Settings.
    const sub = AppState.addEventListener("change", (status) => {
      if (status === "active") check();
    });
    return () => sub.remove();
  }, []);

  if (isLoading) return <ScreenState loading showBack={false} />;
  if (!profile) return <ScreenState error={error} onRetry={refetch} showBack={false} />;

  const toggle = (key, value) => {
    setChanges((prev) => ({ ...prev, [key]: value }));
    mutation.mutateAsync({ [key]: value }).catch(() => setChanges((prev) => ({ ...prev, [key]: !value })));
  };

  return (
    <ScreenWrapper keyboardAvoiding={false}>
      <ScrollView contentContainerStyle={styles.container}>
        {permission && !permission.granted ? (
          <View style={styles.notice}>
            <Text style={styles.label}>Notifications are off on this phone</Text>
            {permission.canAskAgain ? (
              <CustomButton title="Turn on" onPress={() => enablePush().then(setPermission).catch(() => {})} />
            ) : (
              <CustomButton title="Open iOS Settings" variant="outline" onPress={() => Linking.openSettings().catch(() => {})} />
            )}
          </View>
        ) : null}

        {OPTIONS.map(({ key, label, hint }) => (
          <View key={key} style={styles.row}>
            <View style={styles.text}>
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.hint}>{hint}</Text>
            </View>
            <Switch
              value={changes[key] ?? profile[key]}
              onValueChange={(value) => toggle(key, value)}
              trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
              thumbColor={theme.colors.background}
              ios_backgroundColor={theme.colors.border}
              accessibilityLabel={label}
              accessibilityHint={hint}
            />
          </View>
        ))}

        {mutation.isError ? (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {mutation.error.message || "Couldn't save that change."}
          </Text>
        ) : null}

        <Text style={styles.hint}>
          These choices apply to all your devices. Reminders still appear on Home.
        </Text>
        <Text style={styles.hint}>
          To hide notification previews until your phone is unlocked, open iOS Settings → Notifications → Show Previews and choose When Unlocked.
        </Text>
      </ScrollView>
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    padding: screenPadding,
    paddingBottom: spacing.xxxl,
    gap: spacing.lg,
  },
  notice: {
    padding: spacing.lg,
    gap: spacing.md,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingBottom: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  text: {
    flex: 1,
    gap: spacing.xs,
  },
  label: {
    ...theme.typography.bodyStrong,
    color: theme.colors.text,
  },
  hint: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
  },
  error: {
    ...theme.typography.bodySmall,
    color: theme.colors.dangerText,
  },
});

export default NotificationSettingsScreen;
