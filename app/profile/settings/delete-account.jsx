import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useState, useMemo } from "react";
import { Alert, ScrollView, StyleSheet, Text } from "react-native";
import CustomButton from "../../../components/CustomButton";
import CustomInput from "../../../components/CustomInput";
import LoadingState from "../../../components/LoadingState";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../../constants/theme";
import { ENDPOINTS, apiFetch } from "../../../helpers/api";
import { clearTokens } from "../../../helpers/auth";
import { useOneShot, useSubmitGuard } from "../../../helpers/useSubmitGuard";

const DeleteAccountScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleDelete = () => run(async () => {
    setError("");
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    try {
      await apiFetch(ENDPOINTS.DELETE_ACCOUNT, {
        method: "DELETE",
        body: JSON.stringify({ password }),
      });
      await clearTokens();
      queryClient.clear();
      goOnce(() => {
        router.replace("/welcome");
        Alert.alert("Account deleted", "Your account and all of its data have been permanently deleted.");
      });
    } catch (err) {
      setError(err.message || "Failed to delete account.");
    }
  });

  return (
    <LoadingState isLoading={isSubmitting} subtle={true}>
      <ScreenWrapper keyboardAvoiding={false}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
        >
          <Text style={styles.description}>
            This will permanently delete your account and all data. Enter your password to confirm.
          </Text>

          <CustomInput
            label="Password"
            placeholder="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            textContentType="password"
            autoComplete="current-password"
          />

          {error ? <Text style={styles.errorText} accessibilityLiveRegion="polite">{error}</Text> : null}

          <CustomButton
            title="Delete Account"
            variant="danger"
            onPress={handleDelete}
            loading={isSubmitting}
          />
          <CustomButton
            title="Cancel"
            variant="text"
            onPress={() => goOnce(() => router.back())}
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
    color: theme.colors.text,
  },
  errorText: {
    ...theme.typography.bodySmall,
    color: theme.colors.dangerText,
  },
});

export default DeleteAccountScreen;
