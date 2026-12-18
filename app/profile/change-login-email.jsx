import { useRouter } from "expo-router";
import React, { useState, useMemo } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import CustomButton from "../../components/CustomButton";
import CustomInput from "../../components/CustomInput";
import LoadingState from "../../components/LoadingState";
import ScreenWrapper from "../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../constants/theme";
import useDiscardGuard from "../../helpers/useDiscardGuard";
import { useOneShot, useSubmitGuard } from "../../helpers/useSubmitGuard";
import useProfile, {
  useRequestLoginEmailChangeMutation,
  useVerifyLoginEmailChangeMutation,
} from "../../helpers/useProfile";

const ChangeLoginEmailScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();
  const { data } = useProfile();
  const requestMutation = useRequestLoginEmailChangeMutation();
  const verifyMutation = useVerifyLoginEmailChangeMutation();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newLoginEmail, setNewLoginEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState("request");
  const [error, setError] = useState("");

  const isLoading = requestMutation.isPending || verifyMutation.isPending;
  const isDirty = step === "verify" || newLoginEmail.trim() !== "";
  const { allowLeave } = useDiscardGuard(isDirty && !isSubmitting);

  const handleRequestCode = () => run(async () => {
    setError("");
    if (!currentPassword || !newLoginEmail) {
      setError("Please enter your current password and new sign-in email.");
      return;
    }
    try {
      const result = await requestMutation.mutateAsync({
        current_password: currentPassword,
        new_email: newLoginEmail.trim().toLowerCase(),
      });
      Alert.alert("Code Sent", result?.message || "Verification code sent.");
      setStep("verify");
    } catch (err) {
      setError(err.message || "Failed to send verification code.");
    }
  });

  const handleVerifyCode = () => run(async () => {
    setError("");
    if (!/^\d{6}$/.test(code)) {
      setError("Please enter a valid 6-digit code.");
      return;
    }
    try {
      const result = await verifyMutation.mutateAsync({ code });
      Alert.alert("Success", result?.message || "Sign-in email updated.");
      allowLeave();
      goOnce(() => router.back());
    } catch (err) {
      setError(err.message || "Failed to verify code.");
    }
  });

  return (
    <LoadingState isLoading={isLoading} subtle={true}>
      <ScreenWrapper bg={theme.colors.background} keyboardAvoiding={false}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
        >
          <Text style={styles.subtitle}>
            Your current sign-in email is {data?.login_email || data?.email || "not set"}.
          </Text>

          {step === "request" ? (
            <View style={styles.form}>
              <CustomInput
                label="Current Password"
                value={currentPassword}
                onChangeText={setCurrentPassword}
                secureTextEntry
                textContentType="password"
                autoComplete="current-password"
              />
              <CustomInput
                label="New Sign-in Email"
                value={newLoginEmail}
                onChangeText={setNewLoginEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
              />
              {error ? <Text style={styles.errorText} accessibilityLiveRegion="polite">{error}</Text> : null}
              <CustomButton title="Send Verification Code" onPress={handleRequestCode} disabled={isSubmitting} />
            </View>
          ) : (
            <View style={styles.form}>
              <CustomInput
                label="6-Digit Code"
                placeholder="123456"
                value={code}
                onChangeText={(value) => setCode(value.replace(/[^0-9]/g, "").slice(0, 6))}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
              />
              {error ? <Text style={styles.errorText} accessibilityLiveRegion="polite">{error}</Text> : null}
              <CustomButton title="Verify and Update Sign-in Email" onPress={handleVerifyCode} disabled={isSubmitting} />
              <CustomButton
                title="Resend Code"
                variant="outline"
                onPress={handleRequestCode}
                disabled={isSubmitting}
              />
            </View>
          )}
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
  subtitle: {
    ...theme.typography.callout,
    color: theme.colors.textLight,
  },
  form: {
    gap: spacing.md,
  },
  errorText: {
    ...theme.typography.bodySmall,
    color: theme.colors.dangerText,
    textAlign: "center",
  },
});

export default ChangeLoginEmailScreen;
