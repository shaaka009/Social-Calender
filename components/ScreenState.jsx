import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "../constants/theme";
import CustomButton from "./CustomButton";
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
 */
const ScreenState = ({
  loading = false,
  error = null,
  message,
  onRetry,
  showBack = true,
  title,
}) => {
  const errorText =
    message ||
    (error ? error.message || "Something went wrong. Please try again." : "Nothing to show here.");

  return (
    <ScreenWrapper keyboardAvoiding={false}>
      <View style={styles.header}>
        {showBack ? (
          <Pressable
            onPress={goBack}
            style={styles.backButton}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={26} color={theme.colors.text} />
          </Pressable>
        ) : (
          <View style={styles.backButton} />
        )}
        {title ? (
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        ) : null}
        <View style={styles.backButton} />
      </View>

      <View style={styles.body}>
        {loading ? (
          <ActivityIndicator size="large" color={theme.colors.primary} accessibilityLabel="Loading" />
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

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    flex: 1,
    textAlign: "center",
    fontSize: 18,
    fontWeight: "600",
    color: theme.colors.text,
  },
  body: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    gap: 12,
  },
  message: {
    fontSize: 16,
    color: theme.colors.textLight,
    textAlign: "center",
  },
  retry: {
    marginTop: 8,
    minWidth: 160,
  },
});

export default ScreenState;
