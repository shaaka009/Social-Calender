import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import CustomButton from "../../components/CustomButton";
import CustomInput from "../../components/CustomInput";
import LoadingState from "../../components/LoadingState";
import ScreenWrapper from "../../components/ScreenWrapper";
import { theme } from "../../constants/theme";
import { wp } from "../../helpers/common";
import { useOneShot, useSubmitGuard } from "../../helpers/useSubmitGuard";
import useProfile, {
  useRequestLoginEmailChangeMutation,
  useVerifyLoginEmailChangeMutation,
} from "../../helpers/useProfile";

const ChangeLoginEmailScreen = () => {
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

  const handleRequestCode = () => run(async () => {
    setError("");
    if (!currentPassword || !newLoginEmail) {
      setError("Please enter your current password and new login email.");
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
      Alert.alert("Success", result?.message || "Login email updated.");
      goOnce(() => router.back());
    } catch (err) {
      setError(err.message || "Failed to verify code.");
    }
  });

  return (
    <LoadingState isLoading={isLoading} subtle={true}>
      <ScreenWrapper bg={theme.colors.background}>
        <View style={styles.container}>
          <Text style={styles.subtitle}>
            Your current login email is {data?.login_email || data?.email || "not set"}.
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
                label="New Login Email"
                value={newLoginEmail}
                onChangeText={setNewLoginEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
              />
              {error ? <Text style={styles.errorText}>{error}</Text> : null}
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
              {error ? <Text style={styles.errorText}>{error}</Text> : null}
              <CustomButton title="Verify and Update Login Email" onPress={handleVerifyCode} disabled={isSubmitting} />
              <CustomButton
                title="Resend Code"
                onPress={handleRequestCode}
                style={styles.secondaryButton}
                textStyle={styles.secondaryText}
                disabled={isSubmitting}
              />
            </View>
          )}
        </View>
      </ScreenWrapper>
    </LoadingState>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: wp(5),
    gap: wp(4),
  },
  subtitle: {
    fontSize: wp(3.8),
    color: theme.colors.textSecondary,
    lineHeight: wp(5.5),
  },
  form: {
    gap: wp(3),
  },
  errorText: {
    color: theme.colors.error,
    textAlign: "center",
    fontSize: wp(3.5),
  },
  secondaryButton: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: theme.colors.primary,
  },
  secondaryText: {
    color: theme.colors.primary,
  },
});

export default ChangeLoginEmailScreen;
