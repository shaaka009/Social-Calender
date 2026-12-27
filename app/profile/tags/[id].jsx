import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import CustomButton from "../../../components/CustomButton";
import { textInputKeyboardProps } from "../../../components/KeyboardDoneAccessory";
import ScreenHeader from "../../../components/ScreenHeader";
import TagFormFields from "../../../components/tags/TagFormFields";
import ScreenState from "../../../components/ScreenState";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { TAG_COLOR_OPTIONS } from "../../../constants/tagColors";
import { screenPadding, spacing, useTheme } from "../../../constants/theme";
import { ENDPOINTS, apiFetch } from "../../../helpers/api";
import { getPersonAvatarColors, getPersonInitials } from "../../../helpers/avatar";
import { confirmDestructive } from "../../../helpers/confirm";
import useContacts from "../../../helpers/useContacts";
import useDiscardGuard from "../../../helpers/useDiscardGuard";
import { useOneShot, useSubmitGuard } from "../../../helpers/useSubmitGuard";
import { useDeleteTag, useTags, useUpdateTag } from "../../../helpers/useTags";

const contactName = (contact) => {
  const person = contact.target || {};
  return contact.nickname || `${person.first_name || ""} ${person.last_name || ""}`.trim() || "Unnamed";
};

const hasTag = (contact, name) => (contact.tags || []).includes(name);

const CONTACT_TILE = spacing.sm * 2 + 36 + StyleSheet.hairlineWidth;
const CONTACT_LIST_HEIGHT = CONTACT_TILE * 7.5;

const EditTagScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const tagId = useMemo(() => {
    const raw = Array.isArray(id) ? id[0] : id;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }, [id]);

  const { data: tags = [], isLoading, isError, error, refetch } = useTags();
  const {
    data: contacts = [],
    isLoading: contactsLoading,
    isError: contactsError,
  } = useContacts();
  const queryClient = useQueryClient();
  const tag = useMemo(
    () => tags.find((t) => Number(t.id) === tagId),
    [tags, tagId]
  );

  const [name, setName] = useState("");
  const [color, setColor] = useState(TAG_COLOR_OPTIONS[0]);
  const [memberDraft, setMemberDraft] = useState(null);
  const [contactQuery, setContactQuery] = useState("");
  const updateMutation = useUpdateTag();
  const deleteMutation = useDeleteTag();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();

  const acceptedContacts = useMemo(() => (
    contacts
      .filter((contact) => contact.status === "accepted")
      .slice()
      .sort((a, b) => contactName(a).localeCompare(contactName(b)))
  ), [contacts]);

  useEffect(() => {
    if (tag) {
      setName(tag.name || "");
      setColor(tag.color || TAG_COLOR_OPTIONS[0]);
    }
  }, [tag]);

  const initialMemberIds = useMemo(() => {
    if (!tag || contactsLoading || contactsError) return null;
    return acceptedContacts
      .filter((contact) => hasTag(contact, tag.name))
      .map((contact) => contact.id);
  }, [tag, contactsLoading, contactsError, acceptedContacts]);

  const memberIds = memberDraft?.tagId === tagId ? memberDraft.ids : initialMemberIds;

  const listedContacts = useMemo(() => {
    const selected = new Set(memberIds || []);
    const query = contactQuery.trim().toLowerCase();
    return acceptedContacts
      .filter((contact) => !query || contactName(contact).toLowerCase().includes(query))
      .sort((a, b) => Number(!selected.has(a.id)) - Number(!selected.has(b.id)));
  }, [acceptedContacts, memberIds, contactQuery]);

  const membersDirty = useMemo(() => {
    if (!memberIds || !initialMemberIds) return false;
    if (initialMemberIds.length !== memberIds.length) return true;
    const selected = new Set(memberIds);
    return initialMemberIds.some((id) => !selected.has(id));
  }, [memberIds, initialMemberIds]);

  const busy = updateMutation.isPending || deleteMutation.isPending || isSubmitting;
  const isDirty = Boolean(tag) && (
    name.trim() !== (tag.name || "").trim()
    || color !== (tag.color || TAG_COLOR_OPTIONS[0])
    || membersDirty
  );
  const { allowLeave } = useDiscardGuard(isDirty && !busy);

  const toggleMember = (id) => {
    if (!memberIds || tagId == null) return;
    const ids = memberIds.includes(id)
      ? memberIds.filter((item) => item !== id)
      : [...memberIds, id];
    setMemberDraft({ tagId, ids });
  };

  const handleSave = () => run(async () => {
    if (!tagId || !name.trim() || !tag) return;
    const nextName = name.trim();
    const prevName = tag.name || "";
    const selected = memberIds ? new Set(memberIds) : null;
    const contactPatches = !selected ? [] : acceptedContacts
      .filter((contact) => hasTag(contact, prevName) !== selected.has(contact.id))
      .map((contact) => {
        const tagsForContact = (contact.tags || []).filter((item) => item !== prevName && item !== nextName);
        if (selected.has(contact.id)) tagsForContact.push(nextName);
        return apiFetch(`${ENDPOINTS.CONNECTIONS}${contact.id}/`, {
          method: "PATCH",
          body: JSON.stringify({ tags: tagsForContact }),
        });
      });
    let partialSave = false;
    try {
      await updateMutation.mutateAsync({
        id: tagId,
        name: nextName,
        color,
      });
      if (contactPatches.length) {
        const results = await Promise.allSettled(contactPatches);
        partialSave = results.some((result) => result.status === "rejected");
      }
      if (partialSave) {
        Alert.alert(
          "Partially saved",
          "The tag was updated, but some contacts could not be updated. Try saving again."
        );
      } else {
        allowLeave();
        goOnce(() => router.back());
      }
    } catch (e) {
      const detail = e?.data?.name?.[0] || e?.data?.detail || e?.message || "Could not save tag.";
      Alert.alert("Could not save", typeof detail === "string" ? detail : "Invalid request.");
    } finally {
      if (contactPatches.length) {
        queryClient.invalidateQueries({ queryKey: ["connections"] });
        queryClient.invalidateQueries({ queryKey: ["connection"] });
      }
    }
  });

  const handleDelete = async () => {
    if (!tagId) return;
    const confirmed = await confirmDestructive({
      title: `Delete ${tag?.name || name || "this tag"}?`,
      message: "This can't be undone. The tag will be removed from all contacts and events.",
      confirmLabel: "Delete",
    });
    if (!confirmed) return;
    run(async () => {
      try {
        await deleteMutation.mutateAsync(tagId);
        allowLeave();
        goOnce(() => router.back());
      } catch (err) {
        Alert.alert("Could not delete", err?.message || "Something went wrong.");
      }
    });
  };

  if (!tagId) return <ScreenState message="Invalid tag." />;
  if (isLoading) return <ScreenState loading />;
  if (isError && tags.length === 0) return <ScreenState error={error} onRetry={refetch} />;
  if (!tag) return <ScreenState message="This tag no longer exists." />;

  return (
    <ScreenWrapper keyboardAvoiding={false}>
      <ScreenHeader title="Edit tag" onBack={() => {
          if (busy) return;
          if (isDirty) router.back();
          else goOnce(() => router.back());
        }} />

      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        <Text style={styles.subtitle}>
          Changes apply everywhere this tag is used—for contacts and events.
        </Text>
        <TagFormFields
          name={name}
          color={color}
          onChangeName={setName}
          onSelectColor={setColor}
          colorOptions={TAG_COLOR_OPTIONS}
        />

        <Text style={styles.sectionTitle}>Contacts</Text>
        {contactsLoading || (memberIds === null && !contactsError) ? (
          <Text style={styles.sectionHint}>Loading contacts…</Text>
        ) : contactsError ? (
          <Text style={styles.sectionHint}>Could not load contacts.</Text>
        ) : acceptedContacts.length === 0 ? (
          <Text style={styles.sectionHint}>No contacts yet.</Text>
        ) : (
          <>
            <TextInput
              style={styles.search}
              placeholder="Search contacts"
              placeholderTextColor={theme.colors.placeholder}
              accessibilityLabel="Search contacts"
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
              value={contactQuery}
              onChangeText={setContactQuery}
              {...textInputKeyboardProps({ returnKeyType: "search" })}
            />
            <ScrollView
              style={styles.contactList}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
            >
            {listedContacts.length === 0 ? (
              <Text style={styles.sectionHint}>No matches.</Text>
            ) : null}
            {listedContacts.map((contact) => {
            const person = contact.target || {};
            const selected = memberIds.includes(contact.id);
            const label = contactName(contact);
            const avatarColors = getPersonAvatarColors(person);
            return (
              <Pressable
                key={contact.id}
                style={({ pressed }) => [styles.contactRow, pressed && styles.pressed]}
                onPress={() => toggleMember(contact.id)}
                disabled={busy}
                accessibilityRole="checkbox"
                accessibilityLabel={label}
                accessibilityState={{ checked: selected, disabled: busy }}
              >
                <View style={[styles.avatar, !person.profile_picture_url && { backgroundColor: avatarColors.bg }]}>
                  {person.profile_picture_url ? (
                    <Image source={{ uri: person.profile_picture_url }} style={styles.avatarImage} contentFit="cover" />
                  ) : (
                    <Text style={[styles.avatarText, { color: avatarColors.fg }]} maxFontSizeMultiplier={1.3}>
                      {getPersonInitials(person)}
                    </Text>
                  )}
                </View>
                <Text style={styles.contactName} numberOfLines={1}>{label}</Text>
                {selected ? (
                  <View style={styles.check}>
                    <Ionicons name="checkmark" size={24} color={theme.colors.primaryDark} />
                    <Ionicons name="checkmark" size={24} color={theme.colors.primaryDark} style={styles.checkBold} />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
            </ScrollView>
          </>
        )}

        <CustomButton
          title="Save changes"
          style={styles.primaryBtn}
          onPress={handleSave}
          disabled={busy || !name.trim()}
          loading={updateMutation.isPending}
        />

        <CustomButton
          title="Delete tag"
          variant="text"
          style={styles.deleteBtn}
          textStyle={styles.deleteText}
          onPress={handleDelete}
          disabled={busy}
          loading={deleteMutation.isPending}
        />
      </ScrollView>
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  fill: {
    flex: 1,
  },
  scroll: {
    paddingHorizontal: screenPadding,
    paddingTop: spacing.sm,
    paddingBottom: spacing.huge,
  },
  subtitle: {
    ...theme.typography.callout,
    color: theme.colors.textLight,
    marginBottom: spacing.lg,
  },
  sectionTitle: {
    ...theme.typography.subheading,
    color: theme.colors.text,
    marginTop: spacing.xxl,
  },
  sectionHint: {
    ...theme.typography.callout,
    color: theme.colors.textLight,
    marginTop: spacing.xs,
  },
  search: {
    marginTop: spacing.sm,
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.xs,
    minHeight: theme.hitTarget,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
  },
  contactList: {
    height: CONTACT_LIST_HEIGHT,
    marginTop: spacing.sm,
  },
  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    height: CONTACT_TILE,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  pressed: {
    opacity: 0.6,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImage: {
    width: 36,
    height: 36,
  },
  avatarText: {
    ...theme.typography.label,
  },
  contactName: {
    ...theme.typography.body,
    color: theme.colors.text,
    flex: 1,
  },
  check: {
    width: 24,
    height: 24,
  },
  checkBold: {
    position: "absolute",
    left: 0.7,
  },
  primaryBtn: {
    marginTop: spacing.xxl,
  },
  deleteBtn: {
    marginTop: spacing.lg,
  },
  deleteText: {
    color: theme.colors.dangerText,
  },
});

export default EditTagScreen;
