import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { theme } from "../constants/theme";
import { wp } from "../helpers/common";

const CustomButton = ({
  title,
  onPress,
  variant = "primary", // primary, secondary, outline, danger, text
  disabled = false,
  loading = false,
  icon, // Ionicons name, rendered before the title
  style,
  textStyle,
  ...props
}) => {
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
      case "outline":
        return styles.buttonTextOutline;
      case "danger":
        return styles.buttonTextDanger;
      case "text":
        return styles.buttonTextOnly;
      default:
        return styles.buttonText;
    }
  };

  const resolvedTextStyle = [getTextStyle(), disabled && styles.buttonTextDisabled, textStyle];
  const contentColor = StyleSheet.flatten(resolvedTextStyle)?.color;

  return (
    <TouchableOpacity
      style={[
        styles.button,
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
          <Ionicons name={icon} size={wp(4.5)} color={contentColor} />
        ) : null}
        <Text style={resolvedTextStyle}>{title}</Text>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    padding: wp(4),
    minHeight: 44,
    borderRadius: wp(3),
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: wp(2),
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
    borderColor: theme.colors.primary,
  },
  buttonDanger: {
    backgroundColor: theme.colors.danger,
  },
  buttonTextVariant: {
    backgroundColor: "transparent",
  },
  buttonDisabled: {
    backgroundColor: theme.colors.gray,
    opacity: 0.6,
  },
  buttonText: {
    color: "white",
    fontSize: wp(4),
    fontWeight: "600",
  },
  buttonTextOutline: {
    color: theme.colors.primary,
    fontSize: wp(4),
    fontWeight: "600",
  },
  buttonTextDanger: {
    color: "white",
    fontSize: wp(4),
    fontWeight: "600",
  },
  buttonTextOnly: {
    color: theme.colors.primary,
    fontSize: wp(4),
    fontWeight: "600",
  },
  buttonTextDisabled: {
    color: theme.colors.textLight,
  },
});

export default CustomButton; 