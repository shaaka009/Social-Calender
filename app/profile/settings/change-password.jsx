import { useRouter } from "expo-router";
import React, { useState, useMemo } from "react";
import { Alert, ScrollView, StyleSheet, Text } from "react-native";
import CustomButton from "../../../components/CustomButton";
import CustomInput from "../../../components/CustomInput";
import LoadingState from "../../../components/LoadingState";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../../constants/theme";
import { storeTokens } from "../../../helpers/auth";
import { registerForPush } from "../../../helpers/push";
import useDiscardGuard from "../../../helpers/useDiscardGuard";
import { useOneShot, useSubmitGuard } from "../../../helpers/useSubmitGuard";
import { useChangePasswordMutation } from "../../../helpers/useProfile";

const ChangePasswordScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();
  const mutation = useChangePasswordMutation();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const isDirty = Boolean(currentPassword || newPassword || confirmPassword);
  const { allowLeave } = useDiscardGuard(isDirty && !isSubmitting);

  const handleSubmit = () => run(async () => {
    setError("");
    if (!currentPassword || !newPassword || !confirmPassword) {
      setError("Please fill in all fields.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }
    try {
      const result = await mutation.mutateAsync({
        current_password: currentPassword,
        new_password: newPassword,
      });
      // The server revoked every existing session; keep this device signed in.
      if (result?.tokens?.access && result?.tokens?.refresh) {
        await storeTokens(result.tokens);
        registerForPush();
      }
      Alert.alert("Success", result?.message || "Your password has been updated.", [
        {
          text: "OK",
          onPress: () => {
            allowLeave();
            goOnce(() => router.back());
          },
        },
      ]);
    } catch (err) {
      setError(err.message || "Could not update password.");
    }
  });

  return (
    <LoadingState isLoading={mutation.isPending} subtle={true}>
      <ScreenWrapper keyboardAvoiding={false}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
        >
          <Text style={styles.description}>
            Enter your current password, then choose a new one. Use a strong password you do not use elsewhere.
          </Text>

          <CustomInput
            label="Current Password"
            placeholder="Current Password"
            value={currentPassword}
            onChangeText={setCurrentPassword}
            secureTextEntry
            textContentType="password"
            autoComplete="current-password"
          />
          <CustomInput
            label="New Password"
            placeholder="New Password"
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry
            textContentType="newPassword"
            autoComplete="new-password"
          />
          <CustomInput
            label="Confirm New Password"
            placeholder="Confirm New Password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
            textContentType="newPassword"
            autoComplete="new-password"
          />

          {error ? <Text style={styles.errorText} accessibilityLiveRegion="polite">{error}</Text> : null}

          <CustomButton title="Update Password" onPress={handleSubmit} disabled={isSubmitting} />
          <CustomButton
            title="Cancel"
            variant="text"
            onPress={() => {
              if (isDirty) router.back();
              else goOnce(() => router.back());
            }}
            disabled={isSubmitting}
          />
        </ScrollView>
      </ScreenWrapper>
    </LoadingState>
  );
};

const createStyles = (theme) => StyleSheet.create({
  scroll: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    padding: screenPadding,
    gap: spacing.lg,
  },
  description: {
    ...theme.typography.callout,
    color: theme.colors.textLight,
    marginBottom: spacing.xs,
  },
  errorText: {
    ...theme.typography.bodySmall,
    color: theme.colors.dangerText,
  },
});

export default ChangePasswordScreen;
