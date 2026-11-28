import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { spacing, theme } from "../../constants/theme";
import { TAG_COLOR_OPTIONS } from "../../constants/tagColors";
import { useSubmitGuard } from "../../helpers/useSubmitGuard";
import { useDeleteTag, useUpdateTag } from "../../helpers/useTags";
import TagFormFields from "./TagFormFields";

/**
 * Compact modal for editing/deleting a tag from tab filter chips (long-press).
 */
const TagEditModal = ({ visible, tag, onClose, onAfterChange }) => {
  const [name, setName] = useState("");
  const [color, setColor] = useState(TAG_COLOR_OPTIONS[0]);
  const updateMutation = useUpdateTag();
  const deleteMutation = useDeleteTag();
  const { isSubmitting, run } = useSubmitGuard();

  const cardScale = useRef(new Animated.Value(1)).current;
  const cardOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (visible && tag) {
      setName(tag.name || "");
      setColor(tag.color || TAG_COLOR_OPTIONS[0]);
      cardScale.setValue(0.88);
      cardOpacity.setValue(0);
      Animated.parallel([
        Animated.spring(cardScale, {
          toValue: 1,
          friction: 8,
          tension: 280,
          useNativeDriver: true,
        }),
        Animated.timing(cardOpacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, tag, cardScale, cardOpacity]);

  const handleSave = () => run(async () => {
    if (!tag?.id || !name.trim()) return;
    try {
      const data = await updateMutation.mutateAsync({
        id: tag.id,
        name: name.trim(),
        color,
      });
      onAfterChange?.(data);
      onClose();
    } catch (e) {
      const detail = e?.data?.name?.[0] || e?.data?.detail || e?.message || "Could not save tag.";
      Alert.alert("Could not save", typeof detail === "string" ? detail : "Invalid request.");
    }
  });

  const handleDelete = () => {
    if (!tag?.id) return;
    Alert.alert(
      "Delete tag",
      `"${tag.name}" will be removed from all contacts and events. This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => run(async () => {
            try {
              await deleteMutation.mutateAsync(tag.id);
              onAfterChange?.(null);
              onClose();
            } catch (err) {
              Alert.alert("Could not delete", err?.message || "Something went wrong.");
            }
          }),
        },
      ]
    );
  };

  const busy = updateMutation.isPending || deleteMutation.isPending || isSubmitting;
  const canSave = name.trim().length > 0;

  const cardAnimatedStyle = {
    opacity: cardOpacity,
    transform: [{ scale: cardScale }],
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Animated.View style={[styles.card, cardAnimatedStyle]}>
          <Text style={styles.title} accessibilityRole="header">
            Edit tag
          </Text>
          <TagFormFields
            name={name}
            color={color}
            onChangeName={setName}
            onSelectColor={setColor}
            colorOptions={TAG_COLOR_OPTIONS}
          />
          <Pressable
            style={[styles.deleteBtn, busy && styles.btnDisabled]}
            onPress={handleDelete}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Delete tag"
            accessibilityState={{ disabled: busy }}
          >
            <Text style={styles.deleteText}>Delete tag</Text>
          </Pressable>
          <View style={styles.actions}>
            <Pressable
              style={[styles.actionBtn, busy && styles.btnDisabled]}
              onPress={onClose}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[styles.actionBtn, !busy && !canSave && styles.btnDisabled]}
              onPress={handleSave}
              disabled={busy || !canSave}
              accessibilityRole="button"
              accessibilityLabel="Save"
              accessibilityState={{ disabled: busy || !canSave, busy }}
            >
              {busy ? (
                <ActivityIndicator size="small" color={theme.colors.primaryDark} />
              ) : (
                <Text style={styles.saveText}>Save</Text>
              )}
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: theme.colors.overlay,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.xl,
  },
  card: {
    backgroundColor: theme.colors.background,
    borderRadius: theme.radius.sm,
    padding: spacing.xl,
    width: "100%",
    maxWidth: 400,
  },
  title: {
    ...theme.typography.heading,
    marginBottom: spacing.md,
    color: theme.colors.text,
  },
  deleteBtn: {
    marginTop: spacing.lg,
    minHeight: theme.hitTarget,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  btnDisabled: {
    opacity: 0.4,
  },
  deleteText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.danger,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  actionBtn: {
    paddingHorizontal: spacing.md,
    minHeight: theme.hitTarget,
    minWidth: 64,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelText: {
    ...theme.typography.body,
    color: theme.colors.text,
  },
  saveText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.primaryDark,
  },
});

export default TagEditModal;
