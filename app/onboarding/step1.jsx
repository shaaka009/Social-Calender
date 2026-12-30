import { router, useFocusEffect, useNavigation } from "expo-router";
import React, { useCallback, useEffect, useRef, useState, useMemo } from "react";
import {
    Alert,
    BackHandler,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ContactMethodsEditor, { contactPayloadFrom, contactRowsFrom } from "../../components/ContactMethodsEditor";
import CustomButton from "../../components/CustomButton";
import CustomInput from "../../components/CustomInput";
import CityLocationField from "../../components/CityLocationField";
import LoadingState from "../../components/LoadingState";
import MonthDayYearPicker from "../../components/MonthDayYearPicker";
import ScreenWrapper from "../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../constants/theme";
import useProfile, { useUpdateProfileMutation } from "../../helpers/useProfile";
import { locationProblem } from "../../helpers/cities";
import { useSubmitGuard } from "../../helpers/useSubmitGuard";

const OnboardingStep1 = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { data: profile, isLoading: isProfileLoading } = useProfile();
  const updateMutation = useUpdateProfileMutation();
  const { isSubmitting, run } = useSubmitGuard();
  const insets = useSafeAreaInsets();

  const navigation = useNavigation();

  // The user is already signed in here; going back would land on signup/welcome.
  // step1 is the root of the onboarding stack, so the swipe belongs to the parent.
  useFocusEffect(
    useCallback(() => {
      navigation.getParent()?.setOptions({ gestureEnabled: false });
      const sub = BackHandler.addEventListener("hardwareBackPress", () => true);
      return () => sub.remove();
    }, [navigation])
  );
  const [form, setForm] = useState({
    birthday: null,
    location: "",
    organization: "",
  });

  const [contactRows, setContactRows] = useState(() => contactRowsFrom("", []));
  const [locationError, setLocationError] = useState("");
  const initialLocation = useRef("");

  // Prefill once from the saved profile so resuming onboarding shows earlier answers.
  const prefilled = useRef(false);
  useEffect(() => {
    if (!profile || prefilled.current) return;
    prefilled.current = true;
    initialLocation.current = profile.location || "";
    setForm({
      birthday: profile.birthday || null,
      location: profile.location || "",
      organization: profile.organization || "",
    });
    setContactRows(contactRowsFrom(profile.phone, profile.extra_contacts));
  }, [profile]);

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleContinue = () => run(async () => {
    const problem = locationProblem(form.location, initialLocation.current);
    if (problem) {
      setLocationError(problem);
      return;
    }
    setLocationError("");
    try {
      await updateMutation.mutateAsync({
        birthday: form.birthday || null,
        location: form.location.trim(),
        organization: form.organization.trim(),
        ...contactPayloadFrom(contactRows),
      });
      router.push("/onboarding/step2");
    } catch (err) {
      Alert.alert(
        "Couldn't save your details",
        err?.message || "Something went wrong. Please try again.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Retry", onPress: handleContinue },
        ]
      );
    }
  });

  const handleSkip = () => {
    router.push("/onboarding/step2");
  };

  return (
    <LoadingState isLoading={isProfileLoading} subtle={true}>
      <ScreenWrapper keyboardAvoiding={false}>
        <View style={styles.container}>
          <ScrollView
            style={styles.container}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            automaticallyAdjustKeyboardInsets
          >
            <Text style={styles.stepText}>Step 1 of 3</Text>
            <Text style={styles.title} accessibilityRole="header">Complete Your Profile</Text>
            <Text style={[styles.description, styles.disclosure]}>
              Only people you connect with can see these details, including your full birthday. You can skip this and complete it later.
            </Text>
            <Text style={styles.description}>
              Your sign-in email is also your contact email for now. People who have it can find you, and your connections can see it. You can change or clear it in Edit Profile.
            </Text>

            <View style={styles.form}>
              <MonthDayYearPicker
                label="Birthday (Optional)"
                value={form.birthday || null}
                onChange={(v) => setForm((prev) => ({ ...prev, birthday: v }))}
                allowClear
              />

              <CityLocationField
                optional
                value={form.location}
                onChange={(v) => {
                  setLocationError("");
                  handleChange("location", v);
                }}
                error={locationError}
              />

              <CustomInput
                label="Organization (Optional)"
                placeholder="Company or school name"
                value={form.organization}
                onChangeText={(v) => handleChange("organization", v)}
                autoCapitalize="words"
                textContentType="organizationName"
              />

              <View style={styles.contactSection}>
                <Text style={styles.sectionTitle}>Contact Methods (Optional)</Text>
                <ContactMethodsEditor
                  rows={contactRows}
                  onChange={setContactRows}
                  addLabel="Add social media / website"
                />
              </View>
            </View>
          </ScrollView>

          <View style={[styles.bottomContainer, { paddingBottom: Math.max(insets.bottom, spacing.xl) }]}>
            <CustomButton
              title="Continue"
              onPress={handleContinue}
              loading={isSubmitting}
            />
            <CustomButton
              title="Skip for now"
              variant="text"
              onPress={handleSkip}
              disabled={isSubmitting}
              textStyle={styles.skipButtonText}
            />
          </View>
        </View>
      </ScreenWrapper>
    </LoadingState>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    padding: screenPadding,
    paddingBottom: spacing.xxxl,
  },
  stepText: {
    ...theme.typography.label,
    color: theme.colors.primaryDark,
    marginBottom: spacing.xs,
  },
  title: {
    ...theme.typography.largeTitle,
    color: theme.colors.text,
    marginBottom: spacing.sm,
  },
  description: {
    ...theme.typography.body,
    color: theme.colors.textLight,
    marginBottom: spacing.xxl,
  },
  disclosure: {
    marginBottom: spacing.sm,
  },
  form: {
    gap: spacing.lg,
  },
  contactSection: {
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: theme.fontSize.md,
    fontWeight: "500",
    color: theme.colors.text,
  },
  bottomContainer: {
    paddingHorizontal: screenPadding,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  skipButtonText: {
    color: theme.colors.textLight,
  },
});

export default OnboardingStep1;
