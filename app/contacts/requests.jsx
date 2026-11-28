import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import React, { useCallback } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import CustomButton from '../../components/CustomButton';
import ScreenState from '../../components/ScreenState';
import ScreenWrapper from '../../components/ScreenWrapper';
import { theme } from '../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../helpers/api';
import { wp } from '../../helpers/common';
import useRefresh from '../../helpers/useRefresh';
import { useSubmitGuard } from '../../helpers/useSubmitGuard';

const ContactRequestsScreen = () => {
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitGuard();
  
  // Get current user data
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
  
  // Fetch contacts with pending status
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
      <View>
        <Text style={styles.userName}>
          {`${contact.owner?.first_name || ''} ${contact.owner?.last_name || ''}`.trim() || 'Someone'}
        </Text>
        <Text style={styles.userEmail}>wants to connect with you</Text>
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
      {/* Navigation Header */}
      <View style={styles.header}>
        <Pressable 
          style={styles.backButton} 
          onPress={() => router.back()}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Text style={styles.backButtonText}>←</Text>
          <Text style={styles.backButtonLabel}>Back</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Contact Requests</Text>
        <View style={styles.backButton} />
      </View>

      <FlatList
        data={requests}
        renderItem={renderRequest}
        keyExtractor={item => item.id.toString()}
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyStateText}>
              No pending contact requests
            </Text>
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: wp(3) }} />}
      />
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: wp(5),
    paddingVertical: wp(4),
    backgroundColor: theme.colors.background,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  headerTitle: {
    fontSize: wp(4.5),
    fontWeight: '600',
    color: theme.colors.text,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: wp(15),
  },
  backButtonText: {
    fontSize: wp(7),
    color: theme.colors.primary,
    marginRight: wp(1),
    marginTop: -wp(1),
  },
  backButtonLabel: {
    fontSize: wp(4),
    color: theme.colors.primary,
  },
  container: {
    padding: wp(5),
    flexGrow: 1,
  },
  requestCard: {
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: wp(3),
    padding: wp(4),
    ...theme.shadows.small,
  },
  userName: {
    fontSize: wp(4),
    fontWeight: '600',
    color: theme.colors.text,
  },
  userEmail: {
    fontSize: wp(3.5),
    color: theme.colors.textLight,
    marginTop: wp(1),
  },
  actionButtons: {
    flexDirection: 'row',
    gap: wp(3),
    marginTop: wp(4),
  },
  actionButton: {
    flex: 1,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: wp(8),
  },
  emptyStateText: {
    fontSize: wp(4),
    color: theme.colors.textLight,
    textAlign: 'center',
  },
});

export default ContactRequestsScreen; 