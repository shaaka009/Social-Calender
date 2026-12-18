import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../../constants/theme";

const ACCOUNT_OPTIONS = [
  {
    key: "change_account_email",
    label: "Change sign-in email",
    icon: "mail-outline",
    route: "/profile/change-login-email",
  },
  {
    key: "change_password",
    label: "Change password",
    icon: "key-outline",
    route: "/profile/settings/change-password",
  },
  {
    key: "delete_account",
    label: "Delete account",
    icon: "trash-outline",
    route: "/profile/settings/delete-account",
    destructive: true,
  },
];

const AccountSettingsScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();

  return (
    <ScreenWrapper>
      <FlatList
        data={ACCOUNT_OPTIONS}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.container}
        renderItem={({ item }) => {
          const color = item.destructive ? theme.colors.dangerText : theme.colors.text;
          return (
            <TouchableOpacity
              style={styles.optionRow}
              onPress={() => router.push(item.route)}
              accessibilityRole="button"
              accessibilityLabel={item.label}
            >
              <View style={styles.optionLeft}>
                <Ionicons name={item.icon} size={22} color={color} />
                <Text style={[styles.optionText, { color }]}>{item.label}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={theme.colors.textLight} />
            </TouchableOpacity>
          );
        }}
      />
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    padding: screenPadding,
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
});

export default AccountSettingsScreen;
