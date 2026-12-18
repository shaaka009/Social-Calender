import React, { useMemo } from "react";
import {
  InputAccessoryView,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { spacing, useTheme } from "../constants/theme";

/** Native ID — attach via `inputAccessoryViewID` on TextInputs (iOS only). */
export const KEYBOARD_DONE_ACCESSORY_ID = "social-calendar-keyboard-done";

/** iOS pads that omit the return/Done key on the keyboard itself. */
const NO_RETURN_KEYBOARD_TYPES = new Set([
  "number-pad",
  "phone-pad",
  "decimal-pad",
]);

/** Props to spread onto TextInput so it gets the Done bar on iOS. */
export const keyboardDoneProps =
  Platform.OS === "ios"
    ? { inputAccessoryViewID: KEYBOARD_DONE_ACCESSORY_ID }
    : {};

/**
 * Shared TextInput keyboard props: Done accessory (iOS), a return key on the
 * keyboard itself, and dismiss-on-submit for single-line fields.
 *
 * Number/phone/decimal pads are remapped to `numbers-and-punctuation` so iOS
 * still shows a return key (those pad types never include one).
 */
export function textInputKeyboardProps({
  multiline = false,
  keyboardType = "default",
  returnKeyType,
  onSubmitEditing,
} = {}) {
  const resolvedType = NO_RETURN_KEYBOARD_TYPES.has(keyboardType)
    ? "numbers-and-punctuation"
    : keyboardType;

  const resolvedReturnKey = multiline
    ? returnKeyType ?? "default"
    : returnKeyType ?? "done";

  return {
    ...keyboardDoneProps,
    keyboardType: resolvedType,
    returnKeyType: resolvedReturnKey,
    // Keep return enabled even when the field is empty (iOS otherwise grays it out).
    enablesReturnKeyAutomatically: false,
    blurOnSubmit: !multiline,
    onSubmitEditing: (event) => {
      onSubmitEditing?.(event);
      if (!multiline) Keyboard.dismiss();
    },
  };
}

/**
 * Renders once near the app root. iOS shows a toolbar above the keyboard
 * with a Done control that dismisses it. No-op on Android/web.
 */
export default function KeyboardDoneAccessory() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  if (Platform.OS !== "ios") return null;

  return (
    <InputAccessoryView nativeID={KEYBOARD_DONE_ACCESSORY_ID}>
      <View style={styles.bar} accessibilityRole="toolbar">
        <View style={styles.spacer} />
        <Pressable
          onPress={Keyboard.dismiss}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Dismiss keyboard"
          style={({ pressed }) => [styles.doneButton, pressed && styles.donePressed]}
        >
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>
    </InputAccessoryView>
  );
}

const createStyles = (theme) => StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: theme.hitTarget,
    paddingHorizontal: spacing.md,
    backgroundColor: theme.colors.backgroundSecondary,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border,
  },
  spacer: {
    flex: 1,
  },
  doneButton: {
    minHeight: theme.hitTarget,
    minWidth: theme.hitTarget,
    paddingHorizontal: spacing.md,
    justifyContent: "center",
    alignItems: "flex-end",
  },
  donePressed: {
    opacity: 0.6,
  },
  doneText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.primaryDark,
  },
});
