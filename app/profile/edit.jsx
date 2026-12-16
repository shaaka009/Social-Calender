import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useNavigation, useRouter } from "expo-router";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import ContactMethodsEditor, { contactPayloadFrom, contactRowsFrom } from "../../components/ContactMethodsEditor";
import CustomInput from "../../components/CustomInput";
import HeaderTextButton from "../../components/HeaderTextButton";
import MonthDayYearPicker from '../../components/MonthDayYearPicker';
import ScreenHeader from "../../components/ScreenHeader";
import ScreenState from "../../components/ScreenState";
import ScreenWrapper from "../../components/ScreenWrapper";
import CityLocationField from "../../components/CityLocationField";
import { screenPadding, spacing, theme } from "../../constants/theme";
import { getPersonAvatarColors, getPersonInitials } from "../../helpers/avatar";
import useDiscardGuard from "../../helpers/useDiscardGuard";
import useProfile, { useUpdateProfileMutation } from "../../helpers/useProfile";
import { locationProblem } from "../../helpers/cities";
import { useOneShot, useSubmitGuard } from "../../helpers/useSubmitGuard";

const AVATAR_SIZE = 118;

const profileSnapshot = (form, contactRows) => JSON.stringify({
  first_name: form.first_name.trim(),
  last_name: form.last_name.trim(),
  birthday: form.birthday || null,
  profile_picture: form.profile_picture || null,
  location: form.location.trim(),
  contact_email: (form.contact_email || "").trim(),
  ...contactPayloadFrom(contactRows),
});

const EditProfileScreen = () => {
  const router = useRouter();
  const { data, isLoading, isError, error, refetch } = useProfile();
  const updateMutation = useUpdateProfileMutation();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();

  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    birthday: null,
    profile_picture: null,
    location: "",
    contact_email: "",
  });
  const avatarColors = getPersonAvatarColors({
    id: data?.id,
    email: data?.login_email || data?.email,
    first_name: form.first_name,
    last_name: form.last_name,
  });
  const initials = getPersonInitials({
    first_name: form.first_name,
    last_name: form.last_name,
  });

  const [contactRows, setContactRows] = useState(() => contactRowsFrom("", []));
  const [showContactEmailInfo, setShowContactEmailInfo] = useState(false);
  const [locationError, setLocationError] = useState("");
  const initialLocation = useRef("");

  const [initialSnapshot, setInitialSnapshot] = useState(null);

  // Populate once so background refetches don't wipe in-progress edits.
  const initialized = useRef(false);
  useEffect(() => {
    if (!data || initialized.current) return;
    initialized.current = true;
    const initialForm = {
      first_name: data.first_name || "",
      last_name: data.last_name || "",
      birthday: data.birthday || null,
      profile_picture: data.profile_picture || null,
      location: data.location || "",
      contact_email: data.contact_email || "",
    };
    initialLocation.current = data.location || "";
    const initialRows = contactRowsFrom(data.phone, data.extra_contacts);
    setForm(initialForm);
    setContactRows(initialRows);
    setInitialSnapshot(profileSnapshot(initialForm, initialRows));
  }, [data]);

  const isDirty = initialSnapshot !== null && profileSnapshot(form, contactRows) !== initialSnapshot;
  const { allowLeave } = useDiscardGuard(isDirty && !isSubmitting);
  const goBack = () => {
    if (isSubmitting) return;
    if (isDirty) router.back();
    else goOnce(() => router.back());
  };

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleImagePick = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission required", "Please allow photo library access to choose a profile photo.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled) {
        handleChange("profile_picture", result.assets[0].uri);
      }
    } catch {
      Alert.alert("Error", "Failed to pick image");
    }
  };

  const handleSave = () => run(async () => {
    const problem = locationProblem(form.location, initialLocation.current);
    if (problem) {
      setLocationError(problem);
      return;
    }
    setLocationError("");
    const payload = { ...form, ...contactPayloadFrom(contactRows) };

    const hasLocalImage =
      typeof form.profile_picture === "string" &&
      (form.profile_picture.startsWith("file://") ||
        form.profile_picture.startsWith("content://"));

    let requestPayload = payload;
    if (hasLocalImage) {
      const fd = new FormData();
      Object.entries(payload).forEach(([key, value]) => {
        if (key === "profile_picture") return;
        if (key === "birthday" && value === null) {
          fd.append(key, "");
          return;
        }
        if (value === undefined || value === null) return;
        if (typeof value === "object") {
          fd.append(key, JSON.stringify(value));
        } else {
          fd.append(key, String(value));
        }
      });
      const uri = form.profile_picture;
      const extMatch = /\.([a-zA-Z0-9]+)(\?|$)/.exec(uri);
      const ext = extMatch ? extMatch[1].toLowerCase() : "jpg";
      const mime =
        ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
      fd.append("profile_picture", {
        uri,
        name: `profile.${ext}`,
        type: mime,
      });
      requestPayload = fd;
    } else {
      delete payload.profile_picture;
    }

    try {
      await updateMutation.mutateAsync(requestPayload);
      Alert.alert("Success", "Profile updated successfully");
      allowLeave();
      goOnce(() => router.back());
    } catch (saveError) {
      const pictureError = saveError?.data?.profile_picture;
      const savedLocationError = saveError?.data?.location;
      const message = (Array.isArray(savedLocationError) ? savedLocationError[0] : savedLocationError)
        || (Array.isArray(pictureError) ? pictureError[0] : pictureError)
        || "Failed to update profile";
      if (savedLocationError) setLocationError(Array.isArray(savedLocationError) ? savedLocationError[0] : savedLocationError);
      Alert.alert("Error", message);
    }
  });

  if (isLoading) return <ScreenState loading title="Edit Profile" />;
  if (!data) {
    return <ScreenState error={isError ? error : null} onRetry={refetch} title="Edit Profile" />;
  }

  return (
    <ScreenWrapper bg={theme.colors.background} keyboardAvoiding={false}>
      <ScreenHeader
        title="Edit Profile"
        onBack={goBack}
        right={<HeaderTextButton title="Save" onPress={handleSave} loading={isSubmitting} />}
      />

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        <Pressable
          onPress={handleImagePick}
          style={styles.imageContainer}
          accessibilityRole="button"
          accessibilityLabel="Change profile photo"
        >
          {form.profile_picture ? (
            <Image
              source={{ uri: form.profile_picture }}
              style={styles.profileImage}
              contentFit="cover"
            />
          ) : (
            <View style={[styles.placeholderImage, { backgroundColor: avatarColors.bg }]}>
              <Text
                style={[styles.placeholderText, { color: avatarColors.fg }]}
                maxFontSizeMultiplier={1.3}
                adjustsFontSizeToFit
                numberOfLines={1}
              >
                {initials}
              </Text>
            </View>
          )}
          <Text style={styles.changePhotoText}>Change Photo</Text>
        </Pressable>

        <View style={styles.rowInputs}>
          <View style={styles.flex}>
            <CustomInput
              label="First Name"
              value={form.first_name}
              onChangeText={(v)=>handleChange("first_name", v)}
              autoCapitalize="words"
              textContentType="givenName"
              autoComplete="name-given"
            />
          </View>
          <View style={styles.flex}>
            <CustomInput
              label="Last Name"
              value={form.last_name}
              onChangeText={(v)=>handleChange("last_name", v)}
              autoCapitalize="words"
              textContentType="familyName"
              autoComplete="name-family"
            />
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">Contact Information</Text>
          <ContactMethodsEditor
            rows={contactRows}
            onChange={setContactRows}
            addLabel="Add another contact method"
            fixedRows={[
              {
                key: "contact_email",
                type: "Email",
                value: form.contact_email || "",
                onChangeValue: (text) => handleChange("contact_email", text),
                keyboardType: "email-address",
                onInfo: () => setShowContactEmailInfo(true),
                infoLabel: "About contact email",
              },
            ]}
          />
        </View>

        <MonthDayYearPicker
          label="Birthday"
          value={form.birthday || null}
          onChange={(v) => setForm((prev) => ({ ...prev, birthday: v }))}
          allowClear
        />

        <CityLocationField
          value={form.location}
          onChange={(v) => {
            setLocationError("");
            handleChange("location", v);
          }}
          error={locationError}
        />
      </ScrollView>

      <Modal
        visible={showContactEmailInfo}
        transparent
        animationType="fade"
        onRequestClose={() => setShowContactEmailInfo(false)}
      >
        <View style={styles.modalOverlay} accessibilityViewIsModal>
          <Pressable
            style={StyleSheet.absoluteFillObject}
            onPress={() => setShowContactEmailInfo(false)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
          />
          <View style={styles.modalCard} accessibilityRole="summary">
            <Text style={styles.modalTitle} accessibilityRole="header">Contact email</Text>
            <Text style={styles.modalBody}>
              This is the email your contacts see, not your sign-in email. Changing it will not affect how you sign in.
            </Text>
            <Pressable
              style={styles.modalCloseButton}
              onPress={() => setShowContactEmailInfo(false)}
              accessibilityRole="button"
              accessibilityLabel="Got it"
            >
              <Text style={styles.modalCloseText} accessible={false}>Got it</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    padding: screenPadding,
    gap: spacing.xl,
    backgroundColor: theme.colors.background,
    paddingBottom: spacing.huge,
  },
  imageContainer: {
    alignItems: "center",
    alignSelf: "center",
  },
  profileImage: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
  },
  placeholderImage: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  placeholderText: {
    fontSize: 46,
    fontWeight: "bold",
  },
  changePhotoText: {
    marginTop: spacing.sm,
    paddingVertical: spacing.xs,
    color: theme.colors.primaryDark,
    fontSize: theme.fontSize.sm,
    fontWeight: "600",
  },
  section: {
    gap: spacing.md,
  },
  rowInputs: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  sectionTitle: {
    ...theme.typography.subheading,
    color: theme.colors.text,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: theme.colors.overlay,
    justifyContent: "center",
    padding: spacing.xxl,
  },
  modalCard: {
    backgroundColor: theme.colors.background,
    borderRadius: theme.radius.lg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  modalTitle: {
    ...theme.typography.heading,
    color: theme.colors.text,
  },
  modalBody: {
    ...theme.typography.callout,
    color: theme.colors.textLight,
  },
  modalCloseButton: {
    alignSelf: "flex-end",
    minHeight: theme.hitTarget,
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
  },
  modalCloseText: {
    color: theme.colors.primaryDark,
    fontSize: theme.fontSize.md,
    fontWeight: "600",
  },
});

EditProfileScreen.options = {
  headerShown: false,
};

export default EditProfileScreen;
