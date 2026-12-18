import React, { useEffect, useState, useMemo } from "react";
import { Alert, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { TAG_COLOR_OPTIONS } from "../../constants/tagColors";
import { spacing, useTheme } from "../../constants/theme";
import { useSubmitGuard } from "../../helpers/useSubmitGuard";
import { useCreateTag } from "../../helpers/useTags";
import TagFormFields from "./TagFormFields";

/**
 * Shared "Create Tag" dialog. Calls `onCreated(tag)` with the server's tag
 * ({ id, name, color }) after a successful save, then closes.
 */
const CreateTagModal = ({ visible, onClose, onCreated }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [name, setName] = useState("");
  const [color, setColor] = useState(TAG_COLOR_OPTIONS[0]);
  const createTag = useCreateTag();
  const { isSubmitting, run } = useSubmitGuard();

  useEffect(() => {
    if (visible) {
      setName("");
      setColor(TAG_COLOR_OPTIONS[0]);
    }
  }, [visible]);

  const trimmed = name.trim();
  const canSave = trimmed.length > 0 && !isSubmitting;

  const handleSave = () =>
    run(async () => {
      try {
        const tag = await createTag.mutateAsync({ name: trimmed, color });
        onCreated?.(tag);
        onClose?.();
      } catch (err) {
        const nameError = Array.isArray(err?.data?.name) ? err.data.name[0] : null;
        Alert.alert("Couldn't create tag", nameError || err?.message || "Please try again.");
      }
    });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/*
        Keep dismiss as a sibling under the card (not a parent Pressable).
        A labeled parent Pressable collapses children into a single "Close" node on iOS.
      */}
      <View style={styles.backdrop} accessibilityViewIsModal>
        <Pressable
          style={StyleSheet.absoluteFillObject}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        />
        <View style={styles.card} accessibilityRole="summary">
          <Text style={styles.title} accessibilityRole="header">
            Create Tag
          </Text>
          <TagFormFields name={name} color={color} onChangeName={setName} onSelectColor={setColor} />
          <View style={styles.actions} accessibilityRole="toolbar">
            <Pressable
              style={styles.actionButton}
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <Text style={styles.cancelText} accessible={false}>
                Cancel
              </Text>
            </Pressable>
            <Pressable
              style={styles.actionButton}
              onPress={handleSave}
              disabled={!canSave}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={isSubmitting ? "Saving" : "Save"}
              accessibilityState={{ disabled: !canSave, busy: isSubmitting }}
            >
              <Text
                style={[styles.saveText, !canSave && styles.disabledText]}
                accessible={false}
              >
                {isSubmitting ? "Saving…" : "Save"}
              </Text>
            </Pressable>
          </View>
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
    backgroundColor: theme.colors.elevated,
    borderRadius: theme.radius.lg,
    padding: spacing.xl,
  },
  title: {
    ...theme.typography.subheading,
    fontWeight: theme.fonts.bold,
    color: theme.colors.text,
    marginBottom: spacing.md,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  actionButton: {
    minHeight: theme.hitTarget,
    minWidth: 64,
    paddingHorizontal: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelText: {
    ...theme.typography.body,
    color: theme.colors.textLight,
  },
  saveText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.primaryDark,
  },
  disabledText: {
    opacity: 0.4,
  },
});

export default CreateTagModal;
