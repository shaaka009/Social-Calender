import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Toast from 'react-native-root-toast';
import CustomButton from '../../../components/CustomButton';
import useEventDetail, { eventDetailKey, isVirtualEventId } from '../../../components/events/useEventDetail';
import ScreenState from '../../../components/ScreenState';
import ScreenWrapper from '../../../components/ScreenWrapper';
import { theme } from '../../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../../helpers/api';
import { wp } from '../../../helpers/common';
import { useOneShot, useSubmitGuard } from '../../../helpers/useSubmitGuard';

const DeleteEventScreen = () => {
  const { id } = useLocalSearchParams();
  const eventId = Array.isArray(id) ? id[0] : id;
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();

  // Snapshot kept after deletion so the screen doesn't refetch/flip state while popping.
  const [deletedEvent, setDeletedEvent] = React.useState(null);
  const query = useEventDetail(deletedEvent ? null : eventId);
  const event = deletedEvent || query.data;
  const { isLoading, error, refetch } = query;

  const handleDelete = () => run(async () => {
    try {
      await apiFetch(ENDPOINTS.EVENT_DETAIL(eventId), {
        method: 'DELETE',
      });

      Toast.show('Event deleted successfully', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.success,
      });

      setDeletedEvent(event);
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.removeQueries({ queryKey: eventDetailKey(eventId) });

      // Pop back to the existing tabs instance instead of pushing a new one.
      goOnce(() => router.dismissTo('/events'));
    } catch (err) {
      Toast.show(err.message || 'Failed to delete event', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.error,
      });
    }
  });

  if (isLoading && !deletedEvent) {
    return <ScreenState loading />;
  }
  if (error && !deletedEvent && (error.status === 404 || !event)) {
    return error.status === 404
      ? <ScreenState message="This event no longer exists." />
      : <ScreenState error={error} onRetry={refetch} />;
  }
  if (!event) {
    return <ScreenState message="This event no longer exists." />;
  }
  if (event.is_virtual || isVirtualEventId(eventId)) {
    return <ScreenState message="Birthday events are generated from contacts and can't be deleted here." />;
  }

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.content}>
          <Text style={styles.title}>Delete Event</Text>
          <Text style={styles.message}>
            Are you sure you want to delete &quot;{event.title}&quot;? This action cannot be undone.
          </Text>

          <View style={styles.actions}>
            <CustomButton
              title="Cancel"
              variant="outline"
              onPress={() => goOnce(() => router.back())}
              style={styles.button}
              disabled={isSubmitting}
            />
            <CustomButton
              title={isSubmitting ? "Deleting..." : "Delete"}
              onPress={handleDelete}
              style={[styles.button, styles.deleteButton]}
              disabled={isSubmitting}
            />
          </View>
        </View>
      </View>
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: wp(5),
    justifyContent: 'center',
  },
  content: {
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: wp(4),
    padding: wp(5),
    ...theme.shadows.medium,
  },
  title: {
    fontSize: wp(6),
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: wp(4),
    textAlign: 'center',
  },
  message: {
    fontSize: wp(4),
    color: theme.colors.text,
    textAlign: 'center',
    marginBottom: wp(6),
    lineHeight: wp(6),
  },
  actions: {
    flexDirection: 'row',
    gap: wp(3),
  },
  button: {
    flex: 1,
  },
  deleteButton: {
    backgroundColor: theme.colors.error,
  },
});

export default DeleteEventScreen;
