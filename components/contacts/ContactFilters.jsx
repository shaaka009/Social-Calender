import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { screenPadding, spacing, useTheme } from '../../constants/theme';
import { tagStripStyles } from '../../helpers/tagStripStyles';
import { useTags } from '../../helpers/useTags';
import { textInputKeyboardProps } from '../KeyboardDoneAccessory';
import CreateTagModal from '../tags/CreateTagModal';
import TagEditModal from '../tags/TagEditModal';
import TagFilterRow from '../tags/TagFilterRow';

/** Search and tag filter state for contacts. Pass the result to <ContactFilters />. */
export function useContactFilters(contacts) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState([]);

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

  const hasFilters = searchQuery.trim() !== '' || selectedTags.length > 0;

  const clearFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedTags([]);
  }, []);

  return { searchQuery, setSearchQuery, selectedTags, setSelectedTags, toggleTag, filteredContacts, hasFilters, clearFilters };
}

const ContactFilters = ({ filters }) => {
  const { searchQuery, setSearchQuery, selectedTags, setSelectedTags, toggleTag } = filters;
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [modalVisible, setModalVisible] = useState(false);
  const [tagEditVisible, setTagEditVisible] = useState(false);
  const [tagEditTarget, setTagEditTarget] = useState(null);

  const { data: allTags = [] } = useTags();

  const handleTagFilterAfterEdit = (updated) => {
    if (!tagEditTarget) return;
    const oldName = tagEditTarget.name;
    if (updated == null) {
      setSelectedTags((prev) => prev.filter((t) => t !== oldName));
      return;
    }
    const newName = updated.name;
    setSelectedTags((prev) => prev.map((t) => (t === oldName ? newName : t)));
  };

  return (
    <>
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
    </>
  );
};

const createStyles = (theme) => StyleSheet.create({
  ...tagStripStyles(theme),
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
});

export default ContactFilters;
