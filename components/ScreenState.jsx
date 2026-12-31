import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useMemo } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { spacing, useTheme } from "../constants/theme";
import CustomButton from "./CustomButton";
import IconButton from "./IconButton";
import ScreenWrapper from "./ScreenWrapper";

const goBack = () => {
  if (router.canGoBack()) router.back();
  else router.replace("/home");
};

/**
 * Full-screen loading / error / not-found state with a way out.
 *
 *   if (isLoading) return <ScreenState loading />;
 *   if (isError) return <ScreenState error={error} onRetry={refetch} />;
 *   if (!contact) return <ScreenState message="This contact no longer exists." />;
 *
 * Tab screens (no stack to pop) should pass `showBack={false}`.
 * Profile, home, and map also pass `showSettings` so a failed load still reaches Sign Out.
 */
const ScreenState = ({
  loading = false,
  error = null,
  message,
  onRetry,
  showBack = true,
  showSettings = false,
  title,
}) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const errorText =
    message ||
    (error ? error.message || "Something went wrong. Please try again." : "Nothing to show here.");

  return (
    <ScreenWrapper keyboardAvoiding={false}>
      <View style={styles.header}>
        {showBack ? (
          <IconButton name="chevron-back" size={28} onPress={goBack} accessibilityLabel="Go back" />
        ) : (
          <View style={styles.backButton} />
        )}
        {title ? (
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        ) : null}
        {showSettings ? (
          <IconButton
            name="settings-outline"
            onPress={() => router.push("/profile/settings")}
            accessibilityLabel="Settings"
          />
        ) : (
          <View style={styles.backButton} />
        )}
      </View>

      <View style={styles.body}>
        {loading ? (
          <ActivityIndicator size="large" color={theme.colors.primaryDark} accessibilityLabel="Loading" />
        ) : (
          <>
            <Ionicons
              name={error ? "cloud-offline-outline" : "information-circle-outline"}
              size={44}
              color={theme.colors.textLight}
            />
            <Text style={styles.message}>{errorText}</Text>
            {onRetry ? (
              <CustomButton title="Try again" variant="outline" onPress={() => onRetry()} style={styles.retry} />
            ) : null}
          </>
        )}
      </View>
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  backButton: {
    width: theme.hitTarget,
    height: theme.hitTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    ...theme.typography.subheading,
    flex: 1,
    textAlign: "center",
    color: theme.colors.text,
  },
  body: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xxxl,
    gap: spacing.md,
  },
  message: {
    ...theme.typography.body,
    color: theme.colors.textLight,
    textAlign: "center",
  },
  retry: {
    marginTop: spacing.sm,
    minWidth: 160,
  },
});

export default ScreenState;
