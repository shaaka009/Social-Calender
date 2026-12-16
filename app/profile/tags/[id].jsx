import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text } from "react-native";
import CustomButton from "../../../components/CustomButton";
import ScreenHeader from "../../../components/ScreenHeader";
import TagFormFields from "../../../components/tags/TagFormFields";
import ScreenState from "../../../components/ScreenState";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { TAG_COLOR_OPTIONS } from "../../../constants/tagColors";
import { screenPadding, spacing, theme } from "../../../constants/theme";
import { confirmDestructive } from "../../../helpers/confirm";
import useDiscardGuard from "../../../helpers/useDiscardGuard";
import { useOneShot, useSubmitGuard } from "../../../helpers/useSubmitGuard";
import { useDeleteTag, useTags, useUpdateTag } from "../../../helpers/useTags";

const EditTagScreen = () => {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const tagId = useMemo(() => {
    const raw = Array.isArray(id) ? id[0] : id;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }, [id]);

  const { data: tags = [], isLoading, isError, error, refetch } = useTags();
  const tag = useMemo(
    () => tags.find((t) => Number(t.id) === tagId),
    [tags, tagId]
  );

  const [name, setName] = useState("");
  const [color, setColor] = useState(TAG_COLOR_OPTIONS[0]);
  const updateMutation = useUpdateTag();
  const deleteMutation = useDeleteTag();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();

  useEffect(() => {
    if (tag) {
      setName(tag.name || "");
      setColor(tag.color || TAG_COLOR_OPTIONS[0]);
    }
  }, [tag]);

  const busy = updateMutation.isPending || deleteMutation.isPending || isSubmitting;
  const isDirty = Boolean(tag) && (
    name.trim() !== (tag.name || "").trim() || color !== (tag.color || TAG_COLOR_OPTIONS[0])
  );
  const { allowLeave } = useDiscardGuard(isDirty && !busy);

  const handleSave = () => run(async () => {
    if (!tagId || !name.trim()) return;
    try {
      await updateMutation.mutateAsync({
        id: tagId,
        name: name.trim(),
        color,
      });
      allowLeave();
      goOnce(() => router.back());
    } catch (e) {
      const detail = e?.data?.name?.[0] || e?.data?.detail || e?.message || "Could not save tag.";
      Alert.alert("Could not save", typeof detail === "string" ? detail : "Invalid request.");
    }
  });

  const handleDelete = async () => {
    if (!tagId) return;
    const confirmed = await confirmDestructive({
      title: `Delete ${tag?.name || name || "this tag"}?`,
      message: "This can't be undone. The tag will be removed from all contacts and events.",
      confirmLabel: "Delete",
    });
    if (!confirmed) return;
    run(async () => {
      try {
        await deleteMutation.mutateAsync(tagId);
        allowLeave();
        goOnce(() => router.back());
      } catch (err) {
        Alert.alert("Could not delete", err?.message || "Something went wrong.");
      }
    });
  };

  if (!tagId) return <ScreenState message="Invalid tag." />;
  if (isLoading) return <ScreenState loading />;
  if (isError && tags.length === 0) return <ScreenState error={error} onRetry={refetch} />;
  if (!tag) return <ScreenState message="This tag no longer exists." />;

  return (
    <ScreenWrapper keyboardAvoiding={false}>
      <ScreenHeader title="Edit tag" onBack={() => {
          if (busy) return;
          if (isDirty) router.back();
          else goOnce(() => router.back());
        }} />

      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        <Text style={styles.subtitle}>
          Changes apply everywhere this tag is used—for contacts and events.
        </Text>
        <TagFormFields
          name={name}
          color={color}
          onChangeName={setName}
          onSelectColor={setColor}
          colorOptions={TAG_COLOR_OPTIONS}
        />
        <CustomButton
          title="Save changes"
          style={styles.primaryBtn}
          onPress={handleSave}
          disabled={busy || !name.trim()}
          loading={updateMutation.isPending}
        />

        <CustomButton
          title="Delete tag"
          variant="text"
          style={styles.deleteBtn}
          textStyle={styles.deleteText}
          onPress={handleDelete}
          disabled={busy}
          loading={deleteMutation.isPending}
        />
      </ScrollView>
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  scroll: {
    paddingHorizontal: screenPadding,
    paddingTop: spacing.sm,
    paddingBottom: spacing.huge,
  },
  subtitle: {
    ...theme.typography.callout,
    color: theme.colors.textLight,
    marginBottom: spacing.lg,
  },
  primaryBtn: {
    marginTop: spacing.xxl,
  },
  deleteBtn: {
    marginTop: spacing.lg,
  },
  deleteText: {
    color: theme.colors.danger,
  },
});

export default EditTagScreen;
