import { Image } from 'expo-image';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { spacing, useTheme } from '../../constants/theme';
import { pickSquareImage } from '../../helpers/localImage';
import { getPersonAvatarColors, getPersonInitials } from '../../helpers/avatar';
import CityLocationField from '../CityLocationField';
import ContactMethodsEditor from '../ContactMethodsEditor';
import CustomInput from '../CustomInput';
import MonthDayYearPicker from '../MonthDayYearPicker';
import ContactTagsField from './ContactTagsField';

const AVATAR_SIZE = 112;

/** True when `uri` is a freshly picked photo that needs uploading. */
export const isLocalImage = (uri) =>
  typeof uri === 'string' && uri.length > 0 && !/^https?:\/\//i.test(uri);

/**
 * Fields shared by the add / edit manual-contact screens. Each screen owns its
 * state and submit logic.
 *
 * `values`: { profile_picture, first_name, last_name, nickname, organization, email, birthday, location, notes }
 * `avatarPerson` seeds the placeholder avatar colors (defaults to `values`).
 */
const ContactFormFields = ({
  values,
  onChange,
  contactRows,
  onContactRowsChange,
  selectedTags,
  onToggleTag,
  onTagCreated,
  avatarPerson,
  firstNameRequired = false,
  locationError = '',
}) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const seed = avatarPerson || values;
  const avatarColors = getPersonAvatarColors(seed);
  const initials = getPersonInitials(values);

  const handleImagePick = async () => {
    const uri = await pickSquareImage();
    if (uri) onChange('profile_picture', uri);
  };

  return (
    <View style={styles.container}>
      <Pressable
        onPress={handleImagePick}
        style={styles.imageContainer}
        accessibilityRole="button"
        accessibilityLabel={values.profile_picture ? 'Change photo' : 'Add photo'}
      >
        {values.profile_picture ? (
          <Image source={{ uri: values.profile_picture }} style={styles.avatar} contentFit="cover" />
        ) : (
          <View style={[styles.avatar, styles.placeholder, { backgroundColor: avatarColors.bg }]}>
            <Text style={[styles.initials, { color: avatarColors.fg }]} maxFontSizeMultiplier={1.3}>
              {initials}
            </Text>
          </View>
        )}
        <Text style={styles.changePhotoText}>{values.profile_picture ? 'Change Photo' : 'Add Photo'}</Text>
      </Pressable>

      <View style={styles.row}>
        <View style={styles.rowItem}>
          <CustomInput
            label={firstNameRequired ? 'First Name*' : 'First Name'}
            value={values.first_name}
            onChangeText={(text) => onChange('first_name', text)}
            placeholder="First name"
            autoCapitalize="words"
          />
        </View>
        <View style={styles.rowItem}>
          <CustomInput
            label="Last Name"
            value={values.last_name}
            onChangeText={(text) => onChange('last_name', text)}
            placeholder="Last name"
            autoCapitalize="words"
          />
        </View>
      </View>

      <CustomInput
        label="Nickname"
        value={values.nickname}
        onChangeText={(text) => onChange('nickname', text)}
        placeholder="Nickname"
        autoCapitalize="words"
      />
      <CustomInput
        label="Organization"
        value={values.organization}
        onChangeText={(text) => onChange('organization', text)}
        placeholder="Organization"
        autoCapitalize="words"
      />
      <CustomInput
        label="Email"
        value={values.email}
        onChangeText={(text) => onChange('email', text)}
        placeholder="name@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
      />

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Contact Methods</Text>
        <ContactMethodsEditor rows={contactRows} onChange={onContactRowsChange} />
      </View>

      <MonthDayYearPicker
        label="Birthday"
        value={values.birthday || null}
        onChange={(v) => onChange('birthday', v)}
        allowClear
      />

      <CityLocationField
        optional
        value={values.location || ''}
        onChange={(v) => onChange('location', v)}
        error={locationError}
        hint="Used to filter this contact by city, state, and country."
      />

      <CustomInput
        label="Notes"
        value={values.notes}
        onChangeText={(text) => onChange('notes', text)}
        placeholder="Add notes about this contact"
        autoCapitalize="sentences"
        multiline
        style={styles.notesInput}
      />

      <ContactTagsField selected={selectedTags} onToggle={onToggleTag} onCreated={onTagCreated} />
    </View>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  imageContainer: {
    alignItems: 'center',
    alignSelf: 'center',
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontSize: theme.fontSize.display,
    fontWeight: '700',
  },
  changePhotoText: {
    ...theme.typography.label,
    color: theme.colors.primaryDark,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  rowItem: {
    flex: 1,
  },
  section: {
    gap: spacing.sm,
  },
  sectionLabel: {
    ...theme.typography.label,
    color: theme.colors.text,
  },
  notesInput: {
    minHeight: 100,
    textAlignVertical: 'top',
  },
});

export default ContactFormFields;
