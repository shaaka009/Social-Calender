import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { screenPadding, spacing, theme } from '../../constants/theme';
import { getPersonAvatarColors, getPersonInitials } from '../../helpers/avatar';
import { daysSinceLocal } from '../../helpers/common';

const AVATAR_SIZE = 40;

const statusIcon = (days) => {
  if (days < 30) return { name: 'circle', color: theme.colors.success };
  if (days < 182) return { name: 'triangle', color: theme.colors.warning };
  return { name: 'square', color: theme.colors.danger };
};

const ContactCard = ({ contact, onPress }) => {
  const person = contact.target || {};
  const daysSinceContact = daysSinceLocal(contact.last_contact_date);
  const avatarColors = getPersonAvatarColors(person);
  const initials = getPersonInitials(person);
  const name = contact.nickname || `${person.first_name || ''} ${person.last_name || ''}`.trim();
  const organization = contact.effective_organization || person.organization;
  const status = daysSinceContact !== null ? statusIcon(daysSinceContact) : null;
  const statusText = daysSinceContact === 0
    ? 'Contacted today'
    : daysSinceContact === 1
      ? 'Contacted yesterday'
      : `${daysSinceContact} days since last contact`;

  return (
    <TouchableOpacity
      style={styles.container}
      onPress={() => onPress(contact)}
      accessibilityRole="button"
    >
      <View style={[styles.avatar, !person.profile_picture_url && { backgroundColor: avatarColors.bg }]}>
        {person.profile_picture_url ? (
          <Image
            source={{ uri: person.profile_picture_url }}
            style={styles.avatarImage}
            contentFit="cover"
          />
        ) : (
          <Text style={[styles.avatarText, { color: avatarColors.fg }]} maxFontSizeMultiplier={1.3}>
            {initials}
          </Text>
        )}
      </View>

      <View style={styles.details}>
        <View style={styles.nameOrg}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          {organization ? (
            <Text style={styles.orgText} numberOfLines={1}>
              {organization}
            </Text>
          ) : null}
        </View>

        {status && (
          <View style={styles.statusRow}>
            <MaterialCommunityIcons name={status.name} size={12} color={status.color} />
            <Text style={styles.infoText} numberOfLines={1}>{statusText}</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: screenPadding,
    backgroundColor: theme.colors.backgroundSecondary,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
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
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  details: {
    flex: 1,
    minWidth: 0,
    gap: spacing.xxs,
  },
  nameOrg: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
  },
  name: {
    flexShrink: 1,
    ...theme.typography.subheading,
    color: theme.colors.text,
  },
  orgText: {
    flexShrink: 2,
    ...theme.typography.caption,
    color: theme.colors.textLight,
  },
  infoText: {
    flexShrink: 1,
    ...theme.typography.caption,
    color: theme.colors.textLight,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
});

export default ContactCard;
