import React from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { spacing, theme } from "../constants/theme";
import { textInputKeyboardProps } from "./KeyboardDoneAccessory";

const CustomInput = ({
  label,
  placeholder,
  value,
  onChangeText,
  secureTextEntry = false,
  autoCapitalize = "none",
  keyboardType = "default",
  error,
  helper,
  style,
  multiline,
  returnKeyType,
  onSubmitEditing,
  ...props
}) => {
  const keyboardProps = textInputKeyboardProps({
    multiline,
    keyboardType,
    returnKeyType,
    onSubmitEditing,
  });

  return (
    <View style={styles.inputContainer}>
      {label && <Text style={styles.label}>{label}</Text>}
      <TextInput
        placeholder={placeholder}
        placeholderTextColor={theme.colors.placeholder}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize}
        accessibilityLabel={label || placeholder}
        multiline={multiline}
        {...keyboardProps}
        {...props}
        style={[styles.input, error && styles.inputError, style]}
      />
      {error && <Text style={styles.errorText}>{error}</Text>}
      {helper && !error && <Text style={styles.helperText}>{helper}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  inputContainer: {
    gap: spacing.sm,
  },
  label: {
    ...theme.typography.body,
    fontWeight: theme.fonts.medium,
    color: theme.colors.text,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    padding: spacing.lg,
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
  },
  inputError: {
    borderColor: theme.colors.danger,
  },
  errorText: {
    ...theme.typography.footnote,
    color: theme.colors.danger,
  },
  helperText: {
    ...theme.typography.footnote,
    color: theme.colors.textLight,
  },
});

export default CustomInput;
