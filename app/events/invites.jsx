import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Toast from 'react-native-root-toast';
import ContactAvatar from '../../components/contacts/ContactAvatar';
import ReportModal from '../../components/contacts/ReportModal';
import CustomButton from '../../components/CustomButton';
import EmptyState from '../../components/EmptyState';
import { formatListDateRange } from '../../components/events/eventDates';
import { eventDetailKey } from '../../components/events/useEventDetail';
import MoreMenu from '../../components/MoreMenu';
import ScreenHeader from '../../components/ScreenHeader';
import ScreenState from '../../components/ScreenState';
import ScreenWrapper from '../../components/ScreenWrapper';
import { screenPadding, spacing, useTheme } from '../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../helpers/api';
import { confirmDestructive } from '../../helpers/confirm';
import { useEventInvites } from '../../helpers/useDashboard';
import useRefresh from '../../helpers/useRefresh';
import { useSubmitGuard } from '../../helpers/useSubmitGuard';

const EventInvitesScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitGuard();
  const [reported, setReported] = useState(null);
  const { data: invites, isLoading, error, refetch } = useEventInvites();
  const { refreshing, onRefresh } = useRefresh(refetch);

  const respond = (invite, action) => run(async () => {
    try {
      const updated = await apiFetch(`${ENDPOINTS.EVENT_DETAIL(invite.event)}${action}/`, { method: 'POST' });
      if (updated) queryClient.setQueryData(eventDetailKey(invite.event), updated);
      else queryClient.removeQueries({ queryKey: eventDetailKey(invite.event) });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      const tagName = updated?.tags?.[0]?.name;
      if (action === 'accept' && tagName) {
        const host = invite.person?.first_name || 'the host';
        Toast.show(`Tagged ${tagName} because ${host} is under that tag. You can change it.`, {
          duration: Toast.durations.LONG,
          position: Toast.positions.BOTTOM,
        });
      }
    } catch (err) {
      Alert.alert('Error', err.message || 'Something went wrong. Please try again.');
    }
    // Also after a failure, which usually means the invite is gone.
    await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  });

  const handleDecline = async (invite) => {
    const confirmed = await confirmDestructive({
      title: 'Decline this invite?',
      message: "The host will see that you declined, and you can't rejoin from this invite.",
      confirmLabel: 'Decline',
    });
    if (confirmed) await respond(invite, 'decline');
  };

  if (isLoading) return <ScreenState loading title="Event Invites" />;
  if (error && !invites) return <ScreenState title="Event Invites" error={error} onRetry={refetch} />;

  const renderInvite = ({ item: invite }) => {
    const host = invite.person || {};
    const date = formatListDateRange(invite.date);
    return (
      <View style={styles.card}>
        <View style={styles.row}>
          <Pressable
            style={({ pressed }) => [styles.row, styles.details, pressed && styles.pressed]}
            onPress={() => router.push(`/events/${invite.event}`)}
            accessibilityRole="button"
            accessibilityLabel={[invite.message, date].filter(Boolean).join(', ')}
            accessibilityHint="Opens the event"
          >
            <ContactAvatar person={host} />
            <View style={styles.text}>
              <Text style={styles.subtitle}>
                <Text style={styles.hostName}>{host.first_name || 'Someone'}</Text> invited you
              </Text>
              <Text style={styles.title}>{invite.event_title}</Text>
              {date ? <Text style={styles.subtitle}>{date}</Text> : null}
            </View>
          </Pressable>
          <MoreMenu
            disabled={isSubmitting}
            accessibilityLabel={`More options for ${invite.event_title || 'this invite'}`}
            actions={[{ label: 'Report', icon: 'flag-outline', onPress: () => setReported(invite) }]}
          />
        </View>
        <View style={styles.actions}>
          <CustomButton
            title="Accept"
            onPress={() => respond(invite, 'accept')}
            style={styles.action}
            hitSlop={{ top: spacing.xs, bottom: spacing.xs }}
            disabled={isSubmitting}
            accessibilityLabel={`Accept: ${invite.message}`}
          />
          <CustomButton
            title="Decline"
            variant="outline"
            onPress={() => handleDecline(invite)}
            style={styles.action}
            hitSlop={{ top: spacing.xs, bottom: spacing.xs }}
            disabled={isSubmitting}
            accessibilityLabel={`Decline: ${invite.message}`}
          />
        </View>
      </View>
    );
  };

  return (
    <ScreenWrapper>
      <ScreenHeader title="Event Invites" />
      <FlatList
        data={invites}
        renderItem={renderInvite}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListHeaderComponent={invites?.length ? (
          <Text style={styles.subtitle}>If you accept, other guests who accepted will see your name and photo.</Text>
        ) : null}
        ListEmptyComponent={
          <EmptyState
            icon="mail-open-outline"
            title="No pending invites"
            message="When someone invites you to an event, their invite shows up here."
          />
        }
      />
      {reported ? (
        <ReportModal person={reported.person || {}} eventId={reported.event} onClose={() => setReported(null)} />
      ) : null}
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    padding: screenPadding,
    flexGrow: 1,
    gap: spacing.md,
  },
  card: {
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.sm,
    padding: spacing.lg,
    gap: spacing.lg,
    ...theme.shadows.small,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  details: {
    flex: 1,
  },
  pressed: {
    opacity: 0.6,
  },
  text: {
    flex: 1,
    minWidth: 0,
    gap: spacing.xs,
  },
  title: {
    ...theme.typography.bodyStrong,
    color: theme.colors.text,
  },
  subtitle: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
  },
  hostName: {
    fontWeight: theme.fonts.semibold,
    color: theme.colors.text,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  action: {
    flex: 1,
    minHeight: 40,
    paddingVertical: spacing.sm,
  },
});

export default EventInvitesScreen;
