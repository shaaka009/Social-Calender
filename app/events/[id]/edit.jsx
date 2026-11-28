import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Dimensions, FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Toast from 'react-native-root-toast';
import CustomButton from '../../../components/CustomButton';
import CustomInput from '../../../components/CustomInput';
import DateRangePicker from '../../../components/DateRangePicker';
import { acceptedPeopleOptions, personFullName } from '../../../components/events/eventPeople';
import useEventDetail, { eventDetailKey, isVirtualEventId } from '../../../components/events/useEventDetail';
import ScreenState from '../../../components/ScreenState';
import ScreenWrapper from '../../../components/ScreenWrapper';
import CreateTagModal from '../../../components/tags/CreateTagModal';
import { EVENT_TYPES } from '../../../constants/eventTypes';
import { theme } from '../../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../../helpers/api';
import { getPersonAvatarColors, getPersonInitials } from '../../../helpers/avatar';
import { parseDateLocal, wp } from '../../../helpers/common';
import useContacts from '../../../helpers/useContacts';
import { useOneShot, useSubmitGuard } from '../../../helpers/useSubmitGuard';
import { useTags } from '../../../helpers/useTags';

const EditEventScreen = () => {
  const { id } = useLocalSearchParams();
  const eventId = Array.isArray(id) ? id[0] : id;
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();

  // Form state (declare BEFORE using in displayedContacts)
  const [formData, setFormData] = useState({
    title: '',
    start_date: new Date(),
    end_date: null,
    type: 'general',
    people_ids: [],
    tag_ids: [],
    notes: '',
  });

  // Contacts & tags data
  const { data: contacts = [] } = useContacts();
  const { data: tags = [] } = useTags();
  const { data: event, isLoading, error, refetch } = useEventDetail(eventId);

  // Accepted connections, plus anyone already on the event who no longer is
  // (so they stay visible and can be removed).
  const peopleOptions = useMemo(() => {
    const options = acceptedPeopleOptions(contacts);
    const known = new Set(options.map((o) => o.personId));
    (event?.people || []).forEach((person) => {
      if (person?.id == null || known.has(person.id)) return;
      known.add(person.id);
      options.push({ key: String(person.id), personId: person.id, person, name: personFullName(person) });
    });
    return options;
  }, [contacts, event?.people]);

  // UI states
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

  // Contacts to display in grid: if user is actively searching (showContacts) use filtered list,
  // otherwise show currently selected contacts so they are visible on initial load.
  const displayedContacts = useMemo(
    () => (showContacts ? filteredContacts : peopleOptions.filter((o) => formData.people_ids.includes(o.personId))),
    [peopleOptions, filteredContacts, formData.people_ids, showContacts]
  );

  const togglePersonSelection = useCallback((personId, currentlySelected) => {
    setFormData((prev) => ({
      ...prev,
      people_ids: currentlySelected
        ? prev.people_ids.filter((id) => id !== personId)
        : [...prev.people_ids, personId],
    }));
  }, []);

  const renderContactItem = useCallback(({ item: option }) => {
    const selected = formData.people_ids.includes(option.personId);
    const person = option.person;
    const avatarColors = getPersonAvatarColors(person);
    const initials = getPersonInitials(person);
    return (
      <TouchableOpacity
        style={styles.gridItem}
        onPress={() => togglePersonSelection(option.personId, selected)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={option.name}
      >
        <View style={styles.avatarWrapper}>
          {person.profile_picture_url ? (
            <Image source={{ uri: person.profile_picture_url }} style={styles.gridAvatar} />
          ) : (
            <View style={[styles.gridAvatar, styles.gridAvatarPlaceholder, { backgroundColor: avatarColors.bg }]}>
              <Text style={[styles.gridAvatarText, { color: avatarColors.fg }]}>{initials}</Text>
            </View>
          )}
          {selected && (
            <Ionicons name="checkmark-circle" size={wp(6)} color={theme.colors.success} style={styles.checkIcon} />
          )}
        </View>
        <Text style={styles.gridName} numberOfLines={1}>{option.name}</Text>
      </TouchableOpacity>
    );
  }, [formData.people_ids, togglePersonSelection]);

  const [modalVisible, setModalVisible] = useState(false);
  const handleTagCreated = useCallback((tag) => {
    if (tag?.id == null) return;
    setFormData((prev) => (
      prev.tag_ids.includes(tag.id) ? prev : { ...prev, tag_ids: [...prev.tag_ids, tag.id] }
    ));
  }, []);

  // Bottom sheet for event type selection (same as AddEvent)
  const [typeSheetVisible, setTypeSheetVisible] = useState(false);
  const SCREEN_HEIGHT = Dimensions.get('window').height;
  const sheetAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  const openTypeSheet = () => {
    sheetAnim.setValue(SCREEN_HEIGHT);
    setTypeSheetVisible(true);
    Animated.timing(sheetAnim, {
      toValue: 0,
      duration: 500,
      useNativeDriver: true,
    }).start();
  };

  const closeTypeSheet = () => {
    Animated.timing(sheetAnim, {
      toValue: SCREEN_HEIGHT,
      duration: 300,
      useNativeDriver: true,
    }).start(() => setTypeSheetVisible(false));
  };

  // Populate the form once per event so background refetches don't wipe edits.
  const initializedForId = useRef(null);
  useEffect(() => {
    if (!event || initializedForId.current === String(event.id)) return;
    initializedForId.current = String(event.id);
    setFormData({
      title: event.title || '',
      start_date: parseDateLocal(event.start_date) || new Date(),
      end_date: event.end_date ? parseDateLocal(event.end_date) : null,
      type: event.type || 'general',
      people_ids: (event.people || []).map((p) => p?.id).filter((pid) => pid != null),
      tag_ids: (event.tags || []).map((t) => t?.id).filter((tid) => tid != null),
      notes: event.notes || '',
    });
  }, [event]);

  const handleSave = () => run(async () => {
    if (!formData.title.trim()) {
      Toast.show('Please enter a title', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.error,
      });
      return;
    }

    try {
      // Prepare data for API
      const format = (d) => {
        if (!d) return null;
        if (formData.type === 'birthday' && d.noYear) {
          return `0000-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };

      const apiData = {
        title: formData.title.trim(),
        start_date: format(formData.start_date),
        end_date: formData.end_date ? format(formData.end_date) : null,
        type: formData.type,
        notes: formData.notes.trim(),
        people_ids: formData.people_ids,
        tag_ids: formData.tag_ids,
      };

      await apiFetch(ENDPOINTS.EVENT_DETAIL(eventId), {
        method: 'PATCH',
        body: JSON.stringify(apiData),
      });

      // Show success toast
      Toast.show('Event updated successfully', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.success,
      });

      // Invalidate queries to refresh data
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: eventDetailKey(eventId) });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      // Navigate back
      goOnce(() => router.back());
    } catch (err) {
      const peopleError = Array.isArray(err?.data?.people_ids) ? err.data.people_ids[0] : err?.data?.people_ids;
      Toast.show(peopleError || err.message || 'Failed to update event', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.error,
      });
    }
  });

  if (isLoading) {
    return <ScreenState loading title="Edit Event" />;
  }
  if (error && (error.status === 404 || !event)) {
    return error.status === 404
      ? <ScreenState message="This event no longer exists." title="Edit Event" />
      : <ScreenState error={error} onRetry={refetch} title="Edit Event" />;
  }
  if (!event) {
    return <ScreenState message="This event no longer exists." title="Edit Event" />;
  }
  if (event.is_virtual || isVirtualEventId(eventId)) {
    return (
      <ScreenState
        title="Edit Event"
        message="Birthday events are generated from contacts. Edit the birthday from the contact's profile."
      />
    );
  }

  return (
    <ScreenWrapper>
      {/* Header */}
      <View style={styles.header}>
        <CustomButton
          title="Cancel"
          variant="text"
          onPress={() => goOnce(() => router.back())}
          disabled={isSubmitting}
          style={styles.headerButton}
        />
        <Text style={styles.title}>Edit Event</Text>
        <CustomButton
          title={isSubmitting ? "Saving..." : "Save"}
          variant="text"
          onPress={handleSave}
          disabled={isSubmitting}
          style={styles.headerButton}
        />
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {/* Basic Info */}
        <View style={styles.section}>
          <CustomInput
            label="Title"
            value={formData.title}
            onChangeText={(text) => setFormData(prev => ({ ...prev, title: text }))}
            placeholder="Enter event title"
          />

          {/* Event Type */}
          <Text style={styles.label}>Event Type</Text>
          <Pressable
            style={styles.selector}
            onPress={openTypeSheet}
          >
            <Text style={styles.selectorText}>{EVENT_TYPES.find(t=>t.value===formData.type)?.label}</Text>
            <Ionicons name="chevron-down" size={wp(5)} color={theme.colors.textLight} />
          </Pressable>

          {/* Date Picker */}
          <DateRangePicker
            label="Date(s)"
            startDate={formData.start_date}
            endDate={formData.end_date}
            onChange={({start_date,end_date})=>setFormData(prev=>({...prev,start_date,end_date}))}
          />
        </View>

        {/* Associated Contact */}
        <View style={styles.section}>
          <Text style={styles.label}>Associated Contacts</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search contacts"
            placeholderTextColor={theme.colors.textLight}
            value={searchQuery}
            onChangeText={text=>{setSearchQuery(text); setShowContacts(true);}}
            onFocus={()=>setShowContacts(true)}
          />

          {(showContacts || formData.people_ids.length>0) && (
            <View style={styles.gridContainer}>
              <FlatList
                data={displayedContacts}
                keyExtractor={(item) => item.key}
                renderItem={renderContactItem}
                numColumns={3}
                scrollEnabled={false}
                columnWrapperStyle={styles.gridRow}
                initialNumToRender={9}
                removeClippedSubviews
              />
            </View>
          )}
        </View>

        {/* Tags */}
        <View style={styles.section}>
          <Text style={styles.label}>Tags</Text>
          <View style={styles.tagsRow}>
            <Pressable
              style={styles.plusButton}
              onPress={() => setModalVisible(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Create tag"
            >
              <Ionicons name="add" size={wp(6)} color="#fff" />
            </Pressable>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tagsContainer}
              keyboardShouldPersistTaps="handled"
            >
              {tags.map(tag => (
                <Pressable
                  key={tag.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: formData.tag_ids.includes(tag.id) }}
                  onPress={() => setFormData(prev => ({
                    ...prev,
                    tag_ids: prev.tag_ids.includes(tag.id)
                      ? prev.tag_ids.filter(id => id !== tag.id)
                      : [...prev.tag_ids, tag.id]
                  }))}
                  style={[styles.tagButton, {
                    backgroundColor: formData.tag_ids.includes(tag.id) ? tag.color : 'transparent',
                    borderColor: tag.color,
                  }]}
                >
                  <Text style={[styles.tagText, { 
                    color: formData.tag_ids.includes(tag.id) ? '#fff' : theme.colors.textLight 
                  }]}>{tag.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          <CreateTagModal
            visible={modalVisible}
            onClose={() => setModalVisible(false)}
            onCreated={handleTagCreated}
          />
        </View>

        {/* Notes */}
        <View style={styles.section}>
          <CustomInput
            label="Notes"
            value={formData.notes}
            onChangeText={(text) => setFormData(prev => ({ ...prev, notes: text }))}
            placeholder="Add notes about this event"
            multiline
            numberOfLines={4}
            style={styles.notesInput}
          />
        </View>
      </ScrollView>

      {/* Bottom Sheet for Event Types */}
      <Modal
        visible={typeSheetVisible}
        animationType="fade"
        transparent
        onRequestClose={closeTypeSheet}
      >
        <Pressable style={styles.sheetBackdrop} onPress={closeTypeSheet} />
        <Animated.View style={[styles.sheetContainer, { transform: [{ translateY: sheetAnim }] }] }>
          <View style={styles.sheetHandle} />
          {EVENT_TYPES.map((type)=>(
            <TouchableOpacity
              key={type.value}
              style={styles.sheetOption}
              onPress={()=>{
                setFormData(prev=>({...prev,type:type.value}));
                closeTypeSheet();
              }}
            >
              <View style={styles.sheetOptionContent}>
                <Ionicons name={type.icon} size={wp(5)} color={formData.type === type.value ? theme.colors.primary : theme.colors.text} />
                <Text style={[styles.sheetOptionText, formData.type===type.value && styles.sheetOptionTextSelected]}>{type.label}</Text>
              </View>
            </TouchableOpacity>
          ))}
        </Animated.View>
      </Modal>
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: wp(4),
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  title: {
    fontSize: wp(5),
    fontWeight: '600',
    color: theme.colors.text,
  },
  headerButton: {
    minWidth: wp(20),
  },
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: wp(5),
    gap: wp(6),
  },
  section: {
    gap: wp(4),
  },
  label: {
    fontSize: wp(4),
    color: theme.colors.text,
    marginBottom: wp(2),
  },
  selector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: wp(3),
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: wp(2),
    backgroundColor: theme.colors.backgroundSecondary,
    marginBottom: wp(3),
  },
  selectorText: {
    fontSize: wp(4),
    color: theme.colors.text,
  },
  searchInput: {
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: wp(2),
    padding: wp(3),
    fontSize: wp(4),
    color: theme.colors.text,
    marginBottom: wp(3),
  },
  gridContainer:{
    width: '100%',
    marginTop: wp(3),
  },
  gridRow: {
    justifyContent: 'space-between',
    gap: wp(3),
    marginBottom: wp(4),
  },
  gridItem:{
    width: '30%',
    alignItems:'center',
    marginBottom: wp(4),
  },
  avatarWrapper:{
    position:'relative',
  },
  checkIcon:{
    position:'absolute',
    right:-wp(1),
    bottom:-wp(1),
    backgroundColor:'#fff',
    borderRadius: wp(3),
  },
  gridAvatar:{
    width: wp(16),
    height: wp(16),
    borderRadius: wp(8),
  },
  gridAvatarPlaceholder:{
    backgroundColor: theme.colors.primary,
    justifyContent:'center',
    alignItems:'center',
  },
  gridAvatarText:{
    color:'#fff',
    fontSize: wp(6),
    fontWeight:'600',
  },
  gridName:{
    marginTop: wp(1),
    fontSize: wp(3.2),
    color: theme.colors.text,
  },
  /* Tags */
  tagsContainer: {
    flexDirection: 'row',
    gap: wp(2),
    paddingHorizontal: wp(2),
    paddingVertical: wp(1),
  },
  tagsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tagButton: {
    paddingHorizontal: wp(3),
    paddingVertical: wp(1.5),
    borderRadius: wp(4),
    borderWidth: 1,
    minHeight: wp(8),
    justifyContent: 'center',
  },
  tagText: {
    fontSize: wp(3.5),
  },
  plusButton: {
    backgroundColor: theme.colors.primary,
    width: wp(8),
    height: wp(8),
    borderRadius: wp(4),
    alignItems: 'center',
    justifyContent: 'center',
  },
  notesInput: {
    height: wp(40),
    textAlignVertical: 'top',
  },
  /* Bottom sheet styles */
  sheetBackdrop: {
    flex:1,
    backgroundColor:'rgba(0,0,0,0.4)',
  },
  sheetContainer: {
    backgroundColor: theme.colors.background,
    paddingTop: wp(2),
    paddingBottom: wp(6),
    paddingHorizontal: wp(5),
    borderTopLeftRadius: wp(4),
    borderTopRightRadius: wp(4),
    position: 'absolute',
    bottom:0,
    width:'100%',
  },
  sheetHandle:{
    width: wp(12),
    height: wp(1),
    backgroundColor: theme.colors.border,
    borderRadius: wp(0.5),
    alignSelf:'center',
    marginBottom: wp(3),
  },
  sheetOption:{
    paddingVertical: wp(3),
  },
  sheetOptionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(3),
  },
  sheetOptionText:{
    fontSize: wp(4.5),
    color: theme.colors.text,
  },
  sheetOptionTextSelected:{
    fontWeight:'600',
    color: theme.colors.primary,
  },
});

export default EditEventScreen;
