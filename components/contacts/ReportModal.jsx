import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { spacing, useTheme } from "../../constants/theme";
import { ENDPOINTS, apiFetch } from "../../helpers/api";
import { useSubmitGuard } from "../../helpers/useSubmitGuard";
import CustomButton from "../CustomButton";

// Values match Report.REASON_CHOICES on the server.
const REASONS = [
  { value: "harassment", label: "Harassment or bullying" },
  { value: "inappropriate", label: "Inappropriate content" },
  { value: "impersonation", label: "Impersonation" },
  { value: "spam", label: "Spam or scam" },
  { value: "other", label: "Something else" },
];

/** Report an app user, a shared interaction with them, their event, or their photo. Mount to open. */
const ReportModal = ({ person, interactionId, eventId, photoId, onClose, onReported }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [reason, setReason] = useState(null);
  const { isSubmitting, run } = useSubmitGuard();
  const name = person.first_name || "this person";
  const subject = interactionId ? "interaction" : eventId ? "event" : photoId ? "photo" : null;

  const handleSubmit = () => run(async () => {
    try {
      await apiFetch(ENDPOINTS.REPORTS, {
        method: "POST",
        body: JSON.stringify({
          person_id: person.id,
          reason,
          ...(interactionId ? { interaction_id: interactionId } : {}),
          ...(eventId ? { event_id: eventId } : {}),
          ...(photoId ? { photo_id: photoId } : {}),
        }),
      });
      onClose();
      onReported?.();
      Alert.alert("Report sent", `${photoId ? "The photo was removed. " : ""}Thanks for letting us know. We'll review it.`);
    } catch (err) {
      Alert.alert("Couldn't send report", err.message || "Please try again.");
    }
  });

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop} accessibilityViewIsModal>
        <Pressable
          style={StyleSheet.absoluteFillObject}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        />
        <View style={styles.card}>
          <ScrollView bounces={false}>
            <Text style={styles.title} accessibilityRole="header">
              {subject ? `Report ${subject}` : `Report ${name}`}
            </Text>
            <Text style={styles.message}>
              {`Our team will see a copy of ${subject ? `this ${subject} and ` : ""}their profile.${photoId ? " The photo will be removed from this gallery." : ""} They won't be told who reported them.`}
            </Text>
            <View accessibilityRole="radiogroup">
              {REASONS.map((option) => {
                const checked = reason === option.value;
                return (
                  <Pressable
                    key={option.value}
                    style={styles.option}
                    onPress={() => setReason(option.value)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked }}
                    accessibilityLabel={option.label}
                  >
                    <Ionicons
                      name={checked ? "radio-button-on" : "radio-button-off"}
                      size={22}
                      color={checked ? theme.colors.primaryDark : theme.colors.textLight}
                    />
                    <Text style={styles.optionText}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.actions}>
              <CustomButton
                title="Send report"
                onPress={handleSubmit}
                disabled={!reason}
                loading={isSubmitting}
              />
              <CustomButton title="Cancel" variant="text" onPress={onClose} />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const createStyles = (theme) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: theme.colors.overlay,
    justifyContent: "center",
    padding: spacing.xxl,
  },
  card: {
    maxHeight: "90%",
    backgroundColor: theme.colors.elevated,
    borderRadius: theme.radius.lg,
    padding: spacing.xl,
  },
  title: {
    ...theme.typography.subheading,
    fontWeight: theme.fonts.bold,
    color: theme.colors.text,
    marginBottom: spacing.sm,
  },
  message: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
    marginBottom: spacing.md,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: theme.hitTarget,
  },
  optionText: {
    flex: 1,
    ...theme.typography.body,
    color: theme.colors.text,
  },
  actions: {
    gap: spacing.xs,
    marginTop: spacing.lg,
  },
});

export default ReportModal;
