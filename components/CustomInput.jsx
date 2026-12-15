import React, { useState } from "react";
import { Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { spacing, theme } from "../constants/theme";
import IconButton from "./IconButton";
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
  const [visible, setVisible] = useState(false);
  const keyboardProps = textInputKeyboardProps({
    multiline,
    keyboardType,
    returnKeyType,
    onSubmitEditing,
  });
  const fieldName = label || "password";

  return (
    <View style={styles.inputContainer}>
      {label && <Text style={styles.label}>{label}</Text>}
      <View>
        <TextInput
          placeholder={placeholder}
          placeholderTextColor={theme.colors.placeholder}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secureTextEntry && !visible}
          autoCapitalize={autoCapitalize}
          accessibilityLabel={label || placeholder}
          multiline={multiline}
          {...keyboardProps}
          {...props}
          style={[
            styles.input,
            // Without an explicit family, iOS sizes each secure field on its own.
            secureTextEntry && styles.secureInput,
            secureTextEntry && styles.inputWithToggle,
            error && styles.inputError,
            style,
          ]}
        />
        {secureTextEntry ? (
          <IconButton
            name={visible ? "eye-off-outline" : "eye-outline"}
            size={22}
            color={theme.colors.textLight}
            onPress={() => setVisible((shown) => !shown)}
            accessibilityLabel={visible ? `Hide ${fieldName}` : `Show ${fieldName}`}
            style={styles.toggle}
          />
        ) : null}
      </View>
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
  secureInput: {
    fontFamily: Platform.select({
      ios: "System",
      android: "sans-serif",
      default: "system-ui",
    }),
    fontWeight: "400",
    fontSize: theme.fontSize.md,
  },
  inputWithToggle: {
    paddingRight: theme.hitTarget,
  },
  toggle: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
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
