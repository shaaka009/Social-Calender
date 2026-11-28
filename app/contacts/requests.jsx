import { useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useCallback } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import CustomButton from '../../components/CustomButton';
import EmptyState from '../../components/EmptyState';
import ScreenHeader from '../../components/ScreenHeader';
import ScreenState from '../../components/ScreenState';
import ScreenWrapper from '../../components/ScreenWrapper';
import { screenPadding, spacing, theme } from '../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../helpers/api';
import useRefresh from '../../helpers/useRefresh';
import { useSubmitGuard } from '../../helpers/useSubmitGuard';

const ContactRequestsScreen = () => {
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitGuard();

  const {
    data: currentUser,
    isLoading: isLoadingUser,
    isError: isUserError,
    error: userError,
    refetch: refetchUser,
  } = useQuery({
    queryKey: ['user'],
    queryFn: () => apiFetch(ENDPOINTS.USER),
  });

  const {
    data: requests = [],
    isLoading: isLoadingRequests,
    isError: isRequestsError,
    error: requestsError,
    refetch,
  } = useQuery({
    queryKey: ['connections', 'pending'],
    queryFn: async () => {
      const contacts = await apiFetch(ENDPOINTS.CONNECTIONS);

      const myPersonId = currentUser?.user?.person_id;
      const filteredContacts = contacts.filter(c => {
        const isPending = c.status === 'pending';
        const isFromSomeoneElse = c.owner?.id !== myPersonId;
        const isToCurrentUser = c.target?.id === myPersonId;

        return isPending && isFromSomeoneElse && isToCurrentUser;
      });

      return filteredContacts;
    },
    // Only run this query when we have the Person id for comparisons
    enabled: Boolean(currentUser?.user?.person_id)
  });

  const { refreshing, onRefresh } = useRefresh(refetch);

  // ['connections'] also covers the ['connections', 'pending'] list on this screen.
  const invalidateAfterResponse = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['connections'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['events'] });
  }, [queryClient]);

  const handleAccept = useCallback((contactId) => run(async () => {
    try {
      await apiFetch(`${ENDPOINTS.CONNECTIONS}${contactId}/accept/`, {
        method: 'POST'
      });
      invalidateAfterResponse();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to accept request');
    }
  }), [invalidateAfterResponse, run]);

  const handleDecline = useCallback((contactId) => run(async () => {
    try {
      await apiFetch(`${ENDPOINTS.CONNECTIONS}${contactId}/decline/`, {
        method: 'POST'
      });
      invalidateAfterResponse();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to decline request');
    }
  }), [invalidateAfterResponse, run]);

  const renderRequest = useCallback(({ item: contact }) => (
    <View style={styles.requestCard}>
      <View style={styles.requestText}>
        <Text style={styles.userName} numberOfLines={2}>
          {`${contact.owner?.first_name || ''} ${contact.owner?.last_name || ''}`.trim() || 'Someone'}
        </Text>
        <Text style={styles.requestSubtitle}>wants to add you as a contact</Text>
      </View>

      <View style={styles.actionButtons}>
        <CustomButton
          title="Accept"
          onPress={() => handleAccept(contact.id)}
          style={styles.actionButton}
          disabled={isSubmitting}
        />
        <CustomButton
          title="Decline"
          variant="outline"
          onPress={() => handleDecline(contact.id)}
          style={styles.actionButton}
          disabled={isSubmitting}
        />
      </View>
    </View>
  ), [handleAccept, handleDecline, isSubmitting]);

  if (isLoadingUser || isLoadingRequests) {
    return <ScreenState loading title="Contact Requests" />;
  }
  if ((isUserError && !currentUser) || (isRequestsError && !requests.length)) {
    return (
      <ScreenState
        title="Contact Requests"
        error={currentUser ? requestsError : userError}
        onRetry={currentUser ? refetch : refetchUser}
      />
    );
  }

  return (
    <ScreenWrapper>
      <ScreenHeader title="Contact Requests" />

      <FlatList
        data={requests}
        renderItem={renderRequest}
        keyExtractor={item => item.id.toString()}
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <EmptyState
            icon="mail-open-outline"
            title="No pending requests"
            message="When someone on Social Calendar adds you as a contact, their request shows up here."
          />
        }
        ItemSeparatorComponent={Separator}
      />
    </ScreenWrapper>
  );
};

const Separator = () => <View style={styles.separator} />;

const styles = StyleSheet.create({
  container: {
    padding: screenPadding,
    flexGrow: 1,
  },
  separator: {
    height: spacing.md,
  },
  requestCard: {
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.sm,
    padding: spacing.lg,
    gap: spacing.lg,
    ...theme.shadows.small,
  },
  requestText: {
    gap: spacing.xs,
  },
  userName: {
    ...theme.typography.bodyStrong,
    color: theme.colors.text,
  },
  requestSubtitle: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  actionButton: {
    flex: 1,
  },
});

export default ContactRequestsScreen;
