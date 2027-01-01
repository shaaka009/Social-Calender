import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Toast from 'react-native-root-toast';
import { contactPayloadFrom, contactRowsFrom } from '../../components/ContactMethodsEditor';
import CustomButton from '../../components/CustomButton';
import CustomInput from '../../components/CustomInput';
import EmptyState from '../../components/EmptyState';
import HeaderTextButton from '../../components/HeaderTextButton';
import ScreenHeader from '../../components/ScreenHeader';
import ScreenWrapper from '../../components/ScreenWrapper';
import ContactFormFields, { isLocalImage } from '../../components/contacts/ContactFormFields';
import { screenPadding, spacing, useTheme } from '../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../helpers/api';
import { appendLocalImage, resizeGalleryImage } from '../../helpers/localImage';
import { getPersonAvatarColors, getPersonInitials } from '../../helpers/avatar';
import { manualFieldsFromAppleContact, savedContactSharesEmailOrPhone } from '../../helpers/appleContactImport';
import { getContactPermission, pickAppleContact, readContactEmails, requestContactPermission } from '../../helpers/phoneContacts';
import useContacts from '../../helpers/useContacts';
import useDiscardGuard from '../../helpers/useDiscardGuard';
import { useOneShot, useSubmitGuard } from '../../helpers/useSubmitGuard';

const MIN_SEARCH_LENGTH = 3;
const AVATAR_SIZE = 40;

const TABS = [
  { key: 'search', label: 'Find on Social Calendar' },
  { key: 'manual', label: 'Add Manually' },
];

const EMPTY_FORM = {
  first_name: '',
  last_name: '',
  nickname: '',
  organization: '',
  email: '',
  birthday: null,
  notes: '',
  profile_picture: null,
};
const EMPTY_CONTACT_PAYLOAD = JSON.stringify(contactPayloadFrom([]));

const showSuccessToast = (message, theme) => {
  Toast.show(message, {
    duration: Toast.durations.LONG,
    position: Toast.positions.BOTTOM,
    backgroundColor: theme.colors.success,
    shadow: true,
    animation: true,
    hideOnPress: true,
    delay: 0,
  });
};

const AddContactScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('search');
  const showManualForm = activeTab === 'manual';

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);

    return () => clearTimeout(timeoutId);
  }, [searchQuery]);

  const normalizedSearchQuery = useMemo(() => debouncedSearchQuery.trim(), [debouncedSearchQuery]);

  const queryClient = useQueryClient();
  const {
    data: searchResults = [],
    isLoading: isSearching,
    isError: isSearchError,
    isPlaceholderData: isShowingPreviousResults,
    refetch: refetchSearch,
  } = useQuery({
    queryKey: ['userSearch', normalizedSearchQuery],
    queryFn: () => apiFetch(`${ENDPOINTS.USER_SEARCH}?q=${encodeURIComponent(normalizedSearchQuery)}`),
    enabled: normalizedSearchQuery.length >= MIN_SEARCH_LENGTH,
    placeholderData: keepPreviousData
  });

  const [sentPersonIds, setSentPersonIds] = useState(() => new Set());
  const [contactAccess, setContactAccess] = useState(Platform.OS === 'web' ? 'unavailable' : 'unknown');

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    let cancelled = false;
    getContactPermission()
      .then((permission) => {
        if (!cancelled) setContactAccess(permission.granted ? 'granted' : 'prompt');
      })
      .catch(() => {
        if (!cancelled) setContactAccess('prompt');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const {
    data: contactSuggestions = [],
    isLoading: isMatchingContacts,
    isError: isMatchError,
    refetch: refetchMatches,
  } = useQuery({
    queryKey: ['contactSuggestions'],
    enabled: contactAccess === 'granted',
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async () => {
      const emails = await readContactEmails();
      if (!emails.length) return [];
      return apiFetch(ENDPOINTS.USER_MATCH, {
        method: 'POST',
        body: JSON.stringify({ emails }),
      });
    },
  });
  const [form, setForm] = useState(EMPTY_FORM);
  const [contactRows, setContactRows] = useState(() => contactRowsFrom('', []));
  const [selectedTags, setSelectedTags] = useState([]);
  const [importedFromApple, setImportedFromApple] = useState(false);
  const {
    data: savedContacts = [],
    isError: savedContactsError,
    isLoading: savedContactsLoading,
  } = useContacts({
    enabled: importedFromApple,
  });

  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();

  // Only the manual form counts; a typed search query isn't worth a prompt.
  const isDirty = selectedTags.length > 0
    || Object.keys(EMPTY_FORM).some((key) => form[key] !== EMPTY_FORM[key])
    || EMPTY_CONTACT_PAYLOAD !== JSON.stringify(contactPayloadFrom(contactRows));
  const { allowLeave } = useDiscardGuard(isDirty && !isSubmitting);
  const handleChange = (key, value) => {
    setForm(prev => ({ ...prev, [key]: value }));
  };

  const toggleTag = (name) => {
    setSelectedTags(prev => (prev.includes(name) ? prev.filter(t => t !== name) : [...prev, name]));
  };

  const handleTagCreated = (tag) => {
    setSelectedTags(prev => (prev.includes(tag.name) ? prev : [...prev, tag.name]));
  };

  const handleAddContact = useCallback((personId) => run(async () => {
    const id = Number(personId);
    if (personId == null || Number.isNaN(id) || id <= 0) {
      Alert.alert('Error', 'Could not resolve this user. Pull to refresh or update the app.');
      return;
    }
    try {
      await apiFetch(ENDPOINTS.CONNECTIONS, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_person_id: id }),
      });
      setSentPersonIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ['connections'] });
      queryClient.invalidateQueries({ queryKey: ['userSearch'] });
      queryClient.invalidateQueries({ queryKey: ['contactSuggestions'] });
      showSuccessToast('Request sent', theme);
    } catch (err) {
      Alert.alert(
        'Error',
        err.data?.message || (err.data && typeof err.data === 'object'
          ? Object.values(err.data).flat().join('\n')
          : err.message || 'Failed to add contact')
      );
    }
  }), [queryClient, run, theme]);

  const handleImportAppleContact = async () => {
    try {
      const permission = await requestContactPermission();
      setContactAccess(permission.granted ? 'granted' : 'denied');
      if (!permission.granted) {
        Alert.alert('Contacts access needed', 'Allow contacts access to import a person from Apple Contacts.');
        return;
      }
      const details = await pickAppleContact();
      if (!details) return;
      const fields = manualFieldsFromAppleContact(details);
      let profilePicture = null;
      if (fields.image) {
        try {
          profilePicture = await resizeGalleryImage(fields.image);
        } catch {
          profilePicture = null;
        }
      }
      setForm({
        ...EMPTY_FORM,
        first_name: fields.first_name,
        last_name: fields.last_name,
        organization: fields.organization,
        email: fields.email,
        birthday: fields.birthday,
        notes: fields.notes,
        profile_picture: profilePicture,
      });
      setContactRows(contactRowsFrom(fields.phone, fields.extra_contacts));
      setImportedFromApple(true);
    } catch {
      Alert.alert('Error', 'Could not import that contact.');
    }
  };

  const confirmDuplicateImport = () => new Promise((resolve) => {
    Alert.alert(
      'Already a contact?',
      'A saved contact already has this email or phone. Add this person anyway?',
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Add anyway', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });

  const handleManualSubmit = () => run(async () => {
    if (!form.first_name.trim()) {
      Alert.alert('Error', 'First name is required');
      return;
    }

    if (importedFromApple) {
      if (savedContactsLoading) {
        Alert.alert('Checking saved contacts', 'Try Save again in a moment.');
        return;
      }
      const payload = contactPayloadFrom(contactRows);
      const incoming = { email: form.email, phone: payload.phone, extra_contacts: payload.extra_contacts };
      if (savedContactsError) {
        const proceed = await new Promise((resolve) => {
          Alert.alert(
            'Could not check saved contacts',
            'Add this person anyway?',
            [
              { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
              { text: 'Add anyway', onPress: () => resolve(true) },
            ],
            { cancelable: true, onDismiss: () => resolve(false) },
          );
        });
        if (!proceed) return;
      } else if (savedContactSharesEmailOrPhone(savedContacts, incoming)) {
        if (!(await confirmDuplicateImport())) return;
      }
    }

    try {
      const payload = { ...form, ...contactPayloadFrom(contactRows) };
      const hasLocalImage = isLocalImage(form.profile_picture);
      if (!payload.nickname.trim()) delete payload.nickname;
      if (!payload.organization.trim()) delete payload.organization;
      if (selectedTags.length) payload.tags = selectedTags;
      if (!payload.birthday) delete payload.birthday;

      let body = null;
      if (hasLocalImage) {
        const fd = new FormData();
        Object.entries(payload).forEach(([key, value]) => {
          if (key === 'profile_picture') return;
          if (key === 'birthday' && (value === null || value === undefined)) {
            fd.append(key, '');
            return;
          }
          if (value === undefined || value === null) return;
          if (key === 'tags' && Array.isArray(value)) {
            if (value.length) {
              value.forEach(tag => fd.append('tags', tag));
            } else {
              fd.append('tags', JSON.stringify([]));
            }
            return;
          }
          if (typeof value === 'object') {
            fd.append(key, JSON.stringify(value));
          } else {
            fd.append(key, value.toString());
          }
        });
        appendLocalImage(fd, 'profile_picture', form.profile_picture);
        body = fd;
      } else {
        delete payload.profile_picture;
        body = JSON.stringify(payload);
      }

      await apiFetch(ENDPOINTS.CONNECTIONS, {
        method: 'POST',
        body,
      });
      // Birthdays show up as virtual events on the dashboard/calendar.
      queryClient.invalidateQueries({ queryKey: ['connections'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      showSuccessToast('Contact added', theme);
      allowLeave();
      goOnce(() => router.back());
    } catch (err) {
      const pictureError = err?.data?.profile_picture;
      Alert.alert(
        'Error',
        (Array.isArray(pictureError) ? pictureError[0] : pictureError) || err.message || 'Failed to save contact'
      );
    }
  });

  const renderUserCard = (user) => {
    const serverStatus = user.connection_status?.status;
    const status = sentPersonIds.has(Number(user.person_id)) && serverStatus !== 'accepted'
      ? 'pending'
      : serverStatus;
    const name = `${user.first_name || ''} ${user.last_name || ''}`.trim();
    const avatarColors = getPersonAvatarColors(user);
    return (
      <View key={user.id} style={styles.userCard}>
        <View style={styles.userIdentity}>
          {user.profile_picture_url ? (
            <Image
              source={{ uri: user.profile_picture_url }}
              style={styles.avatar}
              contentFit="cover"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            />
          ) : (
            <View
              style={[styles.avatar, { backgroundColor: avatarColors.bg }]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <Text style={[styles.avatarText, { color: avatarColors.fg }]} maxFontSizeMultiplier={1.3}>
                {getPersonInitials(user)}
              </Text>
            </View>
          )}
          <Text style={styles.userName} numberOfLines={1}>{name}</Text>
        </View>

        {(status === 'none' || status === 'declined') && (
          <CustomButton
            title="Add"
            icon="person-add-outline"
            onPress={() => handleAddContact(user.person_id)}
            disabled={isSubmitting}
            style={styles.addButton}
          />
        )}
        {status === 'pending' && <Text style={styles.statusText}>Request sent</Text>}
        {status === 'accepted' && <Text style={styles.statusText}>Already a contact</Text>}
      </View>
    );
  };

  const handleFindFromContacts = async () => {
    try {
      const permission = await requestContactPermission();
      setContactAccess(permission.granted ? 'granted' : 'denied');
    } catch {
      setContactAccess('denied');
    }
  };

  const renderContactSuggestions = () => {
    if (contactAccess === 'unavailable' || contactAccess === 'unknown') {
      return (
        <EmptyState
          icon="search-outline"
          message="Type at least 3 characters of a name, or their exact contact email."
        />
      );
    }

    if (contactAccess === 'prompt') {
      return (
        <EmptyState
          icon="people-outline"
          title="Find people you know"
          message="Allow contacts access to see who from your address book is already on Social Calendar."
          actionLabel="Find from contacts"
          onAction={handleFindFromContacts}
        />
      );
    }

    if (contactAccess === 'denied') {
      return (
        <EmptyState
          icon="search-outline"
          message="Type at least 3 characters of a name, or their exact contact email. Contacts access is off, so suggestions from your address book are unavailable."
        />
      );
    }

    if (isMatchingContacts) {
      return (
        <View style={styles.loading}>
          <ActivityIndicator color={theme.colors.primaryDark} accessibilityLabel="Matching contacts" />
        </View>
      );
    }

    if (isMatchError) {
      return (
        <EmptyState
          icon="cloud-offline-outline"
          title="Couldn't match contacts right now"
          actionLabel="Try again"
          actionVariant="outline"
          onAction={() => refetchMatches()}
        />
      );
    }

    if (contactSuggestions.length === 0) {
      return (
        <EmptyState
          icon="person-outline"
          title="No matches in your contacts"
          message="Type at least 3 characters of a name, or their exact contact email."
        />
      );
    }

    return (
      <>
        <Text style={styles.sectionLabel}>From your contacts</Text>
        {contactSuggestions.map(renderUserCard)}
      </>
    );
  };

  const renderSearchResults = () => {
    if (searchQuery.trim().length < MIN_SEARCH_LENGTH) {
      return renderContactSuggestions();
    }

    const resultsAreStale = searchQuery.trim() !== normalizedSearchQuery || isShowingPreviousResults;
    if (isSearching || resultsAreStale) {
      return (
        <View style={styles.loading}>
          <ActivityIndicator color={theme.colors.primaryDark} accessibilityLabel="Searching" />
        </View>
      );
    }

    if (isSearchError && searchResults.length === 0) {
      return (
        <EmptyState
          icon="cloud-offline-outline"
          title="Couldn't search right now"
          actionLabel="Try again"
          actionVariant="outline"
          onAction={() => refetchSearch()}
        />
      );
    }

    if (searchResults.length === 0) {
      return (
        <EmptyState
          icon="person-outline"
          title="No one found"
          message="Not on Social Calendar yet? Add them manually instead."
          actionLabel="Add Manually"
          actionVariant="outline"
          onAction={() => setActiveTab('manual')}
        />
      );
    }

    return searchResults.map(renderUserCard);
  };

  return (
    <ScreenWrapper keyboardAvoiding={false}>
      <ScreenHeader
        title="Add Contact"
        onBack={() => (isDirty ? router.back() : goOnce(() => router.back()))}
        right={
          showManualForm ? (
            <HeaderTextButton title="Save" onPress={handleManualSubmit} loading={isSubmitting} />
          ) : null
        }
      />

      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map(tab => {
          const selected = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              style={styles.tab}
              onPress={() => setActiveTab(tab.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
            >
              <Text style={[styles.tabText, selected && styles.tabTextActive]}>{tab.label}</Text>
              <View style={[styles.tabUnderline, selected && styles.tabUnderlineActive]} />
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        {!showManualForm ? (
          <>
            <CustomInput
              label="Search by name or email"
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Name or contact email"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />

            <View style={styles.searchResults}>
              {renderSearchResults()}
            </View>
          </>
        ) : (
          <>
            {Platform.OS === 'ios' ? (
              <CustomButton
                title="Import from Apple Contacts"
                variant="outline"
                icon="person-outline"
                onPress={handleImportAppleContact}
                disabled={isSubmitting}
              />
            ) : null}
            <ContactFormFields
              values={form}
              onChange={handleChange}
              contactRows={contactRows}
              onContactRowsChange={setContactRows}
              selectedTags={selectedTags}
              onToggleTag={toggleTag}
              onTagCreated={handleTagCreated}
              firstNameRequired
            />
          </>
        )}
      </ScrollView>
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    marginHorizontal: screenPadding,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    minHeight: theme.hitTarget,
    paddingTop: spacing.sm,
  },
  tabText: {
    ...theme.typography.label,
    color: theme.colors.textLight,
    textAlign: 'center',
    paddingHorizontal: spacing.xs,
  },
  tabTextActive: {
    color: theme.colors.primaryDark,
  },
  tabUnderline: {
    marginTop: spacing.sm,
    alignSelf: 'stretch',
    height: 2,
    backgroundColor: 'transparent',
  },
  tabUnderlineActive: {
    backgroundColor: theme.colors.primaryDark,
  },
  scroll: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    padding: screenPadding,
    paddingBottom: spacing.huge,
    gap: spacing.lg,
    backgroundColor: theme.colors.background,
  },
  searchResults: {
    gap: spacing.md,
  },
  sectionLabel: {
    ...theme.typography.label,
    color: theme.colors.textLight,
  },
  loading: {
    paddingVertical: spacing.xxxl,
    alignItems: 'center',
  },
  userCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.sm,
    ...theme.shadows.small,
  },
  userIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarText: {
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },
  userName: {
    flex: 1,
    ...theme.typography.bodyStrong,
    color: theme.colors.text,
  },
  addButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  statusText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
    fontStyle: 'italic',
  },
});

export default AddContactScreen;
