import React, { useEffect, useState, useMemo } from "react";
import { Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { spacing, useTheme } from "../constants/theme";
import IconButton from "./IconButton";
import { textInputKeyboardProps } from "./KeyboardDoneAccessory";

// iOS strong-password fill stamps its own font on the text. A rewrite drops it.
const IOS_FONT_RESET = "\u200b";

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
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [visible, setVisible] = useState(false);
  const [fontReset, setFontReset] = useState(
    () => Platform.OS === "ios" && secureTextEntry && Boolean(value)
  );
  const keyboardProps = textInputKeyboardProps({
    multiline,
    keyboardType,
    returnKeyType,
    onSubmitEditing,
  });
  const fieldName = label || "password";
  const displayValue = fontReset && value ? `${value}${IOS_FONT_RESET}` : value;

  useEffect(() => {
    if (!fontReset) return;
    setFontReset(false);
  }, [fontReset]);

  return (
    <View style={styles.inputContainer}>
      {label && <Text style={styles.label}>{label}</Text>}
      <View>
        <TextInput
          placeholder={placeholder}
          placeholderTextColor={theme.colors.placeholder}
          value={displayValue}
          onChangeText={
            onChangeText
              ? (text) => onChangeText(text.replaceAll(IOS_FONT_RESET, ""))
              : undefined
          }
          secureTextEntry={secureTextEntry && !visible}
          autoCapitalize={autoCapitalize}
          accessibilityLabel={label || placeholder}
          multiline={multiline}
          {...keyboardProps}
          {...props}
          style={[
            styles.input,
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
            onPress={() => {
              if (Platform.OS === "ios" && value) setFontReset(true);
              setVisible((shown) => !shown);
            }}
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

const createStyles = (theme) => StyleSheet.create({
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
    // Without a named family, iOS picks a different size for each secure field.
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
    color: theme.colors.dangerText,
  },
  helperText: {
    ...theme.typography.footnote,
    color: theme.colors.textLight,
  },
});

export default CustomInput;
