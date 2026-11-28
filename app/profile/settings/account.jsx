import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { theme } from "../../../constants/theme";
import { wp } from "../../../helpers/common";

const ACCOUNT_OPTIONS = [
  {
    key: "change_account_email",
    label: "Change Account Email",
    icon: "mail-outline",
    route: "/profile/change-login-email",
  },
  {
    key: "change_password",
    label: "Change Password",
    icon: "key-outline",
    route: "/profile/settings/change-password",
  },
  {
    key: "delete_account",
    label: "Delete Account",
    icon: "trash-outline",
    route: "/profile/settings/delete-account",
    destructive: true,
  },
];

const AccountSettingsScreen = () => {
  const router = useRouter();

  return (
    <ScreenWrapper>
      <FlatList
        data={ACCOUNT_OPTIONS}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.container}
        renderItem={({ item }) => {
          const color = item.destructive ? theme.colors.error : theme.colors.text;
          return (
            <TouchableOpacity
              style={styles.optionRow}
              onPress={() => router.push(item.route)}
              accessibilityRole="button"
              accessibilityLabel={item.label}
            >
              <View style={styles.optionLeft}>
                <Ionicons name={item.icon} size={wp(5.2)} color={color} />
                <Text style={[styles.optionText, { color }]}>{item.label}</Text>
              </View>
              <Ionicons name="chevron-forward" size={wp(5)} color={theme.colors.textLight} />
            </TouchableOpacity>
          );
        }}
      />
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: wp(5),
    paddingBottom: wp(8),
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
});

export default AccountSettingsScreen;
