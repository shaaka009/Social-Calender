import { Alert } from "react-native";

/**
 * Native destructive confirmation. Resolves true if the user confirmed.
 *
 *   if (await confirmDestructive({ title: "Delete event?", message: "...", confirmLabel: "Delete" })) { ... }
 */
export function confirmDestructive({ title, message, confirmLabel = "Delete", cancelLabel = "Cancel" }) {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: cancelLabel, style: "cancel", onPress: () => resolve(false) },
        { text: confirmLabel, style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });
}
