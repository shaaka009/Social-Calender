import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import Toast from 'react-native-root-toast';
import EventForm, { eventFormSnapshot } from '../../../components/events/EventForm';
import useEventDetail, { eventDetailKey, isVirtualEventId } from '../../../components/events/useEventDetail';
import HeaderTextButton from '../../../components/HeaderTextButton';
import ScreenHeader from '../../../components/ScreenHeader';
import ScreenState from '../../../components/ScreenState';
import ScreenWrapper from '../../../components/ScreenWrapper';
import { useTheme } from '../../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../../helpers/api';
import { parseDateLocal } from '../../../helpers/common';
import useDiscardGuard from '../../../helpers/useDiscardGuard';
import { useOneShot, useSubmitGuard } from '../../../helpers/useSubmitGuard';

const EditEventScreen = () => {
  const theme = useTheme();
  const { id } = useLocalSearchParams();
  const eventId = Array.isArray(id) ? id[0] : id;
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();

  const [formData, setFormData] = useState({
    title: '',
    start_date: null,
    end_date: null,
    type: 'general',
    people_ids: [],
    tag_ids: [],
    notes: '',
    guest_note: '',
  });
  const [initialSnapshot, setInitialSnapshot] = useState(null);

  const { data: event, isLoading, error, refetch } = useEventDetail(eventId);

  // Populate the form once per event so background refetches don't wipe edits.
  const initializedForId = useRef(null);
  useEffect(() => {
    if (!event || initializedForId.current === String(event.id)) return;
    initializedForId.current = String(event.id);
    const initial = {
      title: event.title || '',
      start_date: parseDateLocal(event.start_date),
      end_date: event.end_date ? parseDateLocal(event.end_date) : null,
      type: event.type || 'general',
      people_ids: (event.people || []).map((p) => p?.id).filter((pid) => pid != null),
      tag_ids: (event.tags || []).map((t) => t?.id).filter((tid) => tid != null),
      notes: event.notes || '',
      guest_note: event.guest_note || '',
    };
    setFormData(initial);
    setInitialSnapshot(eventFormSnapshot(initial));
  }, [event]);

  const isDirty = initialSnapshot !== null && eventFormSnapshot(formData) !== initialSnapshot;
  const { allowLeave } = useDiscardGuard(isDirty && !isSubmitting);

  const handleSave = () => run(async () => {
    if (!formData.title.trim()) {
      Toast.show('Please enter a title', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.error,
      });
      return;
    }
    if (!formData.start_date) {
      Toast.show('Please select a date', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.error,
      });
      return;
    }

    try {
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
        guest_note: formData.guest_note.trim(),
        people_ids: formData.people_ids,
        tag_ids: formData.tag_ids,
      };

      await apiFetch(ENDPOINTS.EVENT_DETAIL(eventId), {
        method: 'PATCH',
        body: JSON.stringify(apiData),
      });

      Toast.show('Event updated successfully', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.success,
      });

      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: eventDetailKey(eventId) });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      allowLeave();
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
  if (event.invite_status) {
    return <ScreenState title="Edit Event" message="Only the host can edit this event." />;
  }
  if (initialSnapshot === null) {
    return <ScreenState loading title="Edit Event" />;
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
    <ScreenWrapper keyboardAvoiding={false}>
      <ScreenHeader
        title="Edit Event"
        backLabel="Cancel editing"
        onBack={() => {
          if (isSubmitting) return;
          // A dirty back is intercepted by the discard prompt, so it can't be one-shot.
          if (isDirty) router.back();
          else goOnce(() => router.back());
        }}
        right={<HeaderTextButton title="Save" onPress={handleSave} loading={isSubmitting} />}
      />
      <EventForm form={formData} setForm={setFormData} extraPeople={event.people} />
    </ScreenWrapper>
  );
};

export default EditEventScreen;
