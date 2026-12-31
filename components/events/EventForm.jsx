import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { EVENT_TYPES } from '../../constants/eventTypes';
import { screenPadding, spacing, tagPill, useTheme } from '../../constants/theme';
import { getPersonAvatarColors, getPersonInitials } from '../../helpers/avatar';
import { suggestedEventTag } from '../../helpers/eventTags';
import { readableTextOn } from '../../helpers/color';
import useContacts from '../../helpers/useContacts';
import { useTags } from '../../helpers/useTags';
import CustomInput from '../CustomInput';
import DateRangePicker from '../DateRangePicker';
import { textInputKeyboardProps } from '../KeyboardDoneAccessory';
import CreateTagModal from '../tags/CreateTagModal';
import { acceptedPeopleOptions, personFullName } from './eventPeople';

const AVATAR_SIZE = 64;
const TAG_CHIP_HEIGHT = 32;

const dateKey = (d) => (d ? `${d.noYear ? '0000' : d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` : null);
const sortedIds = (ids) => [...(ids || [])].sort((a, b) => (a > b ? 1 : a < b ? -1 : 0));

/** Comparable string of the user-visible form values, for unsaved-changes checks. */
export const eventFormSnapshot = (form) => JSON.stringify({
  title: (form.title || '').trim(),
  type: form.type,
  notes: (form.notes || '').trim(),
  guestNote: (form.guest_note || '').trim(),
  start: dateKey(form.start_date),
  end: dateKey(form.end_date),
  people: sortedIds(form.people_ids),
  tags: sortedIds(form.tag_ids),
});

/**
 * Fields shared by the new/edit event screens. The screen owns `form` state and
 * submission; `extraPeople` keeps people already on the event selectable even if
 * they aren't in the loaded contacts, such as the owner themself.
 */
const EventForm = ({ form, setForm, extraPeople, autoTag = false, inviteWhenCreated = false }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { height: screenHeight } = useWindowDimensions();
  const { data: contacts = [] } = useContacts();
  const { data: tags = [] } = useTags();

  const peopleOptions = useMemo(() => {
    const options = acceptedPeopleOptions(contacts);
    const known = new Set(options.map((o) => o.personId));
    (extraPeople || []).forEach((person) => {
      if (person?.id == null || known.has(person.id)) return;
      known.add(person.id);
      options.push({ key: String(person.id), personId: person.id, person, name: personFullName(person) });
    });
    return options;
  }, [contacts, extraPeople]);

  const [searchQuery, setSearchQuery] = useState('');
  const [showContacts, setShowContacts] = useState(false);
  const filteredContacts = useMemo(() => {
    const searchLower = searchQuery.trim().toLowerCase();
    if (!searchLower) return peopleOptions;
    return peopleOptions.filter((option) => (
      option.name.toLowerCase().includes(searchLower)
      || personFullName(option.person).toLowerCase().includes(searchLower)
    ));
  }, [peopleOptions, searchQuery]);
  // While searching show matches; otherwise just the people already selected.
  const displayedContacts = useMemo(
    () => (showContacts ? filteredContacts : peopleOptions.filter((o) => form.people_ids.includes(o.personId))),
    [peopleOptions, filteredContacts, form.people_ids, showContacts]
  );

  const togglePerson = useCallback((personId) => {
    setForm((prev) => ({
      ...prev,
      people_ids: prev.people_ids.includes(personId)
        ? prev.people_ids.filter((pid) => pid !== personId)
        : [...prev.people_ids, personId],
    }));
  }, [setForm]);

  const [tagTouched, setTagTouched] = useState(false);
  const tagSuggestion = useMemo(() => {
    if (!autoTag || form.people_ids.length === 0) return null;
    const selected = contacts.filter((conn) => form.people_ids.includes(conn?.target?.id));
    return suggestedEventTag(selected.map((conn) => conn.tags || []));
  }, [autoTag, contacts, form.people_ids]);

  useEffect(() => {
    if (!autoTag || tagTouched) return;
    const match = tagSuggestion ? tags.find((tag) => tag.name === tagSuggestion.name) : null;
    const nextIds = match ? [match.id] : [];
    setForm((prev) => {
      if (prev.tag_ids.length === nextIds.length && prev.tag_ids.every((id, index) => id === nextIds[index])) return prev;
      return { ...prev, tag_ids: nextIds };
    });
  }, [autoTag, tagTouched, tagSuggestion, tags, setForm]);

  const toggleTag = useCallback((tagId) => {
    setTagTouched(true);
    setForm((prev) => ({
      ...prev,
      tag_ids: prev.tag_ids.includes(tagId)
        ? prev.tag_ids.filter((tid) => tid !== tagId)
        : [...prev.tag_ids, tagId],
    }));
  }, [setForm]);

  const [tagModalVisible, setTagModalVisible] = useState(false);
  const handleTagCreated = useCallback((tag) => {
    if (tag?.id == null) return;
    setTagTouched(true);
    setForm((prev) => (
      prev.tag_ids.includes(tag.id) ? prev : { ...prev, tag_ids: [...prev.tag_ids, tag.id] }
    ));
  }, [setForm]);

  const [typeSheetVisible, setTypeSheetVisible] = useState(false);
  const sheetAnim = useState(() => new Animated.Value(screenHeight))[0];
  const openTypeSheet = () => {
    sheetAnim.setValue(screenHeight);
    setTypeSheetVisible(true);
    Animated.timing(sheetAnim, { toValue: 0, duration: 500, useNativeDriver: true }).start();
  };
  const closeTypeSheet = () => {
    Animated.timing(sheetAnim, { toValue: screenHeight, duration: 300, useNativeDriver: true })
      .start(() => setTypeSheetVisible(false));
  };

  const selectedType = EVENT_TYPES.find((t) => t.value === form.type);
  const selectedTypeLabel = selectedType?.label;

  return (
    <>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">Event details</Text>
          <CustomInput
            label="Title"
            value={form.title}
            onChangeText={(text) => setForm((prev) => ({ ...prev, title: text }))}
            placeholder="Enter event title"
            autoCapitalize="sentences"
          />

          <Text style={styles.label}>Event type</Text>
          <Pressable
            style={({ pressed }) => [styles.selector, pressed && styles.pressed]}
            onPress={openTypeSheet}
            accessibilityRole="button"
            accessibilityLabel={`Event type, ${selectedTypeLabel || 'not set'}`}
            accessibilityHint="Opens the list of event types"
          >
            <View style={styles.selectorValue}>
              {selectedType?.icon ? (
                <Ionicons name={selectedType.icon} size={20} color={theme.colors.text} />
              ) : null}
              <Text style={styles.selectorText}>{selectedTypeLabel}</Text>
            </View>
            <Ionicons name="chevron-down" size={20} color={theme.colors.textLight} />
          </Pressable>

          <DateRangePicker
            label="Date(s)"
            startDate={form.start_date}
            endDate={form.end_date}
            onChange={({ start_date, end_date }) => setForm((prev) => ({ ...prev, start_date, end_date }))}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">People</Text>
          <Text style={styles.sectionSubtitle}>
            {inviteWhenCreated
              ? 'Optional. Only accepted connections. Invites are sent when the event is created.'
              : 'Optional. Only accepted connections. Invite them after saving.'}
          </Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search contacts"
            placeholderTextColor={theme.colors.placeholder}
            accessibilityLabel="Search contacts"
            value={searchQuery}
            onChangeText={(text) => { setSearchQuery(text); setShowContacts(true); }}
            onFocus={() => setShowContacts(true)}
            {...textInputKeyboardProps({ returnKeyType: 'search' })}
          />

          {(showContacts || form.people_ids.length > 0) && (
            <View style={styles.grid}>
              {displayedContacts.map((option) => {
                const selected = form.people_ids.includes(option.personId);
                const { person } = option;
                const avatarColors = getPersonAvatarColors(person);
                return (
                  <Pressable
                    key={option.key}
                    style={({ pressed }) => [styles.gridItem, pressed && styles.pressed]}
                    onPress={() => togglePerson(option.personId)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={option.name}
                  >
                    <View>
                      {person.profile_picture_url ? (
                        <Image source={{ uri: person.profile_picture_url }} style={styles.gridAvatar} />
                      ) : (
                        <View style={[styles.gridAvatar, styles.gridAvatarPlaceholder, { backgroundColor: avatarColors.bg }]}>
                          <Text style={[styles.gridAvatarText, { color: avatarColors.fg }]}>
                            {getPersonInitials(person)}
                          </Text>
                        </View>
                      )}
                      {selected && (
                        <Ionicons name="checkmark-circle" size={24} color={theme.colors.successText} style={styles.checkIcon} />
                      )}
                    </View>
                    <Text style={styles.gridName} numberOfLines={1}>{option.name}</Text>
                  </Pressable>
                );
              })}
              {showContacts && displayedContacts.length === 0 ? (
                <Text style={styles.sectionSubtitle}>No matching connections</Text>
              ) : null}
            </View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">Tags</Text>
          <Text style={styles.sectionSubtitle}>
            {autoTag && !tagTouched && form.people_ids.length > 0
              ? (tagSuggestion
                ? `Tagged ${tagSuggestion.name} because ${tagSuggestion.reason === 'shared' ? 'the selected people share that tag' : 'more of the selected people are under that tag'}. You can change it.`
                : 'Left the tag unset because none of the selected people have a tag.')
              : 'Add tags to help organize your events'}
          </Text>
          <View style={styles.tagsRow}>
            <Pressable
              style={({ pressed }) => [styles.plusButton, pressed && styles.pressed]}
              onPress={() => setTagModalVisible(true)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Create tag"
            >
              <Ionicons name="add" size={24} color={theme.colors.onPrimary} />
            </Pressable>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tagsContainer}
              keyboardShouldPersistTaps="handled"
            >
              {tags.map((tag) => {
                const selected = form.tag_ids.includes(tag.id);
                const tagColor = tag.color || theme.colors.textLight;
                return (
                  <Pressable
                    key={tag.id}
                    hitSlop={6}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={`Tag ${tag.name}`}
                    onPress={() => toggleTag(tag.id)}
                    style={[styles.tagChip, { backgroundColor: selected ? tagColor : 'transparent', borderColor: tagColor }]}
                  >
                    <Text style={[styles.tagText, { color: selected ? readableTextOn(tagColor) : theme.colors.textLight }]}>
                      {tag.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
          <CreateTagModal
            visible={tagModalVisible}
            onClose={() => setTagModalVisible(false)}
            onCreated={handleTagCreated}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">Notes</Text>
          <CustomInput
            label="Notes"
            value={form.notes}
            onChangeText={(text) => setForm((prev) => ({ ...prev, notes: text }))}
            placeholder="Add notes about this event"
            helper="Only you can see these notes."
            autoCapitalize="sentences"
            multiline
            numberOfLines={4}
            style={styles.notesInput}
          />
          <CustomInput
            label="Note for guests"
            value={form.guest_note}
            onChangeText={(text) => setForm((prev) => ({ ...prev, guest_note: text }))}
            placeholder="Add details for invited guests"
            helper="Optional. Invited guests can see this note."
            autoCapitalize="sentences"
            multiline
            numberOfLines={3}
            style={styles.notesInput}
          />
        </View>
      </ScrollView>

      <Modal visible={typeSheetVisible} animationType="fade" transparent onRequestClose={closeTypeSheet}>
        <Pressable
          style={styles.sheetBackdrop}
          onPress={closeTypeSheet}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        />
        <Animated.View style={[styles.sheetContainer, { transform: [{ translateY: sheetAnim }] }]}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle} accessibilityRole="header">Event type</Text>
          {EVENT_TYPES.map((type) => {
            const selected = form.type === type.value;
            return (
              <Pressable
                key={type.value}
                style={({ pressed }) => [styles.sheetOption, pressed && styles.pressed]}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  setForm((prev) => ({ ...prev, type: type.value }));
                  closeTypeSheet();
                }}
              >
                <Ionicons name={type.icon} size={20} color={selected ? theme.colors.primaryDark : theme.colors.text} />
                <Text style={[styles.sheetOptionText, selected && styles.sheetOptionTextSelected]}>{type.label}</Text>
                {selected ? <Ionicons name="checkmark" size={20} color={theme.colors.primaryDark} /> : null}
              </Pressable>
            );
          })}
        </Animated.View>
      </Modal>
    </>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: screenPadding,
    paddingBottom: spacing.huge,
    gap: spacing.xxl,
  },
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    ...theme.typography.subheading,
    color: theme.colors.text,
  },
  sectionSubtitle: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
  },
  label: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fonts.medium,
    color: theme.colors.text,
    marginTop: spacing.sm,
  },
  selector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: theme.input.height,
    paddingHorizontal: theme.input.paddingHorizontal,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.backgroundSecondary,
    marginBottom: spacing.md,
  },
  selectorValue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
  },
  selectorText: {
    ...theme.typography.body,
    color: theme.colors.text,
  },
  pressed: {
    opacity: 0.6,
  },
  searchInput: {
    minHeight: theme.input.height,
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.sm,
    paddingHorizontal: theme.input.paddingHorizontal,
    paddingVertical: theme.input.paddingVertical,
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: spacing.sm,
    rowGap: spacing.lg,
  },
  gridItem: {
    width: '33.33%',
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
  },
  gridAvatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
  },
  gridAvatarPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  gridAvatarText: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fonts.semibold,
  },
  checkIcon: {
    position: 'absolute',
    right: -spacing.xs,
    bottom: -spacing.xs,
    backgroundColor: theme.colors.background,
    borderRadius: 12,
    overflow: 'hidden',
  },
  gridName: {
    ...theme.typography.caption,
    marginTop: spacing.xs,
    color: theme.colors.text,
  },
  tagsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  plusButton: {
    backgroundColor: theme.colors.primary,
    width: TAG_CHIP_HEIGHT,
    height: TAG_CHIP_HEIGHT,
    borderRadius: TAG_CHIP_HEIGHT / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagsContainer: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  tagChip: {
    ...tagPill,
    borderWidth: 1,
  },
  tagText: {
    fontSize: theme.fontSize.sm,
  },
  notesInput: {
    minHeight: 120,
    textAlignVertical: 'top',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: theme.colors.overlay,
  },
  sheetContainer: {
    backgroundColor: theme.colors.elevated,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxxl,
    paddingHorizontal: screenPadding,
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    position: 'absolute',
    bottom: 0,
    width: '100%',
  },
  sheetHandle: {
    width: 48,
    height: 4,
    backgroundColor: theme.colors.border,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  sheetTitle: {
    ...theme.typography.label,
    color: theme.colors.textLight,
    marginBottom: spacing.xs,
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: theme.hitTarget,
  },
  sheetOptionText: {
    flex: 1,
    fontSize: theme.fontSize.lg,
    color: theme.colors.text,
  },
  sheetOptionTextSelected: {
    fontWeight: theme.fonts.semibold,
    color: theme.colors.primaryDark,
  },
});

export default EventForm;
