import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { EVENT_TYPES } from '../../constants/eventTypes';
import { screenPadding, spacing, tagPill, useTheme } from '../../constants/theme';
import { getPersonAvatarColors, getPersonInitials } from '../../helpers/avatar';
import { readableTextOn } from '../../helpers/color';
import { parseDateLocal } from '../../helpers/common';
import { formatEventListDate } from './eventDates';

const getStart = (event) => (
  parseDateLocal(event?.start_date || event?.date) || new Date(0)
);

const getEnd = (event) => (
  (event?.end_date ? parseDateLocal(event.end_date) : null) || getStart(event)
);

const getStartOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const isDateInRangeInclusive = (date, start, end) => {
  const normalizedDate = getStartOfDay(date);
  const normalizedStart = getStartOfDay(start);
  const normalizedEnd = getStartOfDay(end);
  return normalizedDate >= normalizedStart && normalizedDate <= normalizedEnd;
};

const getPrimaryPerson = (event) => {
  if (Array.isArray(event?.people) && event.people.length > 0) {
    return event.people[0];
  }
  return event?.person || null;
};

const getBirthdayAge = (event, person) => {
  if (person?.birthday && event?.start_date) {
    const occurrence = parseDateLocal(event.start_date);
    const birthDate = parseDateLocal(person.birthday);
    if (occurrence && birthDate && !birthDate.noYear) {
      const age = occurrence.getFullYear() - birthDate.getFullYear();
      if (Number.isFinite(age) && age > 0) return age;
    }
  }

  const turningMatch = String(event?.display_title || '').match(/turning\s+(\d+)/i);
  if (turningMatch?.[1]) {
    const parsedAge = Number(turningMatch[1]);
    if (Number.isFinite(parsedAge) && parsedAge > 0) return parsedAge;
  }
  return null;
};

const getOrdinalSuffix = (value) => {
  const abs = Math.abs(Number(value));
  const lastTwo = abs % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return 'th';
  const last = abs % 10;
  if (last === 1) return 'st';
  if (last === 2) return 'nd';
  if (last === 3) return 'rd';
  return 'th';
};

const getEventCardTitle = (event) => {
  if (event?.type !== 'birthday') {
    return event?.display_title || event?.title;
  }

  const person = getPrimaryPerson(event);
  const preferredName = person?.nickname || person?.first_name || event?.title || 'Birthday';
  const turningAge = getBirthdayAge(event, person);

  if (turningAge) {
    return `${preferredName}'s ${turningAge}${getOrdinalSuffix(turningAge)} birthday!`;
  }
  return `${preferredName}'s Birthday`;
};

const EVENT_ICON_BY_TYPE = EVENT_TYPES.reduce((acc, eventType) => {
  acc[eventType.value] = eventType.icon;
  return acc;
}, {});

const EventCard = React.memo(({
  event,
  isSelectionMode = false,
  isSelected = false,
  isSelectionDisabled = false,
  onToggleSelect = null,
  onSelectionDisabledPress = null,
  // Day popup: the modal title already has the date, and notes crowd out rows.
  compact = false,
  onPress = null,
  hideDivider = false,
}) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    isToday,
    formattedRange,
    iconName,
    displayTitle,
    birthdayName,
    birthdayAgeLabel,
    isBirthdayEvent,
    visiblePeople,
    remainingPeopleCount,
    isPersonGeneratedEvent,
  } = React.useMemo(() => {
    const start = getStart(event);
    const end = getEnd(event);
    const today = new Date();
    const people = [];

    if (Array.isArray(event.people) && event.people.length > 0) {
      event.people.forEach((person) => {
        if (!person?.id) return;
        people.push(person);
      });
    } else if (event.person?.id) {
      people.push(event.person);
    } else if (event.host?.id) {
      people.push(event.host, ...(event.guests || []));
    }

    const primaryPerson = getPrimaryPerson(event);
    const turningAge = getBirthdayAge(event, primaryPerson);
    const preferredBirthdayName = primaryPerson?.nickname
      || primaryPerson?.first_name
      || event?.title
      || 'Birthday';

    return {
      isToday: isDateInRangeInclusive(today, start, end),
      formattedRange: formatEventListDate(event),
      iconName: EVENT_ICON_BY_TYPE[event.type] || 'calendar-outline',
      displayTitle: getEventCardTitle(event),
      birthdayName: preferredBirthdayName,
      birthdayAgeLabel: turningAge ? `${turningAge}${getOrdinalSuffix(turningAge)}` : null,
      isBirthdayEvent: event?.type === 'birthday',
      visiblePeople: people.slice(0, 3),
      remainingPeopleCount: Math.max(0, people.length - 3),
      isPersonGeneratedEvent: Boolean(
        event?.source === 'person_birthday' || event?.is_virtual || event?.person_id
      ),
    };
  }, [event]);

  const handlePress = React.useCallback(() => {
    if (isSelectionMode) {
      if (isSelectionDisabled) {
        onSelectionDisabledPress?.(event);
        return;
      }
      if (!onToggleSelect) return;
      onToggleSelect(event);
      return;
    }
    if (onPress) {
      onPress(event);
      return;
    }
    router.push(`/events/${event.id}`);
  }, [event, isSelectionDisabled, isSelectionMode, onPress, onSelectionDisabledPress, onToggleSelect]);

  const hostName = event.host?.first_name || event.host?.last_name;
  const fromHost = hostName ? ` - from ${hostName}` : '';
  // Shorten very long titles so the host's name isn't cut off.
  const shownTitle = fromHost && displayTitle?.length > 60 ? `${displayTitle.slice(0, 60).replace(/\s+\S*$/, '').trimEnd()}…` : displayTitle;
  const tagNames = (event.tags || []).map((tag) => tag.name).filter(Boolean).join(', ');
  const a11yLabel = `${displayTitle}${fromHost}${compact ? '' : `, ${formattedRange}`}${isToday ? ', today' : ''}${compact && tagNames ? `, ${tagNames}` : ''}`;
  const tags = compact && event.tags?.length > 0 ? (
    <View style={styles.tagContainer}>
      {event.tags.map((tag) => {
        const tagColor = tag.color || theme.colors.textLight;
        return (
          <View key={tag.id} style={[styles.tag, { backgroundColor: tagColor }]}>
            <Text style={[styles.tagText, { color: readableTextOn(tagColor) }]}>{tag.name}</Text>
          </View>
        );
      })}
    </View>
  ) : null;
  const a11yProps = isSelectionMode
    ? {
      accessibilityRole: 'checkbox',
      accessibilityState: { checked: isSelected, disabled: isSelectionDisabled },
      accessibilityHint: isSelectionDisabled ? 'This event can\'t be deleted' : undefined,
    }
    : { accessibilityRole: 'button' };

  return (
    <Pressable
      accessibilityLabel={a11yLabel}
      {...a11yProps}
      style={({ pressed }) => [
        styles.eventCard,
        hideDivider && styles.eventCardLast,
        isToday && styles.eventCardToday,
        isSelectionMode && isSelected && styles.eventCardSelected,
        isSelectionMode && isSelectionDisabled && styles.eventCardSelectionDisabled,
        pressed && styles.eventCardPressed,
      ]}
      onPress={handlePress}
    >
      <View style={styles.content}>
        {!isPersonGeneratedEvent ? (
          <View style={styles.textContent}>
            {event?.type === 'birthday' && birthdayAgeLabel ? (
              <Text style={styles.eventTitle} numberOfLines={2}>
                <Text>{`${birthdayName}'s `}</Text>
                <Text style={styles.birthdayAgeText}>{birthdayAgeLabel}</Text>
                <Text> birthday!</Text>
              </Text>
            ) : fromHost ? (
              <Text style={styles.eventTitle} numberOfLines={3}>
                {shownTitle}
                <Text style={styles.fromHost}>{fromHost}</Text>
              </Text>
            ) : (
              <Text style={styles.eventTitle} numberOfLines={2}>{displayTitle}</Text>
            )}
            {!compact && <Text style={styles.eventDate}>{formattedRange}</Text>}
            {visiblePeople.length > 0 && (
              <View style={styles.peopleRow}>
                {visiblePeople.map((person, index) => {
                  const initials = getPersonInitials(person);
                  const avatarColors = getPersonAvatarColors(person);
                  return (
                    <View
                      key={`${person.id}-${index}`}
                      style={[styles.personAvatarWrap, index > 0 && styles.personAvatarOverlapExtraTight]}
                    >
                      {person.profile_picture_url ? (
                        <Image
                          source={{ uri: person.profile_picture_url }}
                          style={[
                            styles.personAvatar,
                            styles.personAvatarSmall,
                            isBirthdayEvent && styles.personAvatarBirthdayLarge,
                          ]}
                        />
                      ) : (
                        <View
                          style={[
                            styles.personAvatar,
                            styles.personAvatarSmall,
                            isBirthdayEvent && styles.personAvatarBirthdayLarge,
                            styles.personAvatarPlaceholder,
                            { backgroundColor: avatarColors.bg },
                          ]}
                        >
                          <Text
                            style={[
                              styles.personAvatarInitials,
                              styles.personAvatarInitialsSmall,
                              isBirthdayEvent && styles.personAvatarInitialsBirthdayLarge,
                              { color: avatarColors.fg },
                            ]}
                          >
                            {initials}
                          </Text>
                        </View>
                      )}
                    </View>
                  );
                })}
                {remainingPeopleCount > 0 && (
                  <View style={[styles.personAvatarWrap, styles.personAvatarOverlapExtraTight]}>
                    <View
                      style={[
                        styles.personAvatar,
                        styles.personAvatarSmall,
                        isBirthdayEvent && styles.personAvatarBirthdayLarge,
                        styles.personCountBadge,
                      ]}
                    >
                      <Text
                        style={[
                          styles.personCountText,
                          styles.personCountTextSmall,
                          isBirthdayEvent && styles.personCountTextBirthdayLarge,
                        ]}
                      >
                        +{remainingPeopleCount}
                      </Text>
                    </View>
                  </View>
                )}
              </View>
            )}
            {!compact && event.notes ? (
              <Text style={styles.eventNotes} numberOfLines={2}>
                {event.notes}
              </Text>
            ) : null}
            {tags}
          </View>
        ) : (
          <View style={styles.mainRow}>
            {visiblePeople.length > 0 ? (
              <View style={styles.peopleRail}>
                {visiblePeople.map((person, index) => {
                  const initials = getPersonInitials(person);
                  const avatarColors = getPersonAvatarColors(person);
                  return (
                    <View
                      key={`${person.id}-${index}`}
                      style={[styles.personAvatarWrap, index > 0 && styles.personAvatarOverlap]}
                    >
                      {person.profile_picture_url ? (
                        <Image
                          source={{ uri: person.profile_picture_url }}
                          style={[styles.personAvatar, isBirthdayEvent && styles.personAvatarBirthdayLarge]}
                        />
                      ) : (
                        <View style={[
                          styles.personAvatar,
                          isBirthdayEvent && styles.personAvatarBirthdayLarge,
                          styles.personAvatarPlaceholder,
                          { backgroundColor: avatarColors.bg },
                        ]}
                        >
                          <Text
                            style={[
                              styles.personAvatarInitials,
                              isBirthdayEvent && styles.personAvatarInitialsBirthdayLarge,
                              { color: avatarColors.fg },
                            ]}
                          >
                            {initials}
                          </Text>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            ) : null}
            <View style={styles.textContent}>
              {event?.type === 'birthday' && birthdayAgeLabel ? (
                <Text style={styles.eventTitle} numberOfLines={2}>
                  <Text>{`${birthdayName}'s `}</Text>
                  <Text style={styles.birthdayAgeText}>{birthdayAgeLabel}</Text>
                  <Text> birthday!</Text>
                </Text>
              ) : (
                <Text style={styles.eventTitle} numberOfLines={2}>{displayTitle}</Text>
              )}
              {!compact && <Text style={styles.eventDate}>{formattedRange}</Text>}
              {!compact && event.notes ? (
                <Text style={styles.eventNotes} numberOfLines={2}>
                  {event.notes}
                </Text>
              ) : null}
              {tags}
            </View>
          </View>
        )}
      </View>
      <View style={styles.iconContainer}>
        {isSelectionMode ? (
          <Ionicons
            name={
              isSelectionDisabled
                ? 'ban-outline'
                : isSelected
                  ? 'checkbox'
                  : 'square-outline'
            }
            size={28}
            color={
              isSelectionDisabled
                ? theme.colors.textLight
                : isSelected
                  ? theme.colors.primaryDark
                  : theme.colors.textLight
            }
          />
        ) : (
          <Ionicons
            name={iconName}
            size={28}
            color={theme.colors.primaryDark}
          />
        )}
      </View>
    </Pressable>
  );
});

const createStyles = (theme) => StyleSheet.create({
  eventCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingVertical: spacing.md,
    paddingHorizontal: screenPadding,
    backgroundColor: theme.colors.backgroundSecondary,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  eventCardLast: {
    borderBottomWidth: 0,
  },
  eventCardToday: {
    backgroundColor: theme.colors.primaryLight,
  },
  eventCardSelected: {
    backgroundColor: theme.colors.primaryLight,
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.primaryDark,
  },
  eventCardSelectionDisabled: {
    opacity: 0.7,
  },
  eventCardPressed: {
    opacity: 0.7,
    transform: [{ scale: 0.98 }],
  },
  content: {
    flex: 1,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  peopleRail: {
    width: 48,
    minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: spacing.sm,
  },
  textContent: {
    flex: 1,
    minWidth: 0,
  },
  peopleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  eventTitle: {
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
    fontWeight: theme.fonts.semibold,
    color: theme.colors.text,
    marginBottom: spacing.xxs,
  },
  fromHost: {
    fontWeight: '400',
    color: theme.colors.textLight,
  },
  birthdayAgeText: {
    fontWeight: theme.fonts.bold,
  },
  iconContainer: {
    marginLeft: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventDate: {
    ...theme.typography.caption,
    color: theme.colors.textLight,
    marginBottom: spacing.xs,
  },
  personAvatarWrap: {
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: theme.colors.backgroundSecondary,
  },
  personAvatarOverlap: {
    marginLeft: -6,
  },
  personAvatarOverlapExtraTight: {
    marginLeft: -10,
  },
  personAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  personAvatarSmall: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  personAvatarBirthdayLarge: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  personAvatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  personAvatarInitials: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fonts.bold,
  },
  personAvatarInitialsSmall: {
    fontSize: theme.fontSize.xs,
  },
  personAvatarInitialsBirthdayLarge: {
    fontSize: theme.fontSize.md,
  },
  personCountBadge: {
    backgroundColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  personCountText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textLight,
    fontWeight: theme.fonts.bold,
  },
  personCountTextSmall: {
    fontSize: theme.fontSize.xs,
  },
  personCountTextBirthdayLarge: {
    fontSize: theme.fontSize.caption,
  },
  eventNotes: {
    ...theme.typography.caption,
    color: theme.colors.textLight,
  },
  tagContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  tag: {
    ...tagPill,
  },
  tagText: {
    fontSize: theme.fontSize.caption,
    fontWeight: theme.fonts.medium,
  },
});

EventCard.displayName = 'EventCard';

export default EventCard;
