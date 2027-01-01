import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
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
  const [region, setRegion] = useState('');
  const [country, setCountry] = useState('');
  const [organization, setOrganization] = useState('');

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
      region,
      country,
      organization,
    })
  ), [searchQuery, selectedTags, manualOnly, ageMin, ageMax, location, region, country, organization]);
  const filteredContacts = useMemo(
    () => contacts.filter(filterContacts),
    [contacts, filterContacts]
  );

  const hasFilters = searchQuery.trim() !== ''
    || selectedTags.length > 0
    || manualOnly
    || ageMin.trim() !== ''
    || ageMax.trim() !== ''
    || location.trim() !== ''
    || region.trim() !== ''
    || country.trim() !== ''
    || organization.trim() !== '';

  const clearFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedTags([]);
    setManualOnly(false);
    setAgeMin('');
    setAgeMax('');
    setLocation('');
    setRegion('');
    setCountry('');
    setOrganization('');
  }, []);

  return {
    searchQuery, setSearchQuery, selectedTags, setSelectedTags, toggleTag,
    manualOnly, setManualOnly, ageMin, setAgeMin, ageMax, setAgeMax,
    location, setLocation, region, setRegion, country, setCountry,
    organization, setOrganization, filteredContacts, hasFilters, clearFilters,
  };
}

const ContactFilters = ({ filters }) => {
  const {
    searchQuery, setSearchQuery, selectedTags, setSelectedTags, toggleTag,
    manualOnly, setManualOnly, ageMin, setAgeMin, ageMax, setAgeMax,
    location, setLocation, region, setRegion, country, setCountry,
    organization, setOrganization,
  } = filters;
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [modalVisible, setModalVisible] = useState(false);
  const [filterVisible, setFilterVisible] = useState(false);
  const [tagEditVisible, setTagEditVisible] = useState(false);
  const [tagEditTarget, setTagEditTarget] = useState(null);
  const extraFiltersOn = manualOnly || ageMin.trim() !== '' || ageMax.trim() !== ''
    || location.trim() !== '' || region.trim() !== '' || country.trim() !== ''
    || organization.trim() !== '';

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
            <ScrollView bounces={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle} accessibilityRole="header">Filters</Text>
              <Pressable
                onPress={() => setManualOnly((on) => !on)}
                style={styles.checkRow}
                accessibilityRole="checkbox"
                accessibilityLabel="Manual contacts"
                accessibilityState={{ checked: manualOnly }}
              >
                <Ionicons
                  name={manualOnly ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={manualOnly ? theme.colors.primaryDark : theme.colors.textLight}
                />
                <Text style={styles.checkLabel}>Manual contacts</Text>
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
              <TextInput
                style={styles.cityInput}
                placeholder="State"
                value={region}
                onChangeText={setRegion}
                placeholderTextColor={theme.colors.placeholder}
                accessibilityLabel="Filter by state"
                autoCorrect={false}
                autoCapitalize="words"
                {...textInputKeyboardProps({ returnKeyType: 'search' })}
              />
              <TextInput
                style={styles.cityInput}
                placeholder="Country"
                value={country}
                onChangeText={setCountry}
                placeholderTextColor={theme.colors.placeholder}
                accessibilityLabel="Filter by country"
                autoCorrect={false}
                autoCapitalize="words"
                {...textInputKeyboardProps({ returnKeyType: 'search' })}
              />
              <TextInput
                style={styles.cityInput}
                placeholder="Organization"
                value={organization}
                onChangeText={setOrganization}
                placeholderTextColor={theme.colors.placeholder}
                accessibilityLabel="Filter by organization"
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
                    setRegion('');
                    setCountry('');
                    setOrganization('');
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
            </ScrollView>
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
    maxHeight: '80%',
  },
  modalTitle: {
    ...theme.typography.subheading,
    fontWeight: theme.fonts.bold,
    color: theme.colors.text,
    marginBottom: spacing.md,
  },
  checkRow: {
    minHeight: theme.hitTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  checkLabel: {
    ...theme.typography.body,
    color: theme.colors.text,
  },
  ageRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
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
    marginBottom: spacing.md,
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
