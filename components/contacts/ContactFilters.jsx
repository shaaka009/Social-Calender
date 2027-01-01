import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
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
  const [filterVisible, setFilterVisible] = useState(false);
  const [tagEditVisible, setTagEditVisible] = useState(false);
  const [tagEditTarget, setTagEditTarget] = useState(null);
  const extraFiltersOn = manualOnly || ageMin.trim() !== '' || ageMax.trim() !== '' || location.trim() !== '';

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
      <View style={styles.searchLine}>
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
        <Pressable
          onPress={() => setFilterVisible(true)}
          style={({ pressed }) => [styles.filterButton, extraFiltersOn && styles.filterButtonOn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={extraFiltersOn ? 'Filters, on' : 'Filters'}
          accessibilityState={{ selected: extraFiltersOn }}
        >
          <Ionicons
            name="options-outline"
            size={22}
            color={extraFiltersOn ? theme.colors.primaryDark : theme.colors.text}
          />
        </Pressable>
      </View>

      <Modal visible={filterVisible} transparent animationType="fade" onRequestClose={() => setFilterVisible(false)}>
        <View style={styles.backdrop} accessibilityViewIsModal>
          <Pressable
            style={StyleSheet.absoluteFillObject}
            onPress={() => setFilterVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
          />
          <View style={styles.card}>
            <Text style={styles.modalTitle} accessibilityRole="header">Filters</Text>
            <Pressable
              onPress={() => setManualOnly((on) => !on)}
              style={[styles.manualChip, manualOnly && styles.manualChipOn]}
              accessibilityRole="button"
              accessibilityLabel="Manual contacts"
              accessibilityState={{ selected: manualOnly }}
            >
              <Text style={[styles.manualChipText, manualOnly && styles.manualChipTextOn]}>Manual</Text>
            </Pressable>
            <View style={styles.ageRow}>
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
            </View>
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
            <View style={styles.modalActions}>
              <Pressable
                style={styles.actionButton}
                onPress={() => {
                  setManualOnly(false);
                  setAgeMin('');
                  setAgeMax('');
                  setLocation('');
                }}
                accessibilityRole="button"
                accessibilityLabel="Clear filters"
              >
                <Text style={styles.clearText}>Clear</Text>
              </Pressable>
              <Pressable
                style={styles.actionButton}
                onPress={() => setFilterVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Done"
              >
                <Text style={styles.doneText}>Done</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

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
  searchLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: screenPadding,
    marginBottom: spacing.sm,
  },
  searchRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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
  filterButton: {
    minWidth: theme.hitTarget,
    minHeight: theme.hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.backgroundSecondary,
  },
  filterButtonOn: {
    backgroundColor: theme.colors.primaryLight,
  },
  backdrop: {
    flex: 1,
    backgroundColor: theme.colors.overlay,
    justifyContent: 'center',
    padding: spacing.xxl,
  },
  card: {
    backgroundColor: theme.colors.elevated,
    borderRadius: theme.radius.lg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  modalTitle: {
    ...theme.typography.subheading,
    fontWeight: theme.fonts.bold,
    color: theme.colors.text,
  },
  manualChip: {
    minHeight: theme.hitTarget,
    justifyContent: 'center',
    alignSelf: 'flex-start',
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
  ageRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  ageInput: {
    flex: 1,
    minHeight: theme.hitTarget,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.sm,
  },
  cityInput: {
    minHeight: theme.hitTarget,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.sm,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  actionButton: {
    minHeight: theme.hitTarget,
    minWidth: 64,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearText: {
    ...theme.typography.body,
    color: theme.colors.textLight,
  },
  doneText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.primaryDark,
  },
});

export default ContactFilters;
