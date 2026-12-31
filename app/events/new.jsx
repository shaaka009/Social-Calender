import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert } from 'react-native';
import Toast from 'react-native-root-toast';
import EventForm, { eventFormSnapshot } from '../../components/events/EventForm';
import HeaderTextButton from '../../components/HeaderTextButton';
import ScreenHeader from '../../components/ScreenHeader';
import ScreenWrapper from '../../components/ScreenWrapper';
import { useTheme } from '../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../helpers/api';
import useDiscardGuard from '../../helpers/useDiscardGuard';
import { useOneShot, useSubmitGuard } from '../../helpers/useSubmitGuard';

const AddEventScreen = () => {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();

  const [form, setForm] = useState({
    title: '',
    start_date: null,
    end_date: null,
    type: 'general',
    people_ids: [],
    tag_ids: [],
    notes: '',
    guest_note: '',
  });
  const [initialSnapshot] = useState(() => eventFormSnapshot(form));
  const isDirty = eventFormSnapshot(form) !== initialSnapshot;
  const { allowLeave } = useDiscardGuard(isDirty && !isSubmitting);

  const handleSave = () => run(async () => {
    if (!form.title.trim()) {
      Alert.alert('Error', 'Please enter a title for the event');
      return;
    }
    if (!form.start_date) {
      Alert.alert('Error', 'Please select a date for the event');
      return;
    }

    try {
      const format = (d) => {
        if (!d) return null;
        if (form.type === 'birthday' && d.noYear) {
          return `0000-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      await apiFetch(ENDPOINTS.EVENTS, {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          title: form.title.trim(),
          notes: form.notes.trim(),
          start_date: format(form.start_date),
          end_date: form.end_date ? format(form.end_date) : null,
        }),
      });

      Toast.show('Event created successfully', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.success,
        shadow: true,
        animation: true,
        hideOnPress: true,
        delay: 0,
      });

      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      allowLeave();
      goOnce(() => router.back());
    } catch (error) {
      const peopleError = Array.isArray(error?.data?.people_ids) ? error.data.people_ids[0] : error?.data?.people_ids;
      Alert.alert('Error', peopleError || error.message || 'Failed to create event');
    }
  });

  return (
    <ScreenWrapper keyboardAvoiding={false}>
      <ScreenHeader
        title="Add Event"
        onBack={() => {
          if (isSubmitting) return;
          // A dirty back is intercepted by the discard prompt, so it can't be one-shot.
          if (isDirty) router.back();
          else goOnce(() => router.back());
        }}
        right={<HeaderTextButton title="Save" onPress={handleSave} loading={isSubmitting} />}
      />
      <EventForm form={form} setForm={setForm} autoTag inviteWhenCreated />
    </ScreenWrapper>
  );
};

export default AddEventScreen;
