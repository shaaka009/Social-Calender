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

const NotificationCard = React.memo(({ notification, onPress }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const getIcon = () => {
    switch (notification.type) {
      case 'UPCOMING_EVENT':
        return 'calendar';
      case 'NO_CONTACT':
        return 'chatbubble-ellipses-outline';
      default:
        return 'notifications';
    }
  };

  const person = notification.person;
  const hasProfilePic = person && person.profile_picture_url;
  const hasPerson = person && person.first_name;

  const renderAvatar = () => {
    if (hasProfilePic) {
      return <Image source={{ uri: person.profile_picture_url }} style={styles.avatar} />;
    }
    if (hasPerson) {
      const avatarColors = getPersonAvatarColors(person);
      return (
        <View style={[styles.avatar, styles.avatarPlaceholder, { backgroundColor: avatarColors.bg }]}>
          <Text style={[styles.avatarText, { color: avatarColors.fg }]} maxFontSizeMultiplier={1.2}>
            {getPersonInitials(person)}
          </Text>
        </View>
      );
    }
    return (
      <View style={[styles.avatar, styles.avatarPlaceholder, styles.iconContainer]}>
        <Ionicons name={getIcon()} size={24} color={theme.colors.primaryDark} />
      </View>
    );
  };

  const handlePress = React.useCallback(() => {
    onPress(notification);
  }, [notification, onPress]);

  const details = notification.type === 'NO_CONTACT' && notification.daysSince != null
    ? `${notification.daysSince} days since last contact`
    : notification.type === 'UPCOMING_EVENT' && notification.date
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
      {renderAvatar()}
      <View style={styles.content}>
        <Text style={styles.message}>{notification.message}</Text>
        {details ? <Text style={styles.details}>{details}</Text> : null}
      </View>
      {timeAgo ? <Text style={styles.timeAgo}>{timeAgo}</Text> : null}
    </Pressable>
  );
});
NotificationCard.displayName = 'NotificationCard';

const NotificationList = ({ notifications = [], onNotificationPress }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const renderNotificationItem = React.useCallback(({ item }) => (
    <NotificationCard notification={item} onPress={onNotificationPress} />
  ), [onNotificationPress]);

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
    alignItems: 'flex-start',
    minHeight: theme.hitTarget,
    padding: spacing.lg,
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
    marginRight: spacing.md,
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
