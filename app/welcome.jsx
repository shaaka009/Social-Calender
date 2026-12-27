import { useMemo } from 'react';
import { Image } from "expo-image";
import { router } from "expo-router";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import CustomButton from "../components/CustomButton";
import ScreenWrapper from "../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../constants/theme";

const Welcome = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const handleNavigation = (page) => {
    router.push(page);
  };

  return (
    <ScreenWrapper>
        <View style={styles.container}>
          <View style={styles.inner}>
            <View style={styles.textContainer}>
              <Text style={styles.title} accessibilityRole="header">
                Welcome to
              </Text>
              <Image
              source={theme.dark
                ? require("../assets/images/logoV2Dark.svg")
                : require("../assets/images/logoV2.svg")}
              style={styles.image}
              contentFit="contain"
              accessibilityLabel="Social Calendar"
              />
              <Text style={styles.description}>
                <Text style={styles.boldText}>Sign in to your account</Text>
                {" or "}
                <Text style={styles.boldText}>create a new one</Text>
                {" to get started with managing your calendar."}
              </Text>
            </View>
            <View style={styles.actions}>
              <CustomButton
                title="Sign Up"
                onPress={() => handleNavigation("/onboarding/signup")}
                style={styles.button}
              />
              <TouchableOpacity
                style={styles.linkButton}
                onPress={() => handleNavigation("/(auth)/signin")}
                accessibilityRole="link"
              >
                <Text style={styles.linkText}>
                  Already have an account? Sign In
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    padding: screenPadding,
  },
  inner: {
    alignItems: "center",
    width: "100%",
  },
  actions: {
    alignItems: "center",
    alignSelf: "stretch",
    marginTop: spacing.huge * 2,
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  button: {
    width: "100%",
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
  textContainer: {
    alignItems: "center",
    paddingHorizontal: spacing.lg,
  },
  title: {
    fontSize: theme.fontSize.title,
    lineHeight: 34,
    fontWeight: "bold",
    color: theme.colors.text,
    textAlign: "center",
  },
  description: {
    ...theme.typography.body,
    color: theme.colors.textLight,
    textAlign: "center",
  },
  boldText: {
    fontWeight: "600",
    color: theme.colors.text,
  },
  image: {
    width: 157,
    height: 118,
  },
});

export default Welcome;
