import { Picker } from '@react-native-picker/picker';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Toast from 'react-native-root-toast';
import CustomButton from '../../../components/CustomButton';
import CustomInput from '../../../components/CustomInput';
import MonthDayYearPicker from '../../../components/MonthDayYearPicker';
import ScreenHeader from '../../../components/ScreenHeader';
import ScreenState from '../../../components/ScreenState';
import ScreenWrapper from '../../../components/ScreenWrapper';
import { screenPadding, spacing, theme } from '../../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../../helpers/api';
import { todayLocalISO } from '../../../helpers/common';
import useConnection from '../../../helpers/useConnection';
import { useOneShot, useSubmitGuard } from '../../../helpers/useSubmitGuard';

const INTERACTION_TYPES = [
  { value: 'call', label: 'Phone Call' },
  { value: 'meeting', label: 'In-person Meeting' },
  { value: 'message', label: 'Message/Text' },
  { value: 'email', label: 'Email' },
  { value: 'video_call', label: 'Video Call' },
  { value: 'social', label: 'Social Media' },
  { value: 'other', label: 'Other' },
];

const LogInteractionScreen = () => {
  const { id } = useLocalSearchParams();
  const {
    data: contact,
    isLoading: isLoadingContact,
    isError: isContactError,
    error: contactError,
    refetch: refetchContact,
  } = useConnection(id);
  const person = contact?.target || {};
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();

  const [formData, setFormData] = useState({
    date: todayLocalISO(),
    type: 'call',
    notes: '',
  });

  const handleSave = () => run(async () => {
    try {
      await apiFetch(ENDPOINTS.INTERACTIONS, {
        method: 'POST',
        body: JSON.stringify({
          actor_person_id: contact.owner.id,
          target_person_id: person.id,
          date: formData.date,
          type: formData.type,
          notes: formData.notes,
        }),
      });

      Toast.show('Interaction logged', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.success,
        shadow: true,
        animation: true,
        hideOnPress: true,
        delay: 0,
      });

      // ['interactions'] prefix covers the per-person list and profile stats.
      queryClient.invalidateQueries({ queryKey: ['interactions'] });
      queryClient.invalidateQueries({ queryKey: ['connection', id] });
      queryClient.invalidateQueries({ queryKey: ['connections'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      goOnce(() => router.back());
    } catch (error) {
      Toast.show(error.message || 'Failed to log interaction', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.danger,
        shadow: true,
        animation: true,
        hideOnPress: true,
        delay: 0,
      });
    }
  });

  if (isLoadingContact) {
    return <ScreenState loading title="Log Interaction" />;
  }
  if (isContactError && !contact) {
    return <ScreenState title="Log Interaction" error={contactError} onRetry={refetchContact} />;
  }
  if (!contact) {
    return <ScreenState title="Log Interaction" message="This contact no longer exists." />;
  }

  const fullName = `${person.first_name || ''} ${person.last_name || ''}`.trim();

  return (
    <ScreenWrapper>
      <ScreenHeader title="Log Interaction" onBack={() => goOnce(() => router.back())} />

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {fullName ? (
          <Text style={styles.subtitle} numberOfLines={2}>with {fullName}</Text>
        ) : null}

        <MonthDayYearPicker
          label="Date"
          value={formData.date}
          onChange={(v) => v && setFormData((prev) => ({ ...prev, date: v }))}
        />

        <View style={styles.field}>
          <Text style={styles.label}>Type of Interaction</Text>
          <View style={styles.pickerContainer}>
            <Picker
              selectedValue={formData.type}
              onValueChange={(value) => setFormData(prev => ({ ...prev, type: value }))}
              style={styles.picker}
              itemStyle={styles.pickerItem}
              accessibilityLabel="Type of interaction"
            >
              {INTERACTION_TYPES.map(type => (
                <Picker.Item
                  key={type.value}
                  label={type.label}
                  value={type.value}
                  color={theme.colors.text}
                />
              ))}
            </Picker>
          </View>
        </View>

        <CustomInput
          label="Notes"
          value={formData.notes}
          onChangeText={(text) => setFormData(prev => ({ ...prev, notes: text }))}
          placeholder="Add notes about this interaction"
          autoCapitalize="sentences"
          multiline
          style={styles.notesInput}
        />

        <CustomButton
          title="Save Interaction"
          onPress={handleSave}
          loading={isSubmitting}
          style={styles.saveButton}
        />
      </ScrollView>
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: screenPadding,
    paddingTop: spacing.xs,
    paddingBottom: spacing.huge,
    gap: spacing.xxl,
  },
  subtitle: {
    ...theme.typography.callout,
    color: theme.colors.textLight,
    textAlign: 'center',
  },
  field: {
    gap: spacing.sm,
  },
  label: {
    ...theme.typography.label,
    color: theme.colors.text,
  },
  pickerContainer: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.backgroundSecondary,
    overflow: 'hidden',
  },
  picker: {
    color: theme.colors.text,
  },
  pickerItem: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
  },
  notesInput: {
    minHeight: 120,
    textAlignVertical: 'top',
  },
  saveButton: {
    marginTop: spacing.sm,
  },
});

export default LogInteractionScreen;
