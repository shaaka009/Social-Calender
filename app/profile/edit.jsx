import { Image } from "expo-image";
import { useNavigation, useRouter } from "expo-router";
import React, { useEffect, useLayoutEffect, useRef, useState, useMemo } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import ContactMethodsEditor, { contactPayloadFrom, contactRowsFrom } from "../../components/ContactMethodsEditor";
import CustomInput from "../../components/CustomInput";
import HeaderTextButton from "../../components/HeaderTextButton";
import MonthDayYearPicker from '../../components/MonthDayYearPicker';
import ScreenHeader from "../../components/ScreenHeader";
import ScreenState from "../../components/ScreenState";
import ScreenWrapper from "../../components/ScreenWrapper";
import CityLocationField from "../../components/CityLocationField";
import CreateTagModal from "../../components/tags/CreateTagModal";
import TagEditModal from "../../components/tags/TagEditModal";
import { screenPadding, spacing, tagPill, useTheme } from "../../constants/theme";
import { getPersonAvatarColors, getPersonInitials } from "../../helpers/avatar";
import { appendLocalImage, pickSquareImage } from "../../helpers/localImage";
import useDiscardGuard from "../../helpers/useDiscardGuard";
import useProfile, { useUpdateProfileMutation } from "../../helpers/useProfile";
import { useTags } from "../../helpers/useTags";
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
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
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
  const [createTagOpen, setCreateTagOpen] = useState(false);
  const [tagToEdit, setTagToEdit] = useState(null);
  const { data: tags = [], isLoading: tagsLoading } = useTags();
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
    const uri = await pickSquareImage();
    if (uri) handleChange("profile_picture", uri);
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

    // null clears the saved photo; leaving the key out keeps it.
    if (form.profile_picture || !data?.profile_picture) delete payload.profile_picture;

    try {
      await updateMutation.mutateAsync(payload);
      if (hasLocalImage) {
        const fd = new FormData();
        appendLocalImage(fd, "profile_picture", form.profile_picture);
        await updateMutation.mutateAsync(fd);
      }
      Alert.alert("Success", "Profile updated successfully");
      allowLeave();
      goOnce(() => router.back());
    } catch (saveError) {
      const pictureError = saveError?.data?.profile_picture;
      const savedLocationError = saveError?.data?.location;
      const message = (Array.isArray(savedLocationError) ? savedLocationError[0] : savedLocationError)
        || (Array.isArray(pictureError) ? pictureError[0] : pictureError)
        || saveError?.message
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
        <View>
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
        {form.profile_picture ? (
          <Pressable
            onPress={() => handleChange("profile_picture", null)}
            style={styles.removePhotoButton}
            disabled={isSubmitting}
            accessibilityRole="button"
          >
            <Text style={styles.removePhotoText}>Remove Photo</Text>
          </Pressable>
        ) : null}
        </View>

        <Text style={styles.hint}>
          Anyone on Social Calendar can see your name and photo in search.
        </Text>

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
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle} accessibilityRole="header">Tags</Text>
            <Pressable
              onPress={() => setCreateTagOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Create tag"
              hitSlop={8}
              style={styles.addTagButton}
            >
              <Text style={styles.addTagText}>Add</Text>
            </Pressable>
          </View>
          <Text style={styles.hint}>Only you can see your tags.</Text>
          {tagsLoading ? (
            <Text style={styles.hint}>Loading tags…</Text>
          ) : tags.length === 0 ? (
            <Text style={styles.hint}>No tags yet.</Text>
          ) : (
            <View style={styles.tagWrap}>
              {tags.map((tag) => (
                <Pressable
                  key={tag.id}
                  onPress={() => setTagToEdit(tag)}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit tag ${tag.name}`}
                  style={[styles.tagChip, { borderColor: tag.color || theme.colors.textLight }]}
                >
                  <Text style={styles.tagChipText} numberOfLines={1}>{tag.name}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">Contact Information</Text>
          <Text style={styles.hint}>
            Only people you connect with can see your contact details, full birthday, and city. People who have your email can also use it to find you.
          </Text>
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
              Your connections see this email. Anyone on Social Calendar who has it can also find you through search or their phone contacts. Clear it to stop that. Changing it will not affect how you sign in.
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

      <CreateTagModal visible={createTagOpen} onClose={() => setCreateTagOpen(false)} />
      <TagEditModal
        visible={tagToEdit != null}
        tag={tagToEdit}
        onClose={() => setTagToEdit(null)}
      />
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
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
    backgroundColor: theme.colors.backgroundSecondary,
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
  removePhotoButton: {
    alignSelf: "center",
    minHeight: theme.hitTarget,
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
  },
  removePhotoText: {
    color: theme.colors.dangerText,
    fontSize: theme.fontSize.sm,
    fontWeight: "600",
  },
  section: {
    gap: spacing.md,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  addTagButton: {
    minHeight: theme.hitTarget,
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
  },
  addTagText: {
    color: theme.colors.primaryDark,
    fontSize: theme.fontSize.md,
    fontWeight: "600",
  },
  hint: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
  },
  tagWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  tagChip: {
    ...tagPill,
    borderWidth: 1,
    maxWidth: "100%",
  },
  tagChipText: {
    color: theme.colors.textLight,
    fontSize: theme.fontSize.sm,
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
    backgroundColor: theme.colors.elevated,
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
