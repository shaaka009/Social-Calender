import { Ionicons } from "@expo/vector-icons";
import React, { useMemo } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { spacing, useTheme } from "../constants/theme";

const CustomButton = ({
  title,
  onPress,
  variant = "primary", // primary, secondary, outline, danger, text
  size = "md", // md, sm
  disabled = false,
  loading = false,
  icon, // Ionicons name, rendered before the title
  style,
  textStyle,
  ...props
}) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const isDisabled = disabled || loading;
  const getButtonStyle = () => {
    switch (variant) {
      case "secondary":
        return styles.buttonSecondary;
      case "outline":
        return styles.buttonOutline;
      case "danger":
        return styles.buttonDanger;
      case "text":
        return styles.buttonTextVariant;
      default:
        return styles.buttonPrimary;
    }
  };

  const getTextStyle = () => {
    switch (variant) {
      case "secondary":
        return styles.buttonTextSecondary;
      case "outline":
      case "text":
        return styles.buttonTextOutline;
      default:
        return styles.buttonText;
    }
  };

  const resolvedTextStyle = [getTextStyle(), size === "sm" && styles.textSm, textStyle];
  const contentColor = StyleSheet.flatten(resolvedTextStyle)?.color;

  return (
    <TouchableOpacity
      style={[
        styles.button,
        size === "sm" && styles.buttonSm,
        getButtonStyle(),
        disabled && styles.buttonDisabled,
        style,
      ]}
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      {...props}
    >
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator size="small" color={contentColor} />
        ) : icon ? (
          <Ionicons name={icon} size={size === "sm" ? 16 : 18} color={contentColor} />
        ) : null}
        <Text style={resolvedTextStyle}>{title}</Text>
      </View>
    </TouchableOpacity>
  );
};

const createStyles = (theme) => StyleSheet.create({
  button: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    minHeight: theme.hitTarget,
    borderRadius: theme.radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonSm: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: theme.radius.xs,
  },
  content: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  buttonPrimary: {
    backgroundColor: theme.colors.primary,
  },
  buttonSecondary: {
    backgroundColor: theme.colors.backgroundSecondary,
  },
  buttonOutline: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: theme.colors.primaryDark,
  },
  buttonDanger: {
    backgroundColor: theme.colors.danger,
  },
  buttonTextVariant: {
    backgroundColor: "transparent",
  },
  // Keeps the variant's colors so disabled text stays legible.
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.onPrimary,
  },
  buttonTextSecondary: {
    ...theme.typography.bodyStrong,
    color: theme.colors.text,
  },
  buttonTextOutline: {
    ...theme.typography.bodyStrong,
    color: theme.colors.primaryDark,
  },
  textSm: {
    ...theme.typography.label,
  },
});

export default CustomButton;
