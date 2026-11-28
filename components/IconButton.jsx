import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet } from "react-native";
import { theme } from "../constants/theme";

/**
 * Icon-only button with a 44pt touch target. `accessibilityLabel` is required
 * because there's no visible text.
 */
const IconButton = ({
  name,
  onPress,
  accessibilityLabel,
  size = 24,
  color = theme.colors.text,
  disabled = false,
  style,
  ...props
}) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    hitSlop={4}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    accessibilityState={{ disabled }}
    style={({ pressed }) => [styles.button, pressed && styles.pressed, disabled && styles.disabled, style]}
    {...props}
  >
    <Ionicons name={name} size={size} color={color} />
  </Pressable>
);

const styles = StyleSheet.create({
  button: {
    minWidth: theme.hitTarget,
    minHeight: theme.hitTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.hitTarget / 2,
  },
  pressed: {
    opacity: 0.6,
  },
  disabled: {
    opacity: 0.4,
  },
});

export default IconButton;
