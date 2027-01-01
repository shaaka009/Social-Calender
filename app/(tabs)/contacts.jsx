import { router } from 'expo-router';
import React, { useCallback, useMemo } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import EmptyState from '../../components/EmptyState';
import IconButton from '../../components/IconButton';
import ScreenHeader from '../../components/ScreenHeader';
import ScreenWrapper from '../../components/ScreenWrapper';
import ContactCard from '../../components/contacts/ContactCard';
import ContactFilters, { useContactFilters } from '../../components/contacts/ContactFilters';
import { spacing, useTheme } from '../../constants/theme';
import useContactRequests from '../../helpers/useContactRequests';
import useContacts from '../../helpers/useContacts';
import useRefresh from '../../helpers/useRefresh';

const Contacts = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { data: contacts = [], isLoading, isError, error, refetch } = useContacts();
  const { pendingCount } = useContactRequests();
  // useContactRequests reads the same ['connections'] query, so one refetch covers both.
  const { refreshing, onRefresh } = useRefresh(refetch);

  const filters = useContactFilters(contacts);
  const { filteredContacts, hasFilters, clearFilters } = filters;

  const handleContactPress = useCallback((contact) => {
    router.push(`/contacts/${contact.id}`);
  }, []);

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
          message="Try a different name, tag, or filter."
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
