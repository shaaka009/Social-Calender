import { useNavigation, usePreventRemove } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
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
  const pendingAction = useRef(null);
  const [leaving, setLeaving] = useState(false);

  // The blocked action must be re-dispatched only after prevention is off,
  // otherwise the router blocks it again and loops.
  const leaveWith = useCallback((action) => {
    pendingAction.current = action;
    setLeaving(true);
  }, []);

  useEffect(() => {
    if (!leaving || !pendingAction.current) return;
    const action = pendingAction.current;
    pendingAction.current = null;
    navigation.dispatch(action);
  }, [leaving, navigation]);

  usePreventRemove(isDirty && !leaving, ({ data }) => {
    if (bypass.current) {
      leaveWith(data.action);
      return;
    }
    Alert.alert(title, message, [
      { text: "Keep Editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => leaveWith(data.action) },
    ]);
  });

  const allowLeave = useCallback(() => {
    bypass.current = true;
  }, []);

  return { allowLeave };
}
