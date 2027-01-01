import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { screenPadding, spacing, useTheme } from '../../constants/theme';
import { contactMatchesFilters } from '../../helpers/contactFilters';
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
  const [manualOnly, setManualOnly] = useState(false);
  const [ageMin, setAgeMin] = useState('');
  const [ageMax, setAgeMax] = useState('');
  const [location, setLocation] = useState('');

  const toggleTag = (tag) => {
    setSelectedTags(prev =>
      prev.includes(tag)
        ? prev.filter(t => t !== tag)
        : [tag, ...prev]
    );
  };

  const filterContacts = useCallback((contact) => (
    contactMatchesFilters(contact, {
      searchQuery,
      selectedTags,
      manualOnly,
      ageMin,
      ageMax,
      location,
    })
  ), [searchQuery, selectedTags, manualOnly, ageMin, ageMax, location]);
  const filteredContacts = useMemo(
    () => contacts.filter(filterContacts),
    [contacts, filterContacts]
  );

  const hasFilters = searchQuery.trim() !== ''
    || selectedTags.length > 0
    || manualOnly
    || ageMin.trim() !== ''
    || ageMax.trim() !== ''
    || location.trim() !== '';

  const clearFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedTags([]);
    setManualOnly(false);
    setAgeMin('');
    setAgeMax('');
    setLocation('');
  }, []);

  return {
    searchQuery, setSearchQuery, selectedTags, setSelectedTags, toggleTag,
    manualOnly, setManualOnly, ageMin, setAgeMin, ageMax, setAgeMax,
    location, setLocation, filteredContacts, hasFilters, clearFilters,
  };
}

const ContactFilters = ({ filters }) => {
  const {
    searchQuery, setSearchQuery, selectedTags, setSelectedTags, toggleTag,
    manualOnly, setManualOnly, ageMin, setAgeMin, ageMax, setAgeMax,
    location, setLocation,
  } = filters;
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

      <View style={styles.extraFilters}>
        <Pressable
          onPress={() => setManualOnly((on) => !on)}
          style={[styles.manualChip, manualOnly && styles.manualChipOn]}
          accessibilityRole="button"
          accessibilityLabel="Manual contacts"
          accessibilityState={{ selected: manualOnly }}
        >
          <Text style={[styles.manualChipText, manualOnly && styles.manualChipTextOn]}>Manual</Text>
        </Pressable>
        <TextInput
          style={styles.ageInput}
          placeholder="Min age"
          value={ageMin}
          onChangeText={(text) => setAgeMin(text.replace(/\D/g, '').slice(0, 3))}
          placeholderTextColor={theme.colors.placeholder}
          keyboardType="number-pad"
          accessibilityLabel="Minimum age"
          {...textInputKeyboardProps()}
        />
        <TextInput
          style={styles.ageInput}
          placeholder="Max age"
          value={ageMax}
          onChangeText={(text) => setAgeMax(text.replace(/\D/g, '').slice(0, 3))}
          placeholderTextColor={theme.colors.placeholder}
          keyboardType="number-pad"
          accessibilityLabel="Maximum age"
          {...textInputKeyboardProps()}
        />
        <TextInput
          style={styles.cityInput}
          placeholder="City"
          value={location}
          onChangeText={setLocation}
          placeholderTextColor={theme.colors.placeholder}
          accessibilityLabel="Filter by city"
          autoCorrect={false}
          autoCapitalize="words"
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
  extraFilters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: screenPadding,
    marginBottom: spacing.sm,
  },
  manualChip: {
    minHeight: theme.hitTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.backgroundSecondary,
  },
  manualChipOn: {
    borderColor: theme.colors.primaryDark,
    backgroundColor: theme.colors.primaryLight,
  },
  manualChipText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
  },
  manualChipTextOn: {
    color: theme.colors.primaryDark,
  },
  ageInput: {
    width: 72,
    minHeight: theme.hitTarget,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.sm,
  },
  cityInput: {
    flexGrow: 1,
    flexBasis: 120,
    minHeight: theme.hitTarget,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.sm,
  },
});

export default ContactFilters;
