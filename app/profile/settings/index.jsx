import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import { Alert, FlatList, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import ScreenHeader from "../../../components/ScreenHeader";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../../constants/theme";
import { signOut } from "../../../helpers/api";
import { useOneShot, useSubmitGuard } from "../../../helpers/useSubmitGuard";

const SETTINGS_OPTIONS = [
  { key: "account", label: "Account", icon: "person-circle-outline", route: "/profile/settings/account" },
  { key: "notifications", label: "Notifications", icon: "notifications-outline", route: "/profile/settings/notifications" },
  { key: "past-interactions", label: "Past interactions", icon: "chatbubbles-outline", route: "/profile/settings/past-interactions" },
  { key: "blocked", label: "Blocked people", icon: "ban-outline", route: "/profile/settings/blocked" },
  { key: "about", label: "About", icon: "information-circle-outline", route: "/profile/settings/about" },
];

const SettingsScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isSubmitting: isSigningOut, run: runSignOut } = useSubmitGuard();
  const goOnce = useOneShot();

  const handleSignOut = () => {
    if (isSigningOut) return;
    Alert.alert("Sign Out", "Are you sure you want to sign out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: () => {
          runSignOut(async () => {
            try {
              await signOut();
            } finally {
              await queryClient.cancelQueries();
              queryClient.clear();
              goOnce(() => router.replace("/welcome"));
            }
          });
        },
      },
    ]);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete Account",
      "This will permanently delete your account and all data. Continue?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Continue",
          style: "destructive",
          onPress: () => router.push("/profile/settings/delete-account"),
        },
      ]
    );
  };

  return (
    <ScreenWrapper>
      <ScreenHeader variant="large" title="Settings" onBack={() => router.back()} />
      <FlatList
        data={SETTINGS_OPTIONS}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.optionRow}
            onPress={() => router.push(item.route)}
            accessibilityRole="button"
            accessibilityLabel={item.label}
          >
            <View style={styles.optionLeft}>
              <Ionicons name={item.icon} size={22} color={theme.colors.text} />
              <Text style={styles.optionText}>{item.label}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={theme.colors.textLight} />
          </TouchableOpacity>
        )}
        ListFooterComponent={
          <View style={styles.footerActions}>
            <TouchableOpacity
              style={styles.footerAction}
              onPress={handleSignOut}
              disabled={isSigningOut}
              accessibilityRole="button"
              accessibilityState={{ disabled: isSigningOut, busy: isSigningOut }}
            >
              <Ionicons name="log-out-outline" size={20} color={theme.colors.dangerText} />
              <Text style={styles.signOutText}>{isSigningOut ? "Signing Out…" : "Sign Out"}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.footerAction}
              onPress={handleDeleteAccount}
              accessibilityRole="button"
            >
              <Ionicons name="trash-outline" size={20} color={theme.colors.dangerText} />
              <Text style={styles.deleteActionText}>Delete Account</Text>
            </TouchableOpacity>
          </View>
        }
      />
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  listContent: {
    paddingHorizontal: screenPadding,
    paddingBottom: spacing.xxxl,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: theme.hitTarget,
    paddingVertical: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  optionLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  optionText: {
    flexShrink: 1,
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
    fontWeight: "500",
  },
  footerActions: {
    marginTop: spacing.xxl,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  footerAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: theme.hitTarget,
    paddingVertical: spacing.md,
  },
  signOutText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.dangerText,
    fontWeight: "500",
  },
  deleteActionText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.dangerText,
    fontWeight: "700",
  },
});

export default SettingsScreen;
