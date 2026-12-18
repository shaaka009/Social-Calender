import React, { useMemo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
import { spacing, useTheme } from "../constants/theme";

/** Text action for ScreenHeader's `right` slot, e.g. "Save" / "Done". */
const HeaderTextButton = ({ title, onPress, disabled = false, loading = false, destructive = false }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const isDisabled = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={theme.colors.primaryDark} />
      ) : (
        <Text style={[styles.text, destructive && styles.destructive, isDisabled && styles.disabled]}>{title}</Text>
      )}
    </Pressable>
  );
};

const createStyles = (theme) => StyleSheet.create({
  button: {
    minHeight: theme.hitTarget,
    minWidth: theme.hitTarget,
    paddingHorizontal: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.6,
  },
  text: {
    fontSize: theme.fontSize.md,
    fontWeight: "600",
    color: theme.colors.primaryDark,
  },
  destructive: {
    color: theme.colors.dangerText,
  },
  disabled: {
    opacity: 0.4,
  },
});

export default HeaderTextButton;
