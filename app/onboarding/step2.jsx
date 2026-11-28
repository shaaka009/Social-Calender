import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, router } from "expo-router";
import React, { useState } from "react";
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
import LoadingState from "../../components/LoadingState";
import ScreenWrapper from "../../components/ScreenWrapper";
import { screenPadding, spacing, theme } from "../../constants/theme";
import useLoading from "../../helpers/useLoading";

const PHOTO_SIZE = 156;

const OnboardingStep2 = () => {
  const { isLoading, withLoading } = useLoading();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const [profilePicture, setProfilePicture] = useState(null);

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
        setProfilePicture(result.assets[0].uri);
      }
    } catch {
      Alert.alert("Error", "Failed to pick image");
    }
  };

  const handleContinue = () => {
    withLoading(async () => {
      try {
        router.push({
          pathname: "/onboarding/step3",
          params: {
            ...params,
            profile_picture: profilePicture || "",
          },
        });
      } catch {
        Alert.alert("Error", "Failed to proceed to next step");
      }
    });
  };

  const handleSkip = () => {
    router.push({
      pathname: "/onboarding/step3",
      params,
    });
  };

  return (
    <LoadingState isLoading={isLoading} subtle={true}>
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
              <Pressable onPress={handleImagePick} style={styles.changePhotoButton} accessibilityRole="button">
                <Text style={styles.changePhotoText}>Change Photo</Text>
              </Pressable>
            )}
          </ScrollView>

          <View style={[styles.bottomContainer, { paddingBottom: Math.max(insets.bottom, spacing.xl) }]}>
            <CustomButton
              title="Continue"
              onPress={handleContinue}
              disabled={isLoading}
            />
            <CustomButton
              title="Skip for now"
              variant="text"
              onPress={handleSkip}
              textStyle={styles.skipButtonText}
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
