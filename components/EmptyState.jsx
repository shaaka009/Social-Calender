import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { spacing, theme } from "../constants/theme";
import CustomButton from "./CustomButton";

/**
 * Inline empty / no-results / error block for lists (use as ListEmptyComponent).
 *
 *   <EmptyState icon="people-outline" title="No contacts yet"
 *     message="Add people you want to keep in touch with."
 *     actionLabel="Add your first contact" onAction={...} />
 */
const EmptyState = ({ icon = "file-tray-outline", title, message, actionLabel, onAction, actionVariant = "primary" }) => (
  <View style={styles.container}>
    <Ionicons name={icon} size={40} color={theme.colors.textLight} />
    {title ? (
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
    ) : null}
    {message ? <Text style={styles.message}>{message}</Text> : null}
    {actionLabel && onAction ? (
      <CustomButton title={actionLabel} onPress={onAction} variant={actionVariant} style={styles.action} />
    ) : null}
  </View>
);

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    paddingVertical: spacing.huge,
    paddingHorizontal: spacing.xxl,
    gap: spacing.sm,
  },
  title: {
    ...theme.typography.subheading,
    color: theme.colors.text,
    textAlign: "center",
  },
  message: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
    textAlign: "center",
  },
  action: {
    marginTop: spacing.md,
    alignSelf: "stretch",
  },
});

export default EmptyState;
