import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import React, { useRef, useState, useMemo } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import CustomButton from "../../components/CustomButton";
import ScreenWrapper from "../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../constants/theme";
import { appendLocalImage, pickSquareImage } from "../../helpers/localImage";
import useProfile, { useUpdateProfileMutation } from "../../helpers/useProfile";
import { useSubmitGuard } from "../../helpers/useSubmitGuard";

const PHOTO_SIZE = 156;

const pictureFormData = (uri) => {
  const fd = new FormData();
  appendLocalImage(fd, "profile_picture", uri);
  return fd;
};

const OnboardingStep2 = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { data: profile } = useProfile();
  const updateMutation = useUpdateProfileMutation();
  const { isSubmitting, run } = useSubmitGuard();
  const [pickedPicture, setPickedPicture] = useState(null);
  const uploadedUri = useRef(null);
  const profilePicture = pickedPicture || profile?.profile_picture || null;

  const handleImagePick = async () => {
    const uri = await pickSquareImage();
    if (uri) setPickedPicture(uri);
  };

  const handleContinue = () => run(async () => {
    if (pickedPicture && pickedPicture !== uploadedUri.current) {
      try {
        await updateMutation.mutateAsync(pictureFormData(pickedPicture));
        uploadedUri.current = pickedPicture;
      } catch (err) {
        const pictureError = err?.data?.profile_picture;
        Alert.alert(
          "Couldn't upload your photo",
          (Array.isArray(pictureError) ? pictureError[0] : pictureError)
            || err?.message
            || "Something went wrong. Please try again.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Retry", onPress: handleContinue },
          ]
        );
        return;
      }
    }
    router.push("/onboarding/step3");
  });

  const handleSkip = () => {
    router.push("/onboarding/step3");
  };

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={styles.stepText}>Step 2 of 3</Text>
          <Text style={styles.title} accessibilityRole="header">Add a Profile Picture</Text>
          <Text style={styles.description}>
            Anyone on Social Calendar can see your name and photo when they search for you. You can always change this later.
          </Text>

          <Pressable
            onPress={handleImagePick}
            style={styles.imageContainer}
            disabled={isSubmitting}
            accessibilityRole="button"
            accessibilityLabel={profilePicture ? "Change profile photo" : "Upload profile photo"}
          >
            {profilePicture ? (
              <Image
                source={{ uri: profilePicture }}
                style={styles.profileImage}
                contentFit="cover"
              />
            ) : (
              <View style={styles.placeholderImage}>
                <Ionicons name="camera-outline" size={40} color={theme.colors.textLight} />
                <Text style={styles.placeholderText}>Tap to upload</Text>
              </View>
            )}
          </Pressable>

          {profilePicture && (
            <Pressable
              onPress={handleImagePick}
              style={styles.changePhotoButton}
              disabled={isSubmitting}
              accessibilityRole="button"
            >
              <Text style={styles.changePhotoText}>Change Photo</Text>
            </Pressable>
          )}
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
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: screenPadding,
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
    marginBottom: spacing.xxxl,
    textAlign: "center",
    paddingHorizontal: spacing.xl,
  },
  imageContainer: {
    alignItems: "center",
    marginBottom: spacing.md,
  },
  profileImage: {
    width: PHOTO_SIZE,
    height: PHOTO_SIZE,
    borderRadius: PHOTO_SIZE / 2,
  },
  placeholderImage: {
    width: PHOTO_SIZE,
    height: PHOTO_SIZE,
    borderRadius: PHOTO_SIZE / 2,
    backgroundColor: theme.colors.backgroundSecondary,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderWidth: 2,
    borderColor: theme.colors.border,
    borderStyle: "dashed",
  },
  placeholderText: {
    color: theme.colors.textLight,
    fontSize: theme.fontSize.sm,
  },
  changePhotoButton: {
    minHeight: theme.hitTarget,
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
  },
  changePhotoText: {
    color: theme.colors.primaryDark,
    fontSize: theme.fontSize.md,
    fontWeight: "600",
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

export default OnboardingStep2;
