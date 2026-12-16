import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import EmptyState from '../../components/EmptyState';
import IconButton from '../../components/IconButton';
import ScreenHeader from '../../components/ScreenHeader';
import ScreenWrapper from '../../components/ScreenWrapper';
import ContactCard from '../../components/contacts/ContactCard';
import AnimatedTagFilterChip from '../../components/tags/AnimatedTagFilterChip';
import { textInputKeyboardProps } from '../../components/KeyboardDoneAccessory';
import CreateTagModal from '../../components/tags/CreateTagModal';
import TagEditModal from '../../components/tags/TagEditModal';
import { screenPadding, spacing, theme } from '../../constants/theme';
import { readableTextOn } from '../../helpers/color';
import useContactRequests from '../../helpers/useContactRequests';
import useContacts from '../../helpers/useContacts';
import useRefresh from '../../helpers/useRefresh';
import { useTags } from '../../helpers/useTags';

const Contacts = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [tagEditVisible, setTagEditVisible] = useState(false);
  const [tagEditTarget, setTagEditTarget] = useState(null);

  const { data: contacts = [], isLoading, isError, error, refetch } = useContacts();
  const { data: tags = [] } = useTags();
  const { pendingCount } = useContactRequests();
  // useContactRequests reads the same ['connections'] query, so one refetch covers both.
  const { refreshing, onRefresh } = useRefresh(refetch);

  const allTags = tags;

  const toggleTag = (tag) => {
    setSelectedTags(prev =>
      prev.includes(tag)
        ? prev.filter(t => t !== tag)
        : [...prev, tag]
    );
  };

  const filterContacts = useCallback((contact) => {
    const firstName = contact.target?.first_name || '';
    const lastName = contact.target?.last_name || '';
    const contactTagList = (contact.tags || contact.target?.tags || []);
    const query = searchQuery.trim().toLowerCase();
    const matchesSearch = query === '' ||
      `${firstName} ${lastName}`.toLowerCase().includes(query) ||
      contactTagList.some((tag) => String(tag).toLowerCase().includes(query));

    const matchesTags = selectedTags.length === 0 ||
      selectedTags.every(tag => contactTagList.includes(tag));

    // Only show accepted connections
    const isAccepted = contact.status === 'accepted';

    return matchesSearch && matchesTags && isAccepted;
  }, [searchQuery, selectedTags]);
  const filteredContacts = useMemo(
    () => contacts.filter(filterContacts),
    [contacts, filterContacts]
  );

  const handleContactPress = useCallback((contact) => {
    router.push(`/contacts/${contact.id}`);
  }, []);

  const hasAcceptedContacts = useMemo(
    () => contacts.some((c) => c.status === 'accepted'),
    [contacts]
  );
  const hasFilters = searchQuery.trim() !== '' || selectedTags.length > 0;

  const clearFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedTags([]);
  }, []);

  const renderEmpty = () => {
    if (isLoading) {
      return (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={theme.colors.primary} accessibilityLabel="Loading contacts" />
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

  const handleTagFilterAfterEdit = useCallback(
    (updated) => {
      if (!tagEditTarget) return;
      const oldName = tagEditTarget.name;
      if (updated == null) {
        setSelectedTags((prev) => prev.filter((t) => t !== oldName));
        return;
      }
      const newName = updated.name;
      setSelectedTags((prev) => {
        if (!prev.includes(oldName)) return prev;
        return [...prev.filter((t) => t !== oldName), newName];
      });
    },
    [tagEditTarget]
  );

  const renderTags = useCallback(() => (
    <View style={styles.tagStrip}>
      <Pressable
        style={({ pressed }) => [styles.plusButton, pressed && styles.pressed]}
        onPress={() => setModalVisible(true)}
        accessibilityRole="button"
        accessibilityLabel="Create tag"
      >
        <View style={styles.plusCircle}>
          <Ionicons name="add" size={20} color={theme.colors.onPrimary} />
        </View>
      </Pressable>

      <View style={styles.tagScroll}>
        {allTags.length === 0 ? (
          <View style={styles.chipRow}>
            <View style={styles.ghostTag} pointerEvents="none">
              <Text style={styles.ghostTagText}>Create tags to organize contacts</Text>
            </View>
          </View>
        ) : (
          <FlatList
            data={allTags}
            horizontal
            keyExtractor={(item) => String(item.id)}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
            renderItem={({ item: tag }) => {
              const isSelected = selectedTags.includes(tag.name);
              const color = tag.color || theme.colors.primary;
              return (
                <AnimatedTagFilterChip
                  label={tag.name}
                  borderColor={color}
                  backgroundColor={isSelected ? color : 'transparent'}
                  textColor={isSelected ? readableTextOn(color) : theme.colors.textLight}
                  onPress={() => toggleTag(tag.name)}
                  onLongPress={() => {
                    setTagEditTarget(tag);
                    setTagEditVisible(true);
                  }}
                  delayLongPress={300}
                />
              );
            }}
          />
        )}
        {allTags.length > 0 && (
          <LinearGradient
            colors={['rgba(255, 255, 255, 0)', theme.colors.background]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.tagFade}
            pointerEvents="none"
          />
        )}
      </View>

      <CreateTagModal visible={modalVisible} onClose={() => setModalVisible(false)} />

      <TagEditModal
        visible={tagEditVisible}
        tag={tagEditTarget}
        onClose={() => {
          setTagEditVisible(false);
          setTagEditTarget(null);
        }}
        onAfterChange={handleTagFilterAfterEdit}
      />
    </View>
  ), [allTags, handleTagFilterAfterEdit, modalVisible, selectedTags, tagEditTarget, tagEditVisible]);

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

        <View style={styles.searchRow}>
          <Ionicons name="search" size={18} color={theme.colors.textLight} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search names or tags"
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholderTextColor={theme.colors.placeholder}
            accessibilityLabel="Search names or tags"
            autoCorrect={false}
            clearButtonMode="while-editing"
            {...textInputKeyboardProps({ returnKeyType: 'search' })}
          />
        </View>

        {renderTags()}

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

const styles = StyleSheet.create({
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
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: screenPadding,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: theme.hitTarget,
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.sm,
  },
  searchInput: {
    flex: 1,
    paddingVertical: spacing.sm,
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
  },
  tagStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
    paddingLeft: spacing.sm,
  },
  plusButton: {
    width: theme.hitTarget,
    height: theme.hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  tagScroll: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    paddingLeft: spacing.xs,
    paddingRight: spacing.xxxl,
  },
  tagFade: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: spacing.huge,
  },
  ghostTag: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderStyle: 'dashed',
    minHeight: 32,
    justifyContent: 'center',
  },
  ghostTagText: {
    ...theme.typography.footnote,
    color: theme.colors.textLight,
    fontStyle: 'italic',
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
