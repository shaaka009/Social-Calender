import { router, useLocalSearchParams } from "expo-router";
import React, { useState, useMemo } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import CustomButton from "../../../components/CustomButton";
import CustomInput from "../../../components/CustomInput";
import ScreenHeader from "../../../components/ScreenHeader";
import LoadingState from "../../../components/LoadingState";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../../constants/theme";
import { ENDPOINTS } from "../../../helpers/api";
import useLoading from "../../../helpers/useLoading";
import { useOneShot } from "../../../helpers/useSubmitGuard";

function firstParam(value) {
  if (value == null) return '';
  return Array.isArray(value) ? value[0] : value;
}

const backToSignIn = () => {
  if (router.canGoBack()) router.back();
  else router.replace("/(auth)/signin");
};

const ResetPassword = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { isLoading, withLoading } = useLoading();
  const goOnce = useOneShot();
  const params = useLocalSearchParams();
  const uid = firstParam(params.uid);
  const token = firstParam(params.token);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  const handleSubmit = () => {
    setError("");
    if (!uid || !token) {
      setError("This reset link is missing required information. Request a new link from the sign-in screen.");
      return;
    }
    if (!password || !confirmPassword) {
      setError("Please fill in all fields");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    withLoading(async () => {
      try {
        const response = await fetch(
          ENDPOINTS.PASSWORD_RESET_CONFIRM(uid, token),
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ password }),
          }
        );

        const raw = await response.text();
        let data = {};
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          throw new Error("Unexpected server response. Please try again.");
        }

        if (!response.ok) {
          throw new Error(data.message || "Failed to reset password");
        }

        setSuccess(true);
      } catch (err) {
        setError(err.message || "Something went wrong");
      }
    });
  };

  if (success) {
    return (
      <ScreenWrapper>
        <View style={styles.container}>
          <View style={styles.content}>
            <Text style={styles.title} accessibilityRole="header">Password Reset Successful</Text>
            <Text style={styles.description}>
              Your password has been reset successfully. You can now sign in with your new password.
            </Text>
            <CustomButton
              title="Sign In"
              onPress={() => goOnce(() => router.replace("/(auth)/signin"))}
              style={styles.button}
            />
          </View>
        </View>
      </ScreenWrapper>
    );
  }

  return (
    <LoadingState isLoading={isLoading} subtle={true}>
      <ScreenWrapper keyboardAvoiding={false}>
        <ScreenHeader title="" onBack={backToSignIn} backLabel="Back to sign in" />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
        >
          <View style={styles.content}>
            <Text style={styles.title} accessibilityRole="header">Reset Password</Text>
            <Text style={styles.description}>
              Enter your new password below
            </Text>

            <View style={styles.form}>
              <CustomInput
                label="New Password"
                placeholder="New Password"
                value={password}
                onChangeText={setPassword}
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

              <CustomButton
                title="Reset Password"
                onPress={handleSubmit}
                style={styles.button}
                disabled={isLoading}
              />
            </View>
          </View>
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
    justifyContent: "space-between",
    padding: screenPadding,
  },
  content: {
    flex: 1,
    justifyContent: "center",
  },
  title: {
    fontSize: theme.fontSize.largeTitle,
    lineHeight: 38,
    fontWeight: "bold",
    color: theme.colors.text,
    marginBottom: spacing.sm,
  },
  description: {
    ...theme.typography.body,
    color: theme.colors.textLight,
    marginBottom: spacing.xxxl,
  },
  form: {
    gap: spacing.lg,
  },
  button: {
    marginTop: spacing.sm,
  },
  errorText: {
    ...theme.typography.bodySmall,
    color: theme.colors.dangerText,
    textAlign: "center",
  },
});

export default ResetPassword; 