import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React from "react";
import { Alert, FlatList, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { theme } from "../../../constants/theme";
import { signOut } from "../../../helpers/api";
import { wp } from "../../../helpers/common";
import { useOneShot, useSubmitGuard } from "../../../helpers/useSubmitGuard";

const SETTINGS_OPTIONS = [
  { key: "account", label: "Account", icon: "person-circle-outline", route: "/profile/settings/account" },
  { key: "about", label: "About", icon: "information-circle-outline", route: "/profile/settings/about" },
];

const SettingsScreen = () => {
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
      <FlatList
        data={SETTINGS_OPTIONS}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <View style={styles.titleRow}>
              <TouchableOpacity
                style={styles.backButton}
                onPress={() => router.back()}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Back"
              >
                <Ionicons name="chevron-back" size={wp(7)} color={theme.colors.text} />
              </TouchableOpacity>
              <Text style={styles.title} accessibilityRole="header">Settings</Text>
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.optionRow}
            onPress={() => router.push(item.route)}
            accessibilityRole="button"
            accessibilityLabel={item.label}
          >
            <View style={styles.optionLeft}>
              <Ionicons name={item.icon} size={wp(5.2)} color={theme.colors.text} />
              <Text style={styles.optionText}>{item.label}</Text>
            </View>
            <Ionicons name="chevron-forward" size={wp(5)} color={theme.colors.textLight} />
          </TouchableOpacity>
        )}
        ListFooterComponent={
          <View style={styles.footerActions}>
            <TouchableOpacity
              style={styles.subtleAction}
              onPress={handleSignOut}
              disabled={isSigningOut}
              accessibilityRole="button"
            >
              <Ionicons name="log-out-outline" size={wp(4.8)} color={theme.colors.error} />
              <Text style={styles.signOutText}>{isSigningOut ? "Signing Out…" : "Sign Out"}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.deleteAction}
              onPress={handleDeleteAccount}
              accessibilityRole="button"
            >
              <Ionicons name="trash-outline" size={wp(5)} color={theme.colors.error} />
              <Text style={styles.deleteActionText}>Delete Account</Text>
            </TouchableOpacity>
          </View>
        }
      />
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  listContent: {
    paddingHorizontal: wp(5),
    paddingTop: wp(3),
    paddingBottom: wp(8),
  },
  headerBlock: {
    marginBottom: wp(2),
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: wp(3),
    marginLeft: -wp(2),
  },
  backButton: {
    paddingVertical: wp(1),
    paddingHorizontal: wp(1),
    marginRight: wp(1),
  },
  title: {
    fontSize: wp(8.5),
    fontWeight: "600",
    color: theme.colors.text,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: wp(4),
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  optionLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: wp(3),
  },
  optionText: {
    fontSize: wp(4.2),
    color: theme.colors.text,
    fontWeight: "500",
  },
  footerActions: {
    marginTop: wp(6),
    paddingTop: wp(2),
    gap: wp(1),
  },
  subtleAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: wp(2.5),
    paddingVertical: wp(3),
  },
  signOutText: {
    fontSize: wp(4),
    color: theme.colors.error,
    fontWeight: "500",
  },
  deleteAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: wp(2.5),
    paddingVertical: wp(3),
  },
  deleteActionText: {
    fontSize: wp(4.2),
    color: theme.colors.error,
    fontWeight: "700",
  },
});

export default SettingsScreen;
