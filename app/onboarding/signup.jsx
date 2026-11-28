import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import React, { useState } from "react";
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
import ScreenWrapper from "../../components/ScreenWrapper";
import { theme } from "../../constants/theme";
import { ENDPOINTS } from "../../helpers/api";
import { parseJsonResponse, wp } from "../../helpers/common";
import useLoading from "../../helpers/useLoading";
import { useOneShot } from "../../helpers/useSubmitGuard";

const TERMS_URL = "https://join-social.com/terms";
const PRIVACY_URL = "https://join-social.com/privacy";
const FIELD_KEYS = ["first_name", "last_name", "email", "password1", "password2"];

const openLink = (url) => {
  WebBrowser.openBrowserAsync(url).catch(() => {});
};

const SignUp = () => {
  const { isLoading, withLoading } = useLoading();
  const goOnce = useOneShot();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const handleSignUp = () => {
    setError("");
    setFieldErrors({});
    const normalizedEmail = email.trim().toLowerCase();
    if (!firstName.trim() || !lastName.trim() || !normalizedEmail || !password || !confirmPassword) {
      setError("Please fill in all fields");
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

  return (
    <LoadingState isLoading={isLoading} subtle={true}>
      {/* Disable ScreenWrapper's KeyboardAvoidingView — ScrollView handles insets.
          Nested avoiders were adding a large blank region under password fields. */}
      <ScreenWrapper bg="white" keyboardAvoiding={false}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
        >
          <View style={styles.content}>
            <Text style={styles.title}>Create Account</Text>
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
                label="Account Email"
                placeholder="Account Email"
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

          <TouchableOpacity
            style={styles.signInRow}
            onPress={() => router.replace("/(auth)/signin")}
            accessibilityRole="link"
          >
            <Text style={styles.linkText}>
              Already have an account? Sign In
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </ScreenWrapper>
    </LoadingState>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: wp(5),
    paddingTop: wp(6),
    paddingBottom: wp(10),
    // Top-aligned (not centered): centering + keyboard inset made password
    // focus jump the form and "lock" the scroll position.
  },
  content: {
    width: "100%",
  },
  title: {
    fontSize: wp(8),
    fontWeight: "bold",
    color: theme.colors.text,
    marginBottom: wp(2),
  },
  description: {
    fontSize: wp(4),
    color: theme.colors.textLight,
    marginBottom: wp(8),
  },
  form: {
    gap: wp(4),
  },
  button: {
    marginTop: wp(2),
  },
  signInRow: {
    alignItems: "center",
    marginTop: wp(8),
    paddingVertical: wp(3),
  },
  linkText: {
    color: theme.colors.primary,
    fontSize: wp(4),
  },
  errorText: {
    color: theme.colors.error,
    fontSize: wp(3.5),
    textAlign: "center",
    lineHeight: wp(5),
    marginVertical: wp(1),
  },
  legalText: {
    color: theme.colors.textLight,
    fontSize: wp(3.3),
    lineHeight: wp(4.8),
    textAlign: "center",
  },
  legalLink: {
    color: theme.colors.primary,
    textDecorationLine: "underline",
  },
});

export default SignUp;
