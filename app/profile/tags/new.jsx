import { useRouter } from "expo-router";
import React, { useState, useMemo } from "react";
import { Alert, ScrollView, StyleSheet, Text } from "react-native";
import CustomButton from "../../../components/CustomButton";
import ScreenHeader from "../../../components/ScreenHeader";
import TagFormFields from "../../../components/tags/TagFormFields";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { TAG_COLOR_OPTIONS } from "../../../constants/tagColors";
import { screenPadding, spacing, useTheme } from "../../../constants/theme";
import useDiscardGuard from "../../../helpers/useDiscardGuard";
import { useOneShot, useSubmitGuard } from "../../../helpers/useSubmitGuard";
import { useCreateTag } from "../../../helpers/useTags";

const NewTagScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();
  const createMutation = useCreateTag();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();
  const [name, setName] = useState("");
  const [color, setColor] = useState(TAG_COLOR_OPTIONS[0]);
  const busy = createMutation.isPending || isSubmitting;
  const isDirty = name.trim() !== "" || color !== TAG_COLOR_OPTIONS[0];
  const { allowLeave } = useDiscardGuard(isDirty && !busy);

  const handleSave = () => run(async () => {
    if (!name.trim()) return;
    try {
      await createMutation.mutateAsync({ name: name.trim(), color });
      allowLeave();
      goOnce(() => router.back());
    } catch (e) {
      const detail = e?.data?.name?.[0] || e?.data?.detail || e?.message || "Could not create tag.";
      Alert.alert("Could not create tag", typeof detail === "string" ? detail : "Invalid request.");
    }
  });

  return (
    <ScreenWrapper keyboardAvoiding={false}>
      <ScreenHeader title="New tag" onBack={() => {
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
          Tags help you organize contacts and events. You can reuse the same tags in both places.
        </Text>
        <TagFormFields
          name={name}
          color={color}
          onChangeName={setName}
          onSelectColor={setColor}
          colorOptions={TAG_COLOR_OPTIONS}
        />
        <CustomButton
          title="Create tag"
          style={styles.primaryBtn}
          onPress={handleSave}
          disabled={!name.trim()}
          loading={busy}
        />
      </ScrollView>
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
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
});

export default NewTagScreen;
