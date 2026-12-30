import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import React, { useEffect, useState, useMemo } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import CustomButton from "../../components/CustomButton";
import CustomInput from "../../components/CustomInput";
import LoadingState from "../../components/LoadingState";
import MonthDayYearPicker from "../../components/MonthDayYearPicker";
import ScreenWrapper from "../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../constants/theme";
import { ENDPOINTS } from "../../helpers/api";
import { isAgeBlocked, rememberAgeBlock } from "../../helpers/auth";
import { isUnderage, parseJsonResponse } from "../../helpers/common";
import useLoading from "../../helpers/useLoading";
import { useOneShot } from "../../helpers/useSubmitGuard";

const TERMS_URL = "https://join-social.com/terms";
const PRIVACY_URL = "https://join-social.com/privacy";
const FIELD_KEYS = ["first_name", "last_name", "email", "password1", "password2"];
const NAME_TOO_SHORT = "First and last name together need at least 3 letters.";

const letterCount = (value) => [...value].filter((ch) => /\p{L}/u.test(ch)).length;

const openLink = (url) => {
  WebBrowser.openBrowserAsync(url).catch(() => {});
};

const SignUp = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { isLoading, withLoading } = useLoading();
  const goOnce = useOneShot();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [birthDate, setBirthDate] = useState(null);
  // "age" asks for a birth date before any other details are collected.
  const [step, setStep] = useState("age");

  useEffect(() => {
    isAgeBlocked().then((blocked) => blocked && setStep("blocked")).catch(() => {});
  }, []);

  const handleAgeCheck = () => {
    if (!birthDate) {
      setError("Please enter your date of birth");
      return;
    }
    setError("");
    if (isUnderage(birthDate)) {
      setStep("blocked");
      rememberAgeBlock().catch(() => {});
      return;
    }
    setStep("details");
  };

  const handleSignUp = () => {
    setError("");
    setFieldErrors({});
    const normalizedEmail = email.trim().toLowerCase();
    if (!firstName.trim() || !lastName.trim() || !normalizedEmail || !password || !confirmPassword) {
      setError("Please fill in all fields");
      return;
    }
    if (letterCount(`${firstName.trim()}${lastName.trim()}`) < 3) {
      setFieldErrors({ last_name: NAME_TOO_SHORT });
      return;
    }
    if (password !== confirmPassword) {
      setFieldErrors({ password2: "Passwords do not match" });
      return;
    }

    withLoading(async () => {
      try {
        const response = await fetch(ENDPOINTS.SIGN_UP, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email: normalizedEmail,
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            birth_date: birthDate,
            password1: password,
            password2: confirmPassword,
          }),
        });

        const data = await parseJsonResponse(response);

        if (!response.ok) {
          if (data.errors && typeof data.errors === "object") {
            const perField = {};
            const general = [];
            Object.entries(data.errors).forEach(([key, value]) => {
              const message = [value].flat().join("\n");
              if (FIELD_KEYS.includes(key)) perField[key] = message;
              else general.push(message);
            });
            setFieldErrors(perField);
            setError(general.join("\n"));
          } else {
            setError(data.message || "Failed to create account");
          }
          return;
        }

        goOnce(() =>
          router.replace({
            pathname: "/onboarding/verify-email",
            params: { email: normalizedEmail },
          })
        );
      } catch {
        setError("Network error or server is not responding");
      }
    });
  };

  const signInLink = (
    <TouchableOpacity
      style={styles.signInRow}
      onPress={() => router.replace("/(auth)/signin")}
      accessibilityRole="link"
    >
      <Text style={styles.linkText}>
        Already have an account? Sign In
      </Text>
    </TouchableOpacity>
  );

  if (step !== "details") {
    return (
      <ScreenWrapper keyboardAvoiding={false}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.content}>
            <Text style={styles.title} accessibilityRole="header">Create Account</Text>
            {step === "blocked" ? (
              <Text style={styles.description} accessibilityLiveRegion="polite">
                Sorry, you can&apos;t create a Social Calendar account.
              </Text>
            ) : (
              <>
                <Text style={styles.description}>Enter your date of birth to get started</Text>
                <View style={styles.form}>
                  <MonthDayYearPicker
                    label="Date of Birth"
                    value={birthDate}
                    onChange={setBirthDate}
                    clearWhenIncomplete
                  />
                  {error ? (
                    <Text style={styles.errorText} accessibilityLiveRegion="polite">
                      {error}
                    </Text>
                  ) : null}
                  <CustomButton title="Continue" onPress={handleAgeCheck} style={styles.button} />
                </View>
              </>
            )}
          </View>
          {signInLink}
        </ScrollView>
      </ScreenWrapper>
    );
  }

  return (
    <LoadingState isLoading={isLoading} subtle={true}>
      {/* Disable ScreenWrapper's KeyboardAvoidingView — ScrollView handles insets.
          Nested avoiders were adding a large blank region under password fields. */}
      <ScreenWrapper keyboardAvoiding={false}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
        >
          <View style={styles.content}>
            <Text style={styles.title} accessibilityRole="header">Create Account</Text>
            <Text style={styles.description}>
              Enter your details below to create your account
            </Text>

            <View style={styles.form}>
              <CustomInput
                label="First Name"
                placeholder="First Name"
                value={firstName}
                onChangeText={setFirstName}
                autoCapitalize="words"
                textContentType="givenName"
                autoComplete="given-name"
                error={fieldErrors.first_name}
              />

              <CustomInput
                label="Last Name"
                placeholder="Last Name"
                value={lastName}
                onChangeText={setLastName}
                autoCapitalize="words"
                textContentType="familyName"
                autoComplete="family-name"
                error={fieldErrors.last_name}
              />

              <CustomInput
                label="Sign-in Email"
                placeholder="you@example.com"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="username"
                autoComplete="email"
                error={fieldErrors.email}
              />

              <CustomInput
                label="Password"
                placeholder="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                textContentType="newPassword"
                autoComplete="new-password"
                autoCorrect={false}
                spellCheck={false}
                error={fieldErrors.password1}
              />

              <CustomInput
                label="Confirm Password"
                placeholder="Confirm Password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
                textContentType="newPassword"
                autoComplete="new-password"
                autoCorrect={false}
                spellCheck={false}
                error={fieldErrors.password2}
              />

              {error ? (
                <Text style={styles.errorText} accessibilityLiveRegion="polite">
                  {error}
                </Text>
              ) : null}

              <CustomButton
                title="Create Account"
                onPress={handleSignUp}
                style={styles.button}
                disabled={isLoading}
              />

              <Text style={styles.legalText}>
                By creating an account you agree to the{" "}
                <Text
                  style={styles.legalLink}
                  onPress={() => openLink(TERMS_URL)}
                  accessibilityRole="link"
                >
                  Terms
                </Text>
                {" and "}
                <Text
                  style={styles.legalLink}
                  onPress={() => openLink(PRIVACY_URL)}
                  accessibilityRole="link"
                >
                  Privacy Policy
                </Text>
                .
              </Text>
            </View>
          </View>

          {signInLink}
        </ScrollView>
      </ScreenWrapper>
    </LoadingState>
  );
};

const createStyles = (theme) => StyleSheet.create({
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: screenPadding,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.huge,
    // Top-aligned (not centered): centering + keyboard inset made password
    // focus jump the form and "lock" the scroll position.
  },
  content: {
    width: "100%",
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
  signInRow: {
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.xxxl,
    minHeight: theme.hitTarget,
  },
  linkText: {
    color: theme.colors.primaryDark,
    fontSize: theme.fontSize.md,
    fontWeight: "500",
  },
  errorText: {
    ...theme.typography.bodySmall,
    color: theme.colors.dangerText,
    textAlign: "center",
    marginVertical: spacing.xs,
  },
  legalText: {
    ...theme.typography.footnote,
    color: theme.colors.textLight,
    textAlign: "center",
  },
  legalLink: {
    color: theme.colors.primaryDark,
    textDecorationLine: "underline",
  },
});

export default SignUp;
