import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, FlatList, Keyboard, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import EmptyState from '../../components/EmptyState';
import IconButton from '../../components/IconButton';
import ScreenHeader from '../../components/ScreenHeader';
import ScreenWrapper from '../../components/ScreenWrapper';
import ContactCard from '../../components/contacts/ContactCard';
import ContactsMap from '../../components/contacts/ContactsMap';
import { textInputKeyboardProps } from '../../components/KeyboardDoneAccessory';
import CreateTagModal from '../../components/tags/CreateTagModal';
import TagEditModal from '../../components/tags/TagEditModal';
import TagFilterRow from '../../components/tags/TagFilterRow';
import { screenPadding, spacing, useTheme } from '../../constants/theme';
import { canShowMap } from '../../helpers/maps';
import { tagStripStyles } from '../../helpers/tagStripStyles';
import useContactRequests from '../../helpers/useContactRequests';
import useContacts from '../../helpers/useContacts';
import useRefresh from '../../helpers/useRefresh';
import useSwipePager from '../../helpers/useSwipePager';
import { useTags } from '../../helpers/useTags';

const PAGES = ['List', 'Map'];

const Contacts = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [tagEditVisible, setTagEditVisible] = useState(false);
  const [tagEditTarget, setTagEditTarget] = useState(null);

  const canSwipe = useRef(true);
  const { selectedIndex, pagerWidth, pagerTranslateX, panHandlers, snapToIndex, onPagerLayout } =
    useSwipePager(PAGES.length, { canSwipe, moveThreshold: 10, moveBias: 4 });
  const onMap = selectedIndex === 1;
  // Keep the map mounted after the first visit so it holds its position.
  const [mapOpened, setMapOpened] = useState(false);
  if (onMap && !mapOpened) setMapOpened(true);

  // On the map, horizontal drags pan it. The List tab is the way back.
  useEffect(() => {
    canSwipe.current = !onMap;
    if (onMap) Keyboard.dismiss();
  }, [onMap]);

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
        : [tag, ...prev]
    );
  };

  const filterContacts = useCallback((contact) => {
    const firstName = contact.target?.first_name || '';
    const lastName = contact.target?.last_name || '';
    const nickname = contact.nickname || '';
    const contactTagList = (contact.tags || contact.target?.tags || []);
    const query = searchQuery.trim().toLowerCase();
    const matchesSearch = query === '' ||
      `${firstName} ${lastName}`.toLowerCase().includes(query) ||
      nickname.toLowerCase().includes(query) ||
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

  const handleTagFilterAfterEdit = useCallback(
    (updated) => {
      if (!tagEditTarget) return;
      const oldName = tagEditTarget.name;
      if (updated == null) {
        setSelectedTags((prev) => prev.filter((t) => t !== oldName));
        return;
      }
      const newName = updated.name;
      setSelectedTags((prev) => prev.map((t) => (t === oldName ? newName : t)));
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
          <TagFilterRow
            tags={allTags}
            selectedNames={selectedTags}
            onToggle={toggleTag}
            onLongPress={(tag) => {
              setTagEditTarget(tag);
              setTagEditVisible(true);
            }}
          />
        )}
        {allTags.length > 0 && (
          <LinearGradient
            colors={[`${theme.colors.background}00`, theme.colors.background]}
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
  ), [allTags, handleTagFilterAfterEdit, modalVisible, selectedTags, styles, tagEditTarget, tagEditVisible, theme]);

  const list = (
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
  );

  const pageStyle = [styles.pagerPage, pagerWidth ? { width: pagerWidth } : null];
  const hiddenFromReader = (hidden) => ({
    accessibilityElementsHidden: hidden,
    importantForAccessibility: hidden ? 'no-hide-descendants' : 'auto',
  });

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

        {canShowMap && (
          <View style={styles.headingTabs} accessibilityRole="tablist">
            {PAGES.map((page, index) => {
              const isActive = index === selectedIndex;
              return (
                <Pressable
                  key={page}
                  style={styles.headingTab}
                  onPress={() => snapToIndex(index)}
                  accessibilityRole="tab"
                  accessibilityLabel={`Contacts ${page.toLowerCase()}`}
                  accessibilityState={{ selected: isActive }}
                >
                  <Text style={[styles.headingTabText, isActive && styles.headingTabTextActive]}>
                    {page}
                  </Text>
                  <View style={[styles.headingTabUnderline, isActive && styles.headingTabUnderlineActive]} />
                </Pressable>
              );
            })}
          </View>
        )}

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

        {canShowMap ? (
          <View style={styles.pager} onLayout={onPagerLayout}>
            <Animated.View
              {...panHandlers}
              style={[
                styles.pagerTrack,
                {
                  width: pagerWidth ? pagerWidth * PAGES.length : '200%',
                  transform: [{ translateX: pagerTranslateX }],
                },
              ]}
            >
              <View style={pageStyle} {...hiddenFromReader(onMap)}>
                {list}
              </View>
              <View style={pageStyle} {...hiddenFromReader(!onMap)}>
                {mapOpened && (filteredContacts.length > 0 ? (
                  <ContactsMap contacts={filteredContacts} onContactPress={handleContactPress} />
                ) : renderEmpty())}
              </View>
            </Animated.View>
          </View>
        ) : list}
      </View>
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  ...tagStripStyles(theme),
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
  headingTabs: {
    marginHorizontal: screenPadding,
    marginBottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    gap: spacing.sm,
  },
  headingTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    minHeight: theme.hitTarget,
  },
  headingTabText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fonts.semibold,
    color: theme.colors.textLight,
  },
  headingTabTextActive: {
    color: theme.colors.primaryDark,
  },
  headingTabUnderline: {
    marginTop: spacing.sm,
    width: '100%',
    height: 2,
    backgroundColor: 'transparent',
    borderRadius: 1,
  },
  headingTabUnderlineActive: {
    backgroundColor: theme.colors.primaryDark,
  },
  pager: {
    flex: 1,
    overflow: 'hidden',
  },
  pagerTrack: {
    flex: 1,
    flexDirection: 'row',
  },
  pagerPage: {
    flex: 1,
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
