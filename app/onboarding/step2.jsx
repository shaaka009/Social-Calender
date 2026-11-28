import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import React, { useRef, useState } from "react";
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
import { screenPadding, spacing, theme } from "../../constants/theme";
import useProfile, { useUpdateProfileMutation } from "../../helpers/useProfile";
import { useSubmitGuard } from "../../helpers/useSubmitGuard";

const PHOTO_SIZE = 156;

const pictureFormData = (uri) => {
  const extMatch = /\.([a-zA-Z0-9]+)(\?|$)/.exec(uri);
  const ext = extMatch ? extMatch[1].toLowerCase() : "jpg";
  const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  const fd = new FormData();
  fd.append("profile_picture", { uri, name: `profile.${ext}`, type: mime });
  return fd;
};

const OnboardingStep2 = () => {
  const insets = useSafeAreaInsets();
  const { data: profile } = useProfile();
  const updateMutation = useUpdateProfileMutation();
  const { isSubmitting, run } = useSubmitGuard();
  const [pickedPicture, setPickedPicture] = useState(null);
  const uploadedUri = useRef(null);
  const profilePicture = pickedPicture || profile?.profile_picture || null;

  const handleImagePick = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission required", "Please allow photo library access to continue.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled) {
        setPickedPicture(result.assets[0].uri);
      }
    } catch {
      Alert.alert("Error", "Failed to pick image");
    }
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
            Help your contacts recognize you with a profile picture. You can always change this later.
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

const styles = StyleSheet.create({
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
