import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import React from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import CustomButton from "../../components/CustomButton";
import LoadingState from "../../components/LoadingState";
import ScreenWrapper from "../../components/ScreenWrapper";
import { screenPadding, spacing, theme } from "../../constants/theme";
import { ENDPOINTS, apiFetch } from "../../helpers/api";
import useLoading from "../../helpers/useLoading";
import { useOneShot } from "../../helpers/useSubmitGuard";

const OnboardingStep3 = () => {
  const { isLoading, withLoading } = useLoading();
  const goOnce = useOneShot();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const profilePicture = Array.isArray(params.profile_picture)
    ? params.profile_picture[0]
    : params.profile_picture;
  const birthday = Array.isArray(params.birthday) ? params.birthday[0] : params.birthday;
  const phone = Array.isArray(params.phone) ? params.phone[0] : params.phone;
  const location = Array.isArray(params.location) ? params.location[0] : params.location;
  const organization = Array.isArray(params.organization) ? params.organization[0] : params.organization;

  const saveOnboardingData = async () => {
    try {
      // Check if we have a profile picture to upload
      const hasProfilePicture = typeof profilePicture === "string" && profilePicture.startsWith("file://");
      
      let body;
      let headers = {};

      if (hasProfilePicture) {
        // Use FormData for file upload
        const formData = new FormData();
        
        if (birthday) formData.append("birthday", birthday);
        if (phone) formData.append("phone", phone);
        if (location) formData.append("location", location);
        if (organization) formData.append("organization", organization);
        
        // Handle extra contacts
        if (params.extra_contacts) {
          try {
            const rawExtra = Array.isArray(params.extra_contacts)
              ? params.extra_contacts[0]
              : params.extra_contacts;
            const extraContacts = JSON.parse(rawExtra);
            if (extraContacts.length > 0) {
              formData.append("extra_contacts", JSON.stringify(extraContacts));
            }
          } catch (e) {
            console.error("Failed to parse extra_contacts", e);
          }
        }

        // Handle profile picture
        const uriParts = profilePicture.split(".");
        const fileType = uriParts[uriParts.length - 1];
        
        formData.append("profile_picture", {
          uri: profilePicture,
          name: `profile.${fileType}`,
          type: `image/${fileType}`,
        });

        body = formData;
      } else {
        // Use JSON for text-only updates
        const jsonData = {};
        
        if (birthday) jsonData.birthday = birthday;
        if (phone) jsonData.phone = phone;
        if (location) jsonData.location = location;
        if (organization) jsonData.organization = organization;
        
        // Handle extra contacts
        if (params.extra_contacts) {
          try {
            const rawExtra = Array.isArray(params.extra_contacts)
              ? params.extra_contacts[0]
              : params.extra_contacts;
            const extraContacts = JSON.parse(rawExtra);
            if (extraContacts.length > 0) {
              jsonData.extra_contacts = extraContacts;
            }
          } catch (e) {
            console.error("Failed to parse extra_contacts", e);
          }
        }

        body = JSON.stringify(jsonData);
        headers["Content-Type"] = "application/json";
      }

      await apiFetch(ENDPOINTS.PROFILE, {
        method: "PATCH",
        headers,
        body,
      });

      return { ok: true };
    } catch (error) {
      console.error("Error saving onboarding data:", error);
      return { ok: false, message: error?.message };
    }
  };

  const handleGetStarted = () => {
    withLoading(async () => {
      const result = await saveOnboardingData();
      if (result.ok) {
        goOnce(() => router.replace("/(tabs)"));
      } else {
        Alert.alert(
          "Couldn't save your profile",
          `${result.message || "Something went wrong."}\n\nYou can try again, or continue and finish your profile later from the Profile tab.`,
          [
            { text: "Try again", onPress: handleGetStarted },
            {
              text: "Continue anyway",
              style: "cancel",
              onPress: () => goOnce(() => router.replace("/(tabs)")),
            },
          ]
        );
      }
    });
  };

  return (
    <LoadingState isLoading={isLoading} subtle={true}>
      <ScreenWrapper>
        <View style={styles.container}>
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <Image
              source={require("../../assets/images/logo.svg")}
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
                  <Ionicons name="calendar-outline" size={32} color={theme.colors.primary} />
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
                  <Ionicons name="people-outline" size={32} color={theme.colors.primary} />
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
                  <Ionicons name="time-outline" size={32} color={theme.colors.primary} />
                </View>
                <View style={styles.featureContent}>
                  <Text style={styles.featureTitle}>Stay in Touch</Text>
                  <Text style={styles.featureDescription}>
                    See reminders on your Home screen when it&apos;s been a while since you connected with someone
                  </Text>
                </View>
              </View>

              <View style={styles.featureItem}>
                <View style={styles.featureIconContainer}>
                  <Ionicons name="stats-chart-outline" size={32} color={theme.colors.primary} />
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
            <CustomButton
              title="Get Started"
              onPress={handleGetStarted}
              disabled={isLoading}
            />
          </View>
        </View>
      </ScreenWrapper>
    </LoadingState>
  );
};

const styles = StyleSheet.create({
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
