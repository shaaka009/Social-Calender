import React, { useEffect, useState } from "react";
import { Alert, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { TAG_COLOR_OPTIONS } from "../../constants/tagColors";
import { theme } from "../../constants/theme";
import { useSubmitGuard } from "../../helpers/useSubmitGuard";
import { useCreateTag } from "../../helpers/useTags";
import TagFormFields from "./TagFormFields";

/**
 * Shared "Create Tag" dialog. Calls `onCreated(tag)` with the server's tag
 * ({ id, name, color }) after a successful save, then closes.
 */
const CreateTagModal = ({ visible, onClose, onCreated }) => {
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
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={styles.card} onPress={() => {}} accessible={false}>
          <Text style={styles.title} accessibilityRole="header">
            Create Tag
          </Text>
          <TagFormFields name={name} color={color} onChangeName={setName} onSelectColor={setColor} />
          <View style={styles.actions}>
            <Pressable
              style={styles.actionButton}
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={styles.actionButton}
              onPress={handleSave}
              disabled={!canSave}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSave }}
            >
              <Text style={[styles.saveText, !canSave && styles.disabledText]}>
                {isSubmitting ? "Saving…" : "Save"}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    backgroundColor: theme.colors.background,
    borderRadius: 16,
    padding: 20,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: theme.colors.text,
    marginBottom: 12,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 16,
  },
  actionButton: {
    minHeight: 44,
    minWidth: 64,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelText: {
    fontSize: 16,
    color: theme.colors.textLight,
  },
  saveText: {
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.primary,
  },
  disabledText: {
    opacity: 0.4,
  },
});

export default CreateTagModal;
