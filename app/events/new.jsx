import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Dimensions, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Toast from 'react-native-root-toast';
import CustomInput from '../../components/CustomInput';
import DateRangePicker from '../../components/DateRangePicker';
import { acceptedPeopleOptions, personFullName } from '../../components/events/eventPeople';
import ScreenWrapper from '../../components/ScreenWrapper';
import CreateTagModal from '../../components/tags/CreateTagModal';
import { EVENT_TYPES } from '../../constants/eventTypes';
import { theme } from '../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../helpers/api';
import { getPersonAvatarColors, getPersonInitials } from '../../helpers/avatar';
import { wp } from '../../helpers/common';
import useContacts from '../../helpers/useContacts';
import { useOneShot, useSubmitGuard } from '../../helpers/useSubmitGuard';
import { useTags } from '../../helpers/useTags';

const AddEventScreen = () => {
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();
  const [searchQuery, setSearchQuery] = useState('');
  const [showContacts, setShowContacts] = useState(false);

  // Form state
  const [form, setForm] = useState({
    title: '',
    start_date: new Date(),
    end_date: null,
    type: 'general',
    people_ids: [],
    tag_ids: [],
    notes: '',
  });

  // Bottom sheet visibility
  const [typeSheetVisible, setTypeSheetVisible] = useState(false);
  const SCREEN_HEIGHT = Dimensions.get('window').height;
  const sheetAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current; // Y offset ensures sheet starts off-screen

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

  // Get tags for selection
  const { data: tags = [] } = useTags();
  const [modalVisible, setModalVisible] = useState(false);
  const handleTagCreated = useCallback((tag) => {
    if (tag?.id == null) return;
    setForm((prev) => (
      prev.tag_ids.includes(tag.id) ? prev : { ...prev, tag_ids: [...prev.tag_ids, tag.id] }
    ));
  }, []);

  // Get contacts for selection
  const { data: contacts = [] } = useContacts();
  const peopleOptions = useMemo(() => acceptedPeopleOptions(contacts), [contacts]);

  // Filter contacts based on search
  const filteredContacts = useMemo(() => {
    const searchLower = searchQuery.trim().toLowerCase();
    if (!searchLower) return peopleOptions;
    return peopleOptions.filter((option) => (
      option.name.toLowerCase().includes(searchLower)
      || personFullName(option.person).toLowerCase().includes(searchLower)
    ));
  }, [peopleOptions, searchQuery]);
  const displayedContacts = useMemo(
    () => (
      showContacts
        ? filteredContacts
        : peopleOptions.filter((option) => form.people_ids.includes(option.personId))
    ),
    [peopleOptions, filteredContacts, form.people_ids, showContacts]
  );

  const togglePersonSelection = useCallback((personId, currentlySelected) => {
    setForm((prev) => ({
      ...prev,
      people_ids: currentlySelected
        ? prev.people_ids.filter((id) => id !== personId)
        : [...prev.people_ids, personId],
    }));
  }, []);

  const renderContactItem = useCallback(({ item: option }) => {
    const selected = form.people_ids.includes(option.personId);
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
  }, [form.people_ids, togglePersonSelection]);

  const handleSave = () => run(async () => {
    if (!form.title.trim()) {
      Alert.alert('Error', 'Please enter a title for the event');
      return;
    }

    try {
      const format = (d)=>{
        if (!d) return null;
        if (form.type==='birthday' && d.noYear){
          return `0000-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
        }
        return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
      };
      await apiFetch(ENDPOINTS.EVENTS, {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          start_date: format(form.start_date),
          end_date: form.end_date ? format(form.end_date) : null,
        }),
      });

      // Show success toast
      Toast.show('Event created successfully', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.success,
        shadow: true,
        animation: true,
        hideOnPress: true,
        delay: 0,
      });

      // Invalidate queries to refresh data
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      // Navigate back
      goOnce(() => router.back());
    } catch (error) {
      const peopleError = Array.isArray(error?.data?.people_ids) ? error.data.people_ids[0] : error?.data?.people_ids;
      Alert.alert('Error', peopleError || error.message || 'Failed to create event');
    }
  });

  return (
    <ScreenWrapper>
      {/* Header */}
      <View style={styles.header}>
        <Pressable 
          style={styles.backButton}
          onPress={() => goOnce(() => router.back())}
          disabled={isSubmitting}
        >
          <Text style={styles.backButtonText}>←</Text>
          <Text style={styles.backButtonLabel}>Back</Text>
        </Pressable>

        <Text style={styles.title}>Add Event</Text>

        <Pressable 
          onPress={handleSave}
          disabled={isSubmitting}
          style={styles.saveButtonHeader}
        >
          <Text style={styles.saveButtonHeaderText}>{isSubmitting ? 'Saving...' : 'Save'}</Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {/* Basic Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Event Details</Text>
          
          <CustomInput
            label="Title"
            value={form.title}
            onChangeText={(text) => setForm(prev => ({ ...prev, title: text }))}
            placeholder="Enter event title"
          />

          {/* Event Type Selector */}
          <Text style={styles.label}>Event Type</Text>
          <Pressable
            style={styles.selector}
            onPress={openTypeSheet}
          >
            <Text style={styles.selectorText}>{EVENT_TYPES.find(t=>t.value===form.type)?.label}</Text>
            <Ionicons name="chevron-down" size={wp(5)} color={theme.colors.textLight} />
          </Pressable>

          {/* Date Picker */}
          <DateRangePicker
            label="Date(s)"
            startDate={form.start_date}
            endDate={form.end_date}
            onChange={({start_date,end_date})=>setForm(prev=>({...prev,start_date,end_date}))}
          />
        </View>

        {/* Associated Contact */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Associated Contacts (Optional)</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search contacts"
            placeholderTextColor={theme.colors.textLight}
            value={searchQuery}
            onChangeText={text=>{setSearchQuery(text); setShowContacts(true);}}
            onFocus={()=>setShowContacts(true)}
          />

          {(showContacts || form.people_ids.length > 0) && (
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
          <Text style={styles.sectionTitle}>Tags</Text>
          <Text style={styles.sectionSubtitle}>Add tags to help organize your events</Text>
          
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
                  accessibilityState={{ checked: form.tag_ids.includes(tag.id) }}
                  onPress={() => setForm(prev => ({
                    ...prev,
                    tag_ids: prev.tag_ids.includes(tag.id)
                      ? prev.tag_ids.filter(id => id !== tag.id)
                      : [...prev.tag_ids, tag.id]
                  }))}
                  style={[styles.tagButton, {
                    backgroundColor: form.tag_ids.includes(tag.id) ? tag.color : 'transparent',
                    borderColor: tag.color,
                  }]}
                >
                  <Text style={[styles.tagText, { 
                    color: form.tag_ids.includes(tag.id) ? '#fff' : theme.colors.textLight 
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
          <Text style={styles.sectionTitle}>Additional Details</Text>
          <CustomInput
            label="Notes"
            value={form.notes}
            onChangeText={(text) => setForm(prev => ({ ...prev, notes: text }))}
            placeholder="Add notes about this event"
            multiline
            numberOfLines={4}
            style={styles.notesInput}
          />
        </View>

        {/* Spacer to avoid bottom overlap */}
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
                setForm(prev=>({...prev,type:type.value}));
                closeTypeSheet();
              }}
            >
              <View style={styles.sheetOptionContent}>
                <Ionicons name={type.icon} size={wp(5)} color={form.type === type.value ? theme.colors.primary : theme.colors.text} />
                <Text style={[styles.sheetOptionText, form.type===type.value && styles.sheetOptionTextSelected]}>{type.label}</Text>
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
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: wp(5),
    paddingVertical: wp(4),
    backgroundColor: theme.colors.background,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: wp(15),
  },
  backButtonText: {
    fontSize: wp(7),
    color: theme.colors.primary,
    marginRight: wp(1),
    marginTop: -wp(1),
  },
  backButtonLabel: {
    fontSize: wp(4),
    color: theme.colors.primary,
  },
  saveButtonHeader: {
    paddingHorizontal: wp(3),
    paddingVertical: wp(1),
  },
  saveButtonHeaderText: {
    color: theme.colors.primary,
    fontSize: wp(4),
    fontWeight: '600',
  },
  title: {
    fontSize: wp(5),
    fontWeight: '600',
    color: theme.colors.text,
    textAlign: 'center',
  },
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: wp(5),
  },
  section: {
    marginBottom: wp(3),
    gap: wp(2),
  },
  sectionTitle: {
    fontSize: wp(4.5),
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: wp(1),
  },
  sectionSubtitle: {
    fontSize: wp(3.5),
    color: theme.colors.textLight,
    marginBottom: wp(3),
  },
  label: {
    fontSize: wp(4),
    fontWeight: '500',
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
  notesInput: {
    height: wp(30),
    textAlignVertical: 'top',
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
  /* Bottom sheet */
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
});

export default AddEventScreen;
