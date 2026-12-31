import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Image } from 'expo-image';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { spacing, useTheme } from '../../constants/theme';
import { getPersonAvatarColors, getPersonInitials } from '../../helpers/avatar';
import { formatDate } from '../../helpers/common';
import EmptyState from '../EmptyState';
import { formatListDateRange } from '../events/eventDates';

const AVATAR_SIZE = 40;

const formatTimeAgo = (dateString) => {
  if (!dateString) return '';

  const now = new Date();
  const past = new Date(dateString);
  const diffMs = now - past;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);
  const diffWeeks = Math.floor(diffDays / 7);

  if (diffMins < 1) return 'now';
  if (diffMins < 60) return `${diffMins}m`;
  if (diffHours < 24) return `${diffHours}h`;
  if (diffDays < 7) return `${diffDays}d`;
  if (diffWeeks < 4) return `${diffWeeks}w`;

  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo`;

  return formatDate(past, 'medium');
};

const eventIdOf = (notification) => {
  const event = notification?.event;
  return event && typeof event === 'object' ? event.id : event;
};

const peopleForNotification = (notification, events) => {
  const eventId = eventIdOf(notification);
  const event = eventId == null ? null : events.find((item) => String(item.id) === String(eventId));
  const aboutEvent = notification.type === 'UPCOMING_EVENT' || notification.type === 'EVENT_INVITE';
  if (aboutEvent && event) {
    if (Array.isArray(event.people) && event.people.length) return { people: event.people, hostId: null };
    if (event.host?.id) return { people: [event.host, ...(event.guests || [])], hostId: event.host.id };
    if (event.person?.id) return { people: [event.person], hostId: null };
  }
  // An invite names the host even before that event is on the dashboard.
  if (notification.type === 'EVENT_INVITE' && notification.person?.id) {
    return { people: [notification.person], hostId: notification.person.id };
  }
  if (notification.person?.id) return { people: [notification.person], hostId: null };
  return { people: [], hostId: null };
};

const PersonAvatar = ({ person, size, style }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (person.profile_picture_url) {
    return <Image source={{ uri: person.profile_picture_url }} style={[styles.avatar, box, style]} />;
  }
  const avatarColors = getPersonAvatarColors(person);
  return (
    <View style={[styles.avatar, box, styles.avatarPlaceholder, { backgroundColor: avatarColors.bg }, style]}>
      <Text style={[styles.avatarText, { color: avatarColors.fg, fontSize: size > 40 ? theme.fontSize.md : theme.fontSize.sm }]} maxFontSizeMultiplier={1.2}>
        {getPersonInitials(person)}
      </Text>
    </View>
  );
};

const NotificationCard = React.memo(({ notification, events, onPress }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const getIcon = () => {
    switch (notification.type) {
      case 'UPCOMING_EVENT':
      case 'EVENT_INVITE':
        return 'calendar';
      case 'NO_CONTACT':
        return 'chatbubble-ellipses-outline';
      default:
        return 'notifications';
    }
  };

  const { people, hostId } = peopleForNotification(notification, events);
  const aboutEvent = notification.type === 'UPCOMING_EVENT' || notification.type === 'EVENT_INVITE';
  const visiblePeople = people.slice(0, 3);
  const remainingPeopleCount = Math.max(0, people.length - 3);

  const renderLeading = () => {
    // Person rows have no event symbol, so the photo stays on the left.
    if (!aboutEvent && visiblePeople.length === 1) {
      return <PersonAvatar person={visiblePeople[0]} size={AVATAR_SIZE} style={styles.avatarGap} />;
    }
    return (
      <View style={[styles.avatar, styles.avatarGap, styles.avatarPlaceholder, styles.iconContainer]}>
        <Ionicons name={getIcon()} size={24} color={theme.colors.primaryDark} />
      </View>
    );
  };

  const renderEventPhotos = () => {
    if (!aboutEvent || !visiblePeople.length) return null;
    return (
      <View style={styles.peopleRow}>
        {visiblePeople.map((person, index) => {
          const emphasize = hostId != null && person.id === hostId;
          return (
            <View
              key={`${person.id}-${index}`}
              style={[styles.personAvatarWrap, index > 0 && styles.personAvatarOverlap]}
            >
              <PersonAvatar person={person} size={emphasize ? 40 : 26} />
            </View>
          );
        })}
        {remainingPeopleCount > 0 ? (
          <View style={[styles.personAvatarWrap, styles.personAvatarOverlap]}>
            <View style={[styles.countBadge, styles.avatarPlaceholder]}>
              <Text style={styles.countText}>+{remainingPeopleCount}</Text>
            </View>
          </View>
        ) : null}
      </View>
    );
  };

  const handlePress = React.useCallback(() => {
    onPress(notification);
  }, [notification, onPress]);

  const details = notification.type === 'NO_CONTACT' && notification.daysSince != null
    ? `${notification.daysSince} days since last contact`
    : notification.date
      ? formatListDateRange(notification.date) || String(notification.date)
      : null;
  const timeAgo = notification.created_at ? formatTimeAgo(notification.created_at) : null;

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={[notification.message, details, timeAgo && timeAgo !== 'now' ? `${timeAgo} ago` : timeAgo]
        .filter(Boolean)
        .join(', ')}
    >
      {renderLeading()}
      <View style={styles.content}>
        <Text style={styles.message}>{notification.message}</Text>
        {details ? <Text style={styles.details}>{details}</Text> : null}
      </View>
      {renderEventPhotos()}
      {timeAgo ? <Text style={styles.timeAgo}>{timeAgo}</Text> : null}
    </Pressable>
  );
});
NotificationCard.displayName = 'NotificationCard';

const NotificationList = ({ notifications = [], events = [], onNotificationPress }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const renderNotificationItem = React.useCallback(({ item }) => (
    <NotificationCard notification={item} events={events} onPress={onNotificationPress} />
  ), [events, onNotificationPress]);

  const notificationKeyExtractor = React.useCallback((item) => String(item.id), []);

  return (
    <View style={styles.container}>
      <Text style={styles.title} accessibilityRole="header">Notifications</Text>
      {notifications.length ? (
        <FlatList
          data={notifications}
          keyExtractor={notificationKeyExtractor}
          renderItem={renderNotificationItem}
          scrollEnabled={false}
          removeClippedSubviews
          contentContainerStyle={styles.list}
        />
      ) : (
        <EmptyState
          icon="notifications-outline"
          title="No notifications"
          message="You're all caught up."
        />
      )}
    </View>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    marginBottom: spacing.xl,
  },
  title: {
    ...theme.typography.heading,
    color: theme.colors.text,
    marginBottom: spacing.md,
  },
  list: {
    gap: spacing.sm,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: theme.hitTarget,
    padding: spacing.md,
    backgroundColor: theme.colors.primaryLight,
    borderRadius: theme.radius.sm,
  },
  pressed: {
    opacity: 0.6,
  },
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
  },
  avatarGap: {
    marginRight: spacing.md,
  },
  peopleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: spacing.sm,
  },
  personAvatarWrap: {
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: theme.colors.primaryLight,
  },
  personAvatarOverlap: {
    marginLeft: -10,
  },
  countBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: theme.colors.backgroundSecondary,
  },
  countText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fonts.bold,
    color: theme.colors.text,
  },
  avatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconContainer: {
    backgroundColor: theme.colors.primaryLight,
  },
  avatarText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fonts.semibold,
  },
  content: {
    flex: 1,
  },
  message: {
    ...theme.typography.body,
    color: theme.colors.text,
    marginBottom: spacing.xxs,
  },
  details: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
  },
  timeAgo: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
    marginLeft: spacing.sm,
  },
});

export default NotificationList;
