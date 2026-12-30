import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import React, { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import ReportModal from '../../components/contacts/ReportModal';
import CustomButton from '../../components/CustomButton';
import EmptyState from '../../components/EmptyState';
import ScreenHeader from '../../components/ScreenHeader';
import ScreenState from '../../components/ScreenState';
import ScreenWrapper from '../../components/ScreenWrapper';
import { screenPadding, spacing, useTheme } from '../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../helpers/api';
import { getPersonAvatarColors, getPersonInitials } from '../../helpers/avatar';
import { confirmDestructive } from '../../helpers/confirm';
import { useBlockPerson } from '../../helpers/useBlocks';
import useContacts from '../../helpers/useContacts';
import useRefresh from '../../helpers/useRefresh';
import { useSubmitGuard } from '../../helpers/useSubmitGuard';

const AVATAR_SIZE = 44;

const TABS = [
  { key: 'received', label: 'Received' },
  { key: 'sent', label: 'Sent' },
];

const personName = (person) => `${person?.first_name || ''} ${person?.last_name || ''}`.trim();

const PersonAvatar = ({ person = {} }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  if (person.profile_picture_url) {
    return <Image source={{ uri: person.profile_picture_url }} style={styles.avatar} contentFit="cover" />;
  }
  const colors = getPersonAvatarColors(person);
  return (
    <View style={[styles.avatar, { backgroundColor: colors.bg }]}>
      <Text style={[styles.avatarText, { color: colors.fg }]} maxFontSizeMultiplier={1.3}>
        {getPersonInitials(person)}
      </Text>
    </View>
  );
};

const ContactRequestsScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitGuard();
  const { blockPerson, isBlocking } = useBlockPerson();
  const [activeTab, setActiveTab] = useState('received');
  const [reportedPerson, setReportedPerson] = useState(null);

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
  const myPersonId = currentUser?.user?.person_id;

  const {
    data: connections = [],
    isLoading: isLoadingConnections,
    isError: isConnectionsError,
    error: connectionsError,
    refetch,
  } = useContacts({ enabled: Boolean(myPersonId) });

  const { received, sent } = useMemo(() => {
    const pending = connections.filter((c) => c.status === 'pending');
    return {
      received: pending.filter((c) => c.owner?.id !== myPersonId && c.target?.id === myPersonId),
      sent: pending.filter((c) => c.owner?.id === myPersonId && c.target?.id !== myPersonId),
    };
  }, [connections, myPersonId]);

  const { refreshing, onRefresh } = useRefresh(refetch);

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

  const cancelRequest = useCallback((contactId) => run(async () => {
    try {
      await apiFetch(`${ENDPOINTS.CONNECTIONS}${contactId}/`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['connections'] });
      queryClient.invalidateQueries({ queryKey: ['userSearch'] });
      queryClient.invalidateQueries({ queryKey: ['contactSuggestions'] });
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to cancel request');
    }
  }), [queryClient, run]);

  const handleCancel = useCallback(async (contact) => {
    if (isSubmitting) return;
    const name = personName(contact.target) || 'this person';
    const confirmed = await confirmDestructive({
      title: `Cancel request to ${name}?`,
      message: "They won't see your request anymore. You can send a new one later.",
      confirmLabel: 'Cancel Request',
      cancelLabel: 'Keep',
    });
    if (confirmed) await cancelRequest(contact.id);
  }, [cancelRequest, isSubmitting]);

  const renderReceived = useCallback(({ item: contact }) => (
    <View style={styles.requestCard}>
      <View style={styles.personRow}>
        <PersonAvatar person={contact.owner} />
        <View style={styles.requestText}>
          <Text style={styles.userName} numberOfLines={2}>
            {personName(contact.owner) || 'Someone'}
          </Text>
          <Text style={styles.requestSubtitle}>wants to add you as a contact</Text>
        </View>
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
      <View style={styles.actionButtons}>
        <CustomButton
          title="Report"
          variant="text"
          size="sm"
          onPress={() => setReportedPerson(contact.owner)}
          style={styles.actionButton}
          textStyle={styles.safetyText}
          disabled={isSubmitting || isBlocking}
          accessibilityLabel={`Report ${personName(contact.owner) || 'this person'}`}
        />
        <CustomButton
          title="Block"
          variant="text"
          size="sm"
          onPress={() => blockPerson(contact.owner)}
          style={styles.actionButton}
          textStyle={styles.safetyText}
          disabled={isSubmitting || isBlocking}
          accessibilityLabel={`Block ${personName(contact.owner) || 'this person'}`}
        />
      </View>
    </View>
  ), [blockPerson, handleAccept, handleDecline, isBlocking, isSubmitting, styles]);

  const renderSent = useCallback(({ item: contact }) => {
    const name = personName(contact.target) || 'Someone';
    return (
      <View style={styles.requestCard}>
        <View style={styles.personRow}>
          <PersonAvatar person={contact.target} />
          <View style={styles.requestText}>
            <Text style={styles.userName} numberOfLines={2}>{name}</Text>
            <Text style={styles.requestSubtitle}>Request pending</Text>
          </View>
        </View>
        <CustomButton
          title="Cancel request"
          variant="outline"
          onPress={() => handleCancel(contact)}
          disabled={isSubmitting}
          accessibilityLabel={`Cancel request to ${name}`}
        />
      </View>
    );
  }, [handleCancel, isSubmitting, styles]);

  if (isLoadingUser || isLoadingConnections) {
    return <ScreenState loading title="Contact Requests" />;
  }
  if ((isUserError && !currentUser) || (isConnectionsError && !connections.length)) {
    return (
      <ScreenState
        title="Contact Requests"
        error={currentUser ? connectionsError : userError}
        onRetry={currentUser ? refetch : refetchUser}
      />
    );
  }

  const showingSent = activeTab === 'sent';

  return (
    <ScreenWrapper>
      <ScreenHeader title="Contact Requests" />

      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map((tab) => {
          const selected = activeTab === tab.key;
          const count = tab.key === 'sent' ? sent.length : received.length;
          return (
            <Pressable
              key={tab.key}
              style={styles.tab}
              onPress={() => setActiveTab(tab.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={`${tab.label}, ${count}`}
            >
              <Text style={[styles.tabText, selected && styles.tabTextActive]}>
                {count > 0 ? `${tab.label} (${count})` : tab.label}
              </Text>
              <View style={[styles.tabUnderline, selected && styles.tabUnderlineActive]} />
            </Pressable>
          );
        })}
      </View>

      <FlatList
        key={activeTab}
        data={showingSent ? sent : received}
        renderItem={showingSent ? renderSent : renderReceived}
        keyExtractor={item => item.id.toString()}
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          showingSent ? (
            <EmptyState
              icon="paper-plane-outline"
              title="No sent requests"
              message="Requests you send to people on Social Calendar show up here until they respond."
            />
          ) : (
            <EmptyState
              icon="mail-open-outline"
              title="No pending requests"
              message="When someone on Social Calendar adds you as a contact, their request shows up here."
            />
          )
        }
        ItemSeparatorComponent={Separator}
      />
      {reportedPerson ? (
        <ReportModal person={reportedPerson} onClose={() => setReportedPerson(null)} />
      ) : null}
    </ScreenWrapper>
  );
};

const Separator = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return <View style={styles.separator} />;
};

const createStyles = (theme) => StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    marginHorizontal: screenPadding,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    minHeight: theme.hitTarget,
    paddingTop: spacing.sm,
  },
  tabText: {
    ...theme.typography.label,
    color: theme.colors.textLight,
    textAlign: 'center',
    paddingHorizontal: spacing.xs,
  },
  tabTextActive: {
    color: theme.colors.primaryDark,
  },
  tabUnderline: {
    marginTop: spacing.sm,
    alignSelf: 'stretch',
    height: 2,
    backgroundColor: 'transparent',
  },
  tabUnderlineActive: {
    backgroundColor: theme.colors.primaryDark,
  },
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
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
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
  requestText: {
    flex: 1,
    minWidth: 0,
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
  safetyText: {
    color: theme.colors.dangerText,
  },
});

export default ContactRequestsScreen;
