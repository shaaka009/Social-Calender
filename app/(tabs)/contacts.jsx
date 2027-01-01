import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo } from 'react';
import { ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import CustomButton from '../../components/CustomButton';
import EmptyState from '../../components/EmptyState';
import IconButton from '../../components/IconButton';
import ScreenHeader from '../../components/ScreenHeader';
import ScreenWrapper from '../../components/ScreenWrapper';
import ContactCard from '../../components/contacts/ContactCard';
import ContactFilters, { useContactFilters } from '../../components/contacts/ContactFilters';
import { screenPadding, spacing, useTheme } from '../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../helpers/api';
import useContactRequests from '../../helpers/useContactRequests';
import useContacts from '../../helpers/useContacts';
import useRefresh from '../../helpers/useRefresh';
import { useSubmitGuard } from '../../helpers/useSubmitGuard';

const Contacts = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitGuard();
  const { data: contacts = [], isLoading, isError, error, refetch } = useContacts();
  const { data: matches = [], refetch: refetchMatches } = useQuery({
    queryKey: ['contactMatches'],
    queryFn: () => apiFetch(ENDPOINTS.CONTACT_MATCHES),
  });
  const { pendingCount } = useContactRequests();
  // useContactRequests reads the same ['connections'] query, so one refetch covers both.
  const { refreshing, onRefresh } = useRefresh(refetch, refetchMatches);

  useFocusEffect(useCallback(() => {
    refetchMatches();
  }, [refetchMatches]));

  const filters = useContactFilters(contacts);
  const { filteredContacts, hasFilters, clearFilters } = filters;

  const handleContactPress = useCallback((contact) => {
    router.push(`/contacts/${contact.id}`);
  }, []);

  const replaceMatch = (item) => {
    const manual = item.manual_name || 'This contact';
    const appName = `${item.first_name || ''} ${item.last_name || ''}`.trim() || 'this account';
    Alert.alert(
      'Replace this contact?',
      `${manual} looks like ${appName} on Social Calendar. Notes, tags, and events stay.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Replace',
          onPress: () => run(async () => {
            try {
              await apiFetch(ENDPOINTS.CONTACT_REPLACE(item.connection_id), {
                method: 'POST',
                body: JSON.stringify({ person_id: item.person_id }),
              });
              queryClient.invalidateQueries({ queryKey: ['connections'] });
              queryClient.invalidateQueries({ queryKey: ['contactMatches'] });
              queryClient.invalidateQueries({ queryKey: ['dashboard'] });
              queryClient.invalidateQueries({ queryKey: ['events'] });
            } catch (err) {
              Alert.alert('Error', err.message || 'Could not replace this contact');
            }
          }),
        },
      ],
    );
  };

  const hasAcceptedContacts = useMemo(
    () => contacts.some((c) => c.status === 'accepted'),
    [contacts]
  );

  const renderEmpty = () => {
    if (isLoading) {
      return (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={theme.colors.primaryDark} accessibilityLabel="Loading contacts" />
        </View>
      );
    }
    if (isError && contacts.length === 0) {
      return (
        <EmptyState
          icon="cloud-offline-outline"
          title="Couldn't load contacts"
          message={error?.message || 'Something went wrong. Please try again.'}
          actionLabel="Try again"
          actionVariant="outline"
          onAction={() => refetch()}
        />
      );
    }
    if (hasAcceptedContacts && hasFilters) {
      return (
        <EmptyState
          icon="search-outline"
          title="No contacts match"
          message="Try a different name or tag."
          actionLabel="Clear filters"
          actionVariant="outline"
          onAction={clearFilters}
        />
      );
    }
    return (
      <EmptyState
        icon="people-outline"
        title="No contacts yet"
        message="Add the people you want to keep in touch with."
        actionLabel="Add your first contact"
        onAction={() => router.push('/contacts/new')}
      />
    );
  };

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <ScreenHeader
          variant="large"
          title="Contacts"
          showBack={false}
          right={
            <>
              <View>
                <IconButton
                  name="people-outline"
                  size={26}
                  onPress={() => router.push('/contacts/requests')}
                  accessibilityLabel={
                    pendingCount > 0 ? `Contact requests, ${pendingCount} pending` : 'Contact requests'
                  }
                />
                {pendingCount > 0 && (
                  <View style={styles.badge} pointerEvents="none">
                    <Text style={styles.badgeText} maxFontSizeMultiplier={1.3}>{pendingCount}</Text>
                  </View>
                )}
              </View>
              <IconButton
                name="add"
                size={28}
                onPress={() => router.push('/contacts/new')}
                accessibilityLabel="Add contact"
              />
            </>
          }
        />

        <ContactFilters filters={filters} />

        <FlatList
          data={filteredContacts}
          keyExtractor={item => item.id.toString()}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          renderItem={({ item }) => (
            <ContactCard
              contact={item}
              onPress={handleContactPress}
            />
          )}
          ListHeaderComponent={matches.length ? (
            <View>
              {matches.map((item) => {
                const appName = `${item.first_name || ''} ${item.last_name || ''}`.trim();
                return (
                  <View key={`${item.connection_id}-${item.person_id}`} style={styles.match}>
                    <Text style={styles.matchText}>
                      {item.manual_name || 'A saved contact'} looks like {appName || 'someone'} on Social Calendar.
                    </Text>
                    <CustomButton
                      title="Replace"
                      size="sm"
                      onPress={() => replaceMatch(item)}
                      disabled={isSubmitting}
                    />
                  </View>
                );
              })}
            </View>
          ) : null}
          ListEmptyComponent={renderEmpty()}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          contentContainerStyle={[
            styles.listContent,
            filteredContacts.length === 0 && styles.listContentEmpty,
          ]}
        />
      </View>
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    flex: 1,
  },
  badge: {
    position: 'absolute',
    top: spacing.xs,
    right: spacing.xxs,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: spacing.xs,
    backgroundColor: theme.colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: theme.colors.onPrimary,
    fontSize: theme.fontSize.xs,
    fontWeight: '700',
  },
  match: {
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: screenPadding,
    backgroundColor: theme.colors.primaryLight,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  matchText: {
    ...theme.typography.body,
    color: theme.colors.text,
  },
  listContent: {
    paddingBottom: spacing.md,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.huge,
  },
});

export default Contacts;
