import { Image } from 'expo-image';
import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { screenPadding, spacing, useTheme } from '../../constants/theme';
import { getPersonAvatarColors, getPersonInitials } from '../../helpers/avatar';
import { daysSinceLocal } from '../../helpers/common';

const AVATAR_SIZE = 40;

const statusIcon = (days, theme) => {
  // Shapes are plain Views so we don't pull MaterialCommunityIcons (extra font download).
  if (days < 30) return { shape: 'circle', color: theme.colors.successText };
  if (days < 182) return { shape: 'triangle', color: theme.colors.warningText };
  return { shape: 'square', color: theme.colors.dangerText };
};

const ContactCard = ({ contact, onPress }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const person = contact.target || {};
  const daysSinceContact = daysSinceLocal(contact.last_contact_date);
  const avatarColors = getPersonAvatarColors(person);
  const initials = getPersonInitials(person);
  const name = contact.nickname || `${person.first_name || ''} ${person.last_name || ''}`.trim();
  const organization = contact.effective_organization || person.organization;
  const status = daysSinceContact !== null ? statusIcon(daysSinceContact, theme) : null;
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
            {status.shape === 'circle' ? (
              <View style={[styles.statusDot, { backgroundColor: status.color }]} />
            ) : status.shape === 'square' ? (
              <View style={[styles.statusSquare, { backgroundColor: status.color }]} />
            ) : (
              <View style={[styles.statusTriangle, { borderBottomColor: status.color }]} />
            )}
            <Text style={styles.infoText} numberOfLines={1}>{statusText}</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
};

const createStyles = (theme) => StyleSheet.create({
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
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusSquare: {
    width: 8,
    height: 8,
    borderRadius: 1,
  },
  statusTriangle: {
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderBottomWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
});

export default ContactCard;
