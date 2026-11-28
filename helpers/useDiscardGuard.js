import { useNavigation, usePreventRemove } from "@react-navigation/native";
import { useCallback, useRef } from "react";
import { Alert } from "react-native";

/**
 * Asks before leaving a screen with unsaved changes (back button, swipe,
 * router.back). Call `allowLeave()` right before navigating away after a
 * successful save so the prompt doesn't appear:
 *
 *   const { allowLeave } = useDiscardGuard(isDirty && !saving);
 *   ...
 *   await save(); allowLeave(); router.back();
 */
export default function useDiscardGuard(
  isDirty,
  {
    title = "Discard changes?",
    message = "You have unsaved changes. If you leave now, they'll be lost.",
  } = {}
) {
  const navigation = useNavigation();
  const bypass = useRef(false);

  usePreventRemove(isDirty, ({ data }) => {
    if (bypass.current) {
      navigation.dispatch(data.action);
      return;
    }
    Alert.alert(title, message, [
      { text: "Keep Editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  const allowLeave = useCallback(() => {
    bypass.current = true;
  }, []);

  return { allowLeave };
}
