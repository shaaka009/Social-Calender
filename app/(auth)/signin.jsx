import { useQueryClient } from "@tanstack/react-query";
import { router, useNavigation } from "expo-router";
import React, { useState, useMemo } from "react";
import {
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
import { screenPadding, spacing, useTheme } from "../../constants/theme";
import { ENDPOINTS } from "../../helpers/api";
import { storeTokens } from "../../helpers/auth";
import { parseJsonResponse } from "../../helpers/common";
import useLoading from "../../helpers/useLoading";
import { resetToHome } from "../../helpers/resetToHome";
import { useOneShot } from "../../helpers/useSubmitGuard";

const SignIn = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const navigation = useNavigation("/");
  const queryClient = useQueryClient();
  const { isLoading, withLoading } = useLoading();
  const goOnce = useOneShot();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleSignIn = () => {
    setError("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setError("Please fill in all fields");
      return;
    }

    withLoading(async () => {
      try {
        const response = await fetch(ENDPOINTS.SIGN_IN, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email: normalizedEmail,
            password: password,
          }),
        });

        const data = await parseJsonResponse(response);

        if (!response.ok) {
          if (data.requires_verification) {
            goOnce(() =>
              router.replace({
                pathname: "/onboarding/verify-email",
                params: { email: normalizedEmail },
              })
            );
            return;
          }
          throw new Error(data.message || "Login failed");
        }

        if (!data.tokens?.access || !data.tokens?.refresh) {
          throw new Error("Login succeeded but no tokens were returned");
        }

        // Store JWT tokens
        await storeTokens(data.tokens);
        queryClient.clear();

        // Drop welcome and sign-in so Home is the root and cannot swipe back.
        goOnce(() => resetToHome(navigation));
      } catch (err) {
        setError(err.message || "Invalid email or password");
      }
    });
  };

  return (
    <LoadingState isLoading={isLoading} subtle={true}>
      <ScreenWrapper keyboardAvoiding={false}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
        >
          <View style={styles.content}>
            <Text style={styles.title} accessibilityRole="header">Welcome Back</Text>
            <Text style={styles.description}>
              Sign in to continue managing your calendar
            </Text>

            <View style={styles.form}>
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
              />

              <CustomInput
                label="Password"
                placeholder="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                textContentType="password"
                autoComplete="current-password"
              />

              <TouchableOpacity
                onPress={() => router.push("/(auth)/forgot-password")}
                style={styles.forgotPasswordContainer}
                accessibilityRole="link"
              >
                <Text style={styles.forgotPasswordText}>Forgot Password?</Text>
              </TouchableOpacity>

              {error ? <Text style={styles.errorText} accessibilityLiveRegion="polite">{error}</Text> : null}

              <CustomButton
                title="Sign In"
                onPress={handleSignIn}
                style={styles.button}
                disabled={isLoading}
              />
            </View>
          </View>

          <View style={styles.bottomContainer}>
            <TouchableOpacity
              style={styles.linkButton}
              onPress={() => router.replace("/onboarding/signup")}
              accessibilityRole="link"
            >
              <Text style={styles.linkText}>
                Don&apos;t have an account? Sign Up
              </Text>
            </TouchableOpacity>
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
  bottomContainer: {
    alignItems: "center",
    paddingVertical: spacing.lg,
  },
  linkButton: {
    minHeight: theme.hitTarget,
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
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
  },
  forgotPasswordContainer: {
    alignSelf: 'flex-end',
    minHeight: theme.hitTarget,
    justifyContent: "center",
    marginVertical: -spacing.sm,
  },
  forgotPasswordText: {
    color: theme.colors.primaryDark,
    fontSize: theme.fontSize.sm,
    fontWeight: "500",
  },
});

export default SignIn;
