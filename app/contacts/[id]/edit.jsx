import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useRef, useState, useMemo } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import Toast from 'react-native-root-toast';
import { contactPayloadFrom, contactRowsFrom } from '../../../components/ContactMethodsEditor';
import CustomInput from '../../../components/CustomInput';
import HeaderTextButton from '../../../components/HeaderTextButton';
import ScreenHeader from '../../../components/ScreenHeader';
import ScreenState from '../../../components/ScreenState';
import ScreenWrapper from '../../../components/ScreenWrapper';
import ContactFormFields, { isLocalImage } from '../../../components/contacts/ContactFormFields';
import ContactTagsField from '../../../components/contacts/ContactTagsField';
import { screenPadding, spacing, useTheme } from '../../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../../helpers/api';
import { locationProblem } from '../../../helpers/cities';
import { appendLocalImage } from '../../../helpers/localImage';
import { formatDate, formatPhone, isPhoneContactType } from '../../../helpers/common';
import { contactHref, displayContactValue } from '../../../helpers/contactMethods';
import useConnection from '../../../helpers/useConnection';
import useDiscardGuard from '../../../helpers/useDiscardGuard';
import { useOneShot, useSubmitGuard } from '../../../helpers/useSubmitGuard';

const DEFAULT_THRESHOLD_DAYS = '30';
const MAX_THRESHOLD_DAYS = 365;

const formSnapshot = (form, rows) => JSON.stringify({ ...form, ...contactPayloadFrom(rows) });

const ReadOnlyContactValue = ({ label, value, href, styles }) => (
  href ? (
    <Pressable
      onPress={() => Linking.openURL(href).catch(() => {})}
      accessibilityRole="link"
      accessibilityLabel={`${label}, ${value}`}
    >
      <Text style={[styles.value, styles.linkValue]}>{value}</Text>
    </Pressable>
  ) : (
    <Text style={styles.value}>{value}</Text>
  )
);

const EditContactScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { id } = useLocalSearchParams();
  const { data: contact, isLoading, isError, error, refetch } = useConnection(id);
  const person = contact?.target || {};
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();

  // Form state; no_contact_threshold is the raw digit string ('' allowed) or null when off.
  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    email: '',
    nickname: '',
    organization: '',
    birthday: null,
    location: '',
    no_contact_threshold: null,
    notes: '',
    tags: [],
    profile_picture: null,
  });
  const [contactRows, setContactRows] = useState(() => contactRowsFrom('', []));
  const [locationError, setLocationError] = useState('');
  const initialLocation = useRef('');

  // Snapshot taken at initialization; the discard prompt compares against it.
  const [initialSnapshot, setInitialSnapshot] = useState(null);

  // Initialize once: background refetches (e.g. app foreground) must not wipe in-progress edits.
  const initializedRef = useRef(false);
  React.useEffect(() => {
    if (!contact || initializedRef.current) return;
    initializedRef.current = true;
    const target = contact.target || {};
    const initialForm = {
      first_name: target.first_name || '',
      last_name: target.last_name || '',
      email: target.email || '',
      nickname: contact.nickname || '',
      organization: contact.organization || '',
      birthday: target.birthday || null,
      location: target.location || '',
      no_contact_threshold:
        contact.no_contact_threshold == null ? null : String(contact.no_contact_threshold),
      notes: contact.notes || target.notes || '',
      tags: contact.tags || [],
      profile_picture: target.profile_picture_url || target.profile_picture || null,
    };
    const initialRows = contactRowsFrom(target.phone, target.extra_contacts);
    setFormData(initialForm);
    setContactRows(initialRows);
    initialLocation.current = initialForm.location;
    setInitialSnapshot(formSnapshot(initialForm, initialRows));
  }, [contact]);

  const isDirty = initialSnapshot !== null && formSnapshot(formData, contactRows) !== initialSnapshot;
  const { allowLeave } = useDiscardGuard(isDirty && !isSubmitting);

  const isAppUser = Boolean(contact?.target?.is_app_user);

  const handleChange = (key, value) => {
    if (key === 'location') setLocationError('');
    setFormData(prev => ({ ...prev, [key]: value }));
  };

  const handleSave = () => run(async () => {
    let threshold = null;
    if (formData.no_contact_threshold) {
      threshold = parseInt(formData.no_contact_threshold, 10);
      if (!(threshold >= 1 && threshold <= MAX_THRESHOLD_DAYS)) {
        Alert.alert('Invalid reminder', `Enter a number of days between 1 and ${MAX_THRESHOLD_DAYS}.`);
        return;
      }
    }

    try {
      const payload = {
        ...formData,
        ...contactPayloadFrom(contactRows),
        no_contact_threshold: threshold,
      };
      // Send trimmed strings (including "") so blank fields clear on the server.
      payload.organization = (payload.organization ?? "").trim();
      payload.nickname = (payload.nickname ?? "").trim();

      payload.birthday = formData.birthday || null;
      payload.location = (formData.location ?? '').trim();
      if (!isAppUser) {
        const cityProblem = locationProblem(payload.location, initialLocation.current);
        if (cityProblem) {
          setLocationError(cityProblem);
          return;
        }
      }

      const hasLocalImage = isLocalImage(formData.profile_picture);

      // App-user identity fields are read-only; only connection-level fields are editable.
      let payloadForRequest = payload;
      if (isAppUser) {
        const {
          first_name,
          last_name,
          email,
          phone,
          extra_contacts,
          birthday,
          location,
          ...editableFields
        } = payload;
        payloadForRequest = editableFields;
      }

      delete payloadForRequest.profile_picture;

      // One multipart save, same as creating a contact. A follow-up photo-only
      // PATCH was leaving the previous picture in place.
      if (hasLocalImage) {
        const fd = new FormData();
        Object.entries(payloadForRequest).forEach(([key, value]) => {
          if (key === 'birthday' && (value === null || value === undefined)) {
            fd.append(key, '');
            return;
          }
          if (key === 'no_contact_threshold' && (value === null || value === undefined)) {
            fd.append(key, '');
            return;
          }
          if (value === undefined || value === null) return;
          if (key === 'tags' && Array.isArray(value)) {
            if (value.length) value.forEach((tag) => fd.append('tags', tag));
            else fd.append('tags', JSON.stringify([]));
            return;
          }
          if (typeof value === 'object') fd.append(key, JSON.stringify(value));
          else fd.append(key, value.toString());
        });
        appendLocalImage(fd, 'profile_picture', formData.profile_picture);
        await apiFetch(`${ENDPOINTS.CONNECTIONS}${id}/`, {
          method: 'PATCH',
          body: fd,
        });
      } else {
        await apiFetch(`${ENDPOINTS.CONNECTIONS}${id}/`, {
          method: 'PATCH',
          body: JSON.stringify(payloadForRequest),
          headers: { 'Content-Type': 'application/json' },
        });
      }

      Toast.show('Contact updated', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.success,
        shadow: true,
        animation: true,
        hideOnPress: true,
        delay: 0,
      });

      // Dashboard/events depend on the threshold and (virtual) birthdays.
      queryClient.invalidateQueries({ queryKey: ['connections'] });
      queryClient.invalidateQueries({ queryKey: ['connection', id] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['events'] });

      allowLeave();
      goOnce(() => router.back());
    } catch (error) {
      const pictureError = error?.data?.profile_picture;
      Alert.alert(
        'Error',
        (Array.isArray(pictureError) ? pictureError[0] : pictureError) || error.message || 'Failed to update contact'
      );
    }
  });

  if (isLoading) {
    return <ScreenState loading title="Edit Contact" />;
  }
  if (isError && !contact) {
    return <ScreenState title="Edit Contact" error={error} onRetry={refetch} />;
  }
  if (!contact) {
    return <ScreenState title="Edit Contact" message="This contact no longer exists." />;
  }

  const toggleTag = (tag) => {
    setFormData((prev) => ({
      ...prev,
      tags: prev.tags.includes(tag)
        ? prev.tags.filter((t) => t !== tag)
        : [...prev.tags, tag],
    }));
  };

  const handleTagCreated = (tag) => {
    setFormData((prev) => (
      prev.tags.includes(tag.name) ? prev : { ...prev, tags: [...prev.tags, tag.name] }
    ));
  };

  const thresholdEnabled = formData.no_contact_threshold !== null;
  const thresholdDays = parseInt(formData.no_contact_threshold, 10);
  const thresholdHelper = !thresholdEnabled || !formData.no_contact_threshold
    ? 'No reminders for this contact.'
    : `You'll get a reminder after ${thresholdDays} ${thresholdDays === 1 ? 'day' : 'days'} without contact with ${person.first_name}.`;

  return (
    <ScreenWrapper keyboardAvoiding={false}>
      <ScreenHeader
        title="Edit Contact"
        backLabel="Cancel"
        onBack={() => (isDirty ? router.back() : goOnce(() => router.back()))}
        right={<HeaderTextButton title="Save" onPress={handleSave} loading={isSubmitting} />}
      />

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        {isAppUser ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle} accessibilityRole="header">Profile Information</Text>
            <Text style={styles.sectionSubtitle}>
              This information comes from {person.first_name}&apos;s profile and cannot be edited.
            </Text>
            <View style={styles.readOnlyField}>
              <Text style={styles.label}>Name</Text>
              <Text style={styles.value}>{person.first_name} {person.last_name}</Text>
            </View>
            {person.email ? (
              <View style={styles.readOnlyField}>
                <Text style={styles.label}>Email</Text>
                <ReadOnlyContactValue
                  label="Email"
                  value={person.email}
                  href={contactHref('Email', person.email)}
                  styles={styles}
                />
              </View>
            ) : null}
            {person.phone ? (
              <View style={styles.readOnlyField}>
                <Text style={styles.label}>Phone</Text>
                <ReadOnlyContactValue
                  label="Phone"
                  value={formatPhone(person.phone)}
                  href={contactHref('Phone', person.phone)}
                  styles={styles}
                />
              </View>
            ) : null}
            {person.birthday ? (
              <View style={styles.readOnlyField}>
                <Text style={styles.label}>Birthday</Text>
                <Text style={styles.value}>{formatDate(person.birthday, 'long')}</Text>
              </View>
            ) : null}
            {Array.isArray(person.extra_contacts) && person.extra_contacts.map((c, idx) => {
              if (!c?.value) return null;
              const label = c.type || 'Other Contact';
              const value = isPhoneContactType(c.type) ? formatPhone(c.value) : displayContactValue(c.type, c.value);
              return (
                <View key={`extra_${idx}`} style={styles.readOnlyField}>
                  <Text style={styles.label}>{label}</Text>
                  <ReadOnlyContactValue
                    label={label}
                    value={value}
                    href={contactHref(c.type, c.value)}
                    styles={styles}
                  />
                </View>
              );
            })}
            <CustomInput
              label="Organization"
              value={formData.organization}
              onChangeText={(text) => handleChange('organization', text)}
              placeholder={
                contact.effective_organization && !contact.organization
                  ? contact.effective_organization
                  : 'Organization'
              }
            />
            <CustomInput
              label="Nickname"
              value={formData.nickname}
              onChangeText={(text) => handleChange('nickname', text)}
              placeholder="Nickname"
            />
            <CustomInput
              label="Notes"
              value={formData.notes}
              onChangeText={(text) => handleChange('notes', text)}
              placeholder="Add notes about this contact"
              autoCapitalize="sentences"
              multiline
              style={styles.notesInput}
            />
            <ContactTagsField selected={formData.tags} onToggle={toggleTag} onCreated={handleTagCreated} />
          </View>
        ) : (
          <ContactFormFields
            values={formData}
            onChange={handleChange}
            contactRows={contactRows}
            onContactRowsChange={setContactRows}
            selectedTags={formData.tags}
            onToggleTag={toggleTag}
            onTagCreated={handleTagCreated}
            avatarPerson={person}
            locationError={locationError}
          />
        )}

        <View style={styles.divider} />

        <View style={styles.thresholdContainer}>
          <View style={styles.thresholdHeader}>
            <Text style={styles.thresholdTitle}>No Contact Alert</Text>
            <Switch
              value={thresholdEnabled}
              onValueChange={(enabled) => {
                setFormData(prev => ({
                  ...prev,
                  no_contact_threshold: enabled ? DEFAULT_THRESHOLD_DAYS : null
                }));
              }}
              trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
              thumbColor={theme.colors.background}
              ios_backgroundColor={theme.colors.border}
              accessibilityLabel="No contact alert"
            />
          </View>
          {thresholdEnabled && (
            <View style={styles.thresholdContent}>
              <Text style={styles.thresholdLabel}>Remind me after</Text>
              <View style={styles.thresholdInputContainer}>
                <CustomInput
                  value={formData.no_contact_threshold}
                  onChangeText={(text) => {
                    const digits = text.replace(/\D/g, '').slice(0, 3);
                    setFormData(prev => ({ ...prev, no_contact_threshold: digits }));
                  }}
                  keyboardType="number-pad"
                  maxLength={3}
                  placeholder={DEFAULT_THRESHOLD_DAYS}
                  style={styles.thresholdInput}
                  accessibilityLabel="Days without contact before a reminder"
                />
                <Text style={styles.thresholdUnit}>days (1–{MAX_THRESHOLD_DAYS})</Text>
              </View>
            </View>
          )}
          <Text style={styles.helper}>{thresholdHelper}</Text>
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: screenPadding,
    paddingBottom: spacing.huge,
    gap: spacing.lg,
    backgroundColor: theme.colors.background,
  },
  section: {
    gap: spacing.lg,
  },
  sectionTitle: {
    ...theme.typography.subheading,
    color: theme.colors.text,
  },
  sectionSubtitle: {
    ...theme.typography.footnote,
    color: theme.colors.textLight,
    fontStyle: 'italic',
    marginTop: -spacing.sm,
  },
  readOnlyField: {
    gap: spacing.xxs,
  },
  label: {
    ...theme.typography.label,
    color: theme.colors.textLight,
  },
  value: {
    ...theme.typography.body,
    color: theme.colors.text,
  },
  linkValue: {
    color: theme.colors.primaryDark,
  },
  notesInput: {
    minHeight: 100,
    textAlignVertical: 'top',
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginVertical: spacing.sm,
  },
  thresholdContainer: {
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.sm,
    padding: spacing.lg,
  },
  thresholdHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  thresholdTitle: {
    flex: 1,
    ...theme.typography.bodyStrong,
    color: theme.colors.text,
  },
  thresholdContent: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    gap: spacing.sm,
  },
  thresholdLabel: {
    ...theme.typography.callout,
    color: theme.colors.text,
  },
  thresholdInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  thresholdInput: {
    width: 80,
  },
  thresholdUnit: {
    flexShrink: 1,
    ...theme.typography.body,
    color: theme.colors.text,
  },
  helper: {
    ...theme.typography.footnote,
    color: theme.colors.textLight,
    marginTop: spacing.md,
    fontStyle: 'italic',
  },
});

export default EditContactScreen;
