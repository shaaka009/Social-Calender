import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useNavigation } from "expo-router";
import React, { useMemo } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import CustomButton from "../../components/CustomButton";
import ScreenWrapper from "../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../constants/theme";
import { resetToHome } from "../../helpers/resetToHome";
import { useOneShot } from "../../helpers/useSubmitGuard";

const OnboardingStep3 = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const navigation = useNavigation("/");
  const goOnce = useOneShot();
  const insets = useSafeAreaInsets();

  // Steps 1 and 2 already saved their answers, so finishing only needs to navigate.
  const handleGetStarted = () => {
    goOnce(() => resetToHome(navigation));
  };

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Image
            source={theme.dark
              ? require("../../assets/images/logoV2Dark.svg")
              : require("../../assets/images/logoV2.svg")}
            style={styles.logo}
            contentFit="contain"
            accessible={false}
          />

          <Text style={styles.stepText}>Step 3 of 3</Text>
          <Text style={styles.title} accessibilityRole="header">You&apos;re All Set!</Text>
          <Text style={styles.description}>
            Welcome to your social calendar. Here&apos;s what you can do:
          </Text>

          <View style={styles.featureList}>
            <View style={styles.featureItem}>
              <View style={styles.featureIconContainer}>
                <Ionicons name="calendar-outline" size={32} color={theme.colors.primaryDark} />
              </View>
              <View style={styles.featureContent}>
                <Text style={styles.featureTitle}>Track Events</Text>
                <Text style={styles.featureDescription}>
                  Never miss birthdays, meetings, or important dates
                </Text>
              </View>
            </View>

            <View style={styles.featureItem}>
              <View style={styles.featureIconContainer}>
                <Ionicons name="people-outline" size={32} color={theme.colors.primaryDark} />
              </View>
              <View style={styles.featureContent}>
                <Text style={styles.featureTitle}>Manage Contacts</Text>
                <Text style={styles.featureDescription}>
                  Keep track of your connections and stay in touch
                </Text>
              </View>
            </View>

            <View style={styles.featureItem}>
              <View style={styles.featureIconContainer}>
                <Ionicons name="time-outline" size={32} color={theme.colors.primaryDark} />
              </View>
              <View style={styles.featureContent}>
                <Text style={styles.featureTitle}>Stay in Touch</Text>
                <Text style={styles.featureDescription}>
                  Get reminders when it&apos;s been a while since you connected with someone
                </Text>
              </View>
            </View>

            <View style={styles.featureItem}>
              <View style={styles.featureIconContainer}>
                <Ionicons name="stats-chart-outline" size={32} color={theme.colors.primaryDark} />
              </View>
              <View style={styles.featureContent}>
                <Text style={styles.featureTitle}>Stay Organized</Text>
                <Text style={styles.featureDescription}>
                  Use tags and notes to organize your social life
                </Text>
              </View>
            </View>
          </View>
        </ScrollView>

        <View style={[styles.bottomContainer, { paddingBottom: Math.max(insets.bottom, spacing.xl) }]}>
          <CustomButton title="Get Started" onPress={handleGetStarted} />
        </View>
      </View>
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    padding: screenPadding,
    paddingTop: spacing.xxxl,
  },
  logo: {
    width: 118,
    height: 78,
    alignSelf: "center",
    marginBottom: spacing.lg,
  },
  stepText: {
    ...theme.typography.label,
    color: theme.colors.primaryDark,
    marginBottom: spacing.xs,
    textAlign: "center",
  },
  title: {
    ...theme.typography.largeTitle,
    color: theme.colors.text,
    marginBottom: spacing.sm,
    textAlign: "center",
  },
  description: {
    ...theme.typography.body,
    color: theme.colors.textLight,
    marginBottom: spacing.xxl,
    textAlign: "center",
  },
  featureList: {
    gap: spacing.lg,
  },
  featureItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
  },
  featureIconContainer: {
    width: 40,
    alignItems: 'center',
  },
  featureContent: {
    flex: 1,
  },
  featureTitle: {
    ...theme.typography.subheading,
    color: theme.colors.text,
    marginBottom: spacing.xxs,
  },
  featureDescription: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
  },
  bottomContainer: {
    paddingHorizontal: screenPadding,
    paddingTop: spacing.md,
  },
});

export default OnboardingStep3;
