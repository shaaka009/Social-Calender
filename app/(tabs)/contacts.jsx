import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import CustomButton from '../../components/CustomButton';
import ScreenWrapper from '../../components/ScreenWrapper';
import ContactCard from '../../components/contacts/ContactCard';
import AnimatedTagFilterChip from '../../components/tags/AnimatedTagFilterChip';
import CreateTagModal from '../../components/tags/CreateTagModal';
import TagEditModal from '../../components/tags/TagEditModal';
import { theme } from '../../constants/theme';
import { wp } from '../../helpers/common';
import { tagStripStyles } from '../../helpers/tagStripStyles';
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
    const matchesSearch = searchQuery.trim() === '' || 
      `${firstName} ${lastName}`
        .toLowerCase()
        .includes(searchQuery.toLowerCase());

    const contactTagList = (contact.tags || contact.target?.tags || []);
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
        <View style={styles.emptyState}>
          <ActivityIndicator size="large" color={theme.colors.primary} accessibilityLabel="Loading contacts" />
        </View>
      );
    }
    if (isError && contacts.length === 0) {
      return (
        <View style={styles.emptyState}>
          <Ionicons name="cloud-offline-outline" size={wp(11)} color={theme.colors.textLight} />
          <Text style={styles.emptyTitle}>Couldn&apos;t load contacts</Text>
          <Text style={styles.emptyText}>{error?.message || 'Something went wrong. Please try again.'}</Text>
          <CustomButton title="Try again" variant="outline" onPress={() => refetch()} style={styles.emptyButton} />
        </View>
      );
    }
    if (hasAcceptedContacts && hasFilters) {
      return (
        <View style={styles.emptyState}>
          <Ionicons name="search-outline" size={wp(11)} color={theme.colors.textLight} />
          <Text style={styles.emptyTitle}>No contacts match</Text>
          <Text style={styles.emptyText}>Try a different name or tag.</Text>
          <CustomButton title="Clear filters" variant="outline" onPress={clearFilters} style={styles.emptyButton} />
        </View>
      );
    }
    return (
      <View style={styles.emptyState}>
        <Ionicons name="people-outline" size={wp(11)} color={theme.colors.textLight} />
        <Text style={styles.emptyTitle}>No contacts yet</Text>
        <Text style={styles.emptyText}>Add the people you want to keep in touch with.</Text>
        <CustomButton
          title="Add your first contact"
          icon="person-add-outline"
          onPress={() => router.push('/contacts/new')}
          style={styles.emptyButton}
        />
      </View>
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
        style={styles.plusButton}
        onPress={() => setModalVisible(true)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Create tag"
      >
        <Ionicons name="add" size={wp(5)} color="#fff" />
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
              return (
                <AnimatedTagFilterChip
                  label={tag.name}
                  borderColor={tag.color || theme.colors.primary}
                  backgroundColor={isSelected ? tag.color || theme.colors.primary : 'transparent'}
                  textColor={isSelected ? '#fff' : theme.colors.textLight}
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
        {/* right-edge fade */}
        {allTags.length > 0 && (
          <LinearGradient
            colors={["rgba(255, 255, 255, 0)", "rgba(255, 255, 255, 1)"]}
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
        <View style={styles.titleContainer}>
          <Text style={styles.title}>Contacts</Text>
          <View style={styles.titleActions}>
            <TouchableOpacity
              style={styles.actionButton}
              onPress={() => router.push('/contacts/requests')}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={
                pendingCount > 0 ? `Contact requests, ${pendingCount} pending` : 'Contact requests'
              }
            >
              <Ionicons 
                name="people-outline" 
                size={wp(7)} 
                color={theme.colors.text}
              />
              {pendingCount > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{pendingCount}</Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.actionButton}
              onPress={() => router.push('/contacts/new')}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Add contact"
            >
              <Ionicons 
              name="add" 
              size={wp(8)} 
              color={theme.colors.text} 
              />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.searchRow}>
          <TextInput
            style={styles.searchInput}
            placeholder="Search your contacts..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholderTextColor={theme.colors.textLight}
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
  ...tagStripStyles,
  container: {
    flex: 1,
    paddingTop: wp(5),
  },
  titleContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: wp(12),
    marginBottom: wp(4),
    paddingHorizontal: wp(5),
  },
  title: {
    fontSize: wp(9),
    fontWeight: '600',
    color: theme.colors.text,
  },
  titleActions: {
    flexDirection: 'row',
    gap: wp(0),
  },
  actionButton: {
    paddingHorizontal: wp(3),
    paddingVertical: wp(2),
    borderRadius: wp(2),
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  addButton: {
    backgroundColor: theme.colors.primary,
  },
  actionButtonText: {
    color: '#fff',
    fontWeight: '600',
  },
  badge: {
    backgroundColor: theme.colors.error,
    borderRadius: wp(4),
    minWidth: wp(4),
    height: wp(4),
    alignItems: 'center',
    justifyContent: 'center',
    position: 'absolute',
    top: -wp(1),
    right: -wp(1),
    paddingHorizontal: wp(1),
  },
  badgeText: {
    color: '#fff',
    fontSize: wp(3),
    fontWeight: '600',
  },
  header: {
    marginBottom: wp(4),
    paddingHorizontal: wp(5),
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: wp(1.5),
    marginHorizontal: wp(5),
    gap: wp(2),
  },
  searchInput: {
    flex: 1,
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: wp(2),
    padding: wp(3),
    fontSize: wp(4),
    color: theme.colors.text,
  },
  listContent: {
    paddingBottom: wp(3),
  },
  listContentEmpty: {
    flexGrow: 1,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: wp(10),
    paddingVertical: wp(12),
    gap: wp(2),
  },
  emptyTitle: {
    fontSize: wp(4.8),
    fontWeight: '600',
    color: theme.colors.text,
    textAlign: 'center',
  },
  emptyText: {
    fontSize: wp(3.8),
    color: theme.colors.textLight,
    textAlign: 'center',
  },
  emptyButton: {
    marginTop: wp(3),
    minWidth: wp(55),
  },
});

export default Contacts; 