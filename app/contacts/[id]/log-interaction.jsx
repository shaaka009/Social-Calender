import { Picker } from '@react-native-picker/picker';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import Toast from 'react-native-root-toast';
import ReportModal from '../../../components/contacts/ReportModal';
import CustomButton from '../../../components/CustomButton';
import CustomInput from '../../../components/CustomInput';
import MonthDayYearPicker from '../../../components/MonthDayYearPicker';
import ScreenHeader from '../../../components/ScreenHeader';
import ScreenState from '../../../components/ScreenState';
import ScreenWrapper from '../../../components/ScreenWrapper';
import { screenPadding, spacing, useTheme } from '../../../constants/theme';
import { confirmDestructive } from '../../../helpers/confirm';
import { todayLocalISO } from '../../../helpers/common';
import useConnection from '../../../helpers/useConnection';
import useDiscardGuard from '../../../helpers/useDiscardGuard';
import {
  useCreateInteraction,
  useDeleteInteraction,
  useInteractions,
  useUpdateInteraction,
} from '../../../helpers/useInteractions';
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

const showToast = (message, backgroundColor) => {
  Toast.show(message, {
    duration: Toast.durations.LONG,
    position: Toast.positions.BOTTOM,
    backgroundColor,
    shadow: true,
    animation: true,
    hideOnPress: true,
    delay: 0,
  });
};

const sameForm = (a, b) => (
  a.date === b.date && a.type === b.type && a.notes === b.notes && a.shared === b.shared
);

const LogInteractionScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { id, interactionId } = useLocalSearchParams();
  const isEdit = Boolean(interactionId);
  const screenTitle = isEdit ? 'Edit Interaction' : 'Log Interaction';
  const {
    data: contact,
    isLoading: isLoadingContact,
    isError: isContactError,
    error: contactError,
    refetch: refetchContact,
  } = useConnection(id);
  const person = contact?.target || {};
  const {
    data: interactions = [],
    isLoading: isLoadingInteractions,
    isError: isInteractionsError,
    error: interactionsError,
    refetch: refetchInteractions,
  } = useInteractions(person.id, { enabled: isEdit && Boolean(person.id) });
  const interaction = isEdit
    ? interactions.find((item) => String(item.id) === String(interactionId))
    : null;

  const createInteraction = useCreateInteraction();
  const updateInteraction = useUpdateInteraction();
  const deleteInteraction = useDeleteInteraction();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();
  const [reporting, setReporting] = useState(false);

  const [formData, setFormData] = useState(() => ({
    date: todayLocalISO(),
    type: 'call',
    notes: '',
    shared: false,
  }));
  // Snapshot the form is compared against for the discard prompt.
  const [initialForm, setInitialForm] = useState(() => (isEdit ? null : formData));
  const initialized = Boolean(initialForm);

  // Initialize once so a background refetch can't wipe in-progress edits.
  const initializedRef = useRef(!isEdit);
  useEffect(() => {
    if (!interaction || initializedRef.current) return;
    initializedRef.current = true;
    const initial = {
      date: interaction.date || todayLocalISO(),
      type: interaction.type || 'call',
      notes: interaction.notes || '',
      shared: Boolean(interaction.shared),
    };
    setInitialForm(initial);
    setFormData(initial);
  }, [interaction]);

  const isDirty = initialized && !sameForm(formData, initialForm);
  const { allowLeave } = useDiscardGuard(isDirty && !isSubmitting);

  const leave = () => {
    allowLeave();
    goOnce(() => router.back());
  };

  const handleSave = () => run(async () => {
    try {
      if (isEdit) {
        await updateInteraction.mutateAsync({
          id: interactionId,
          date: formData.date,
          type: formData.type,
          notes: formData.notes,
          shared: formData.shared,
        });
        showToast('Interaction updated', theme.colors.success);
      } else {
        await createInteraction.mutateAsync({
          actor_person_id: contact.owner.id,
          target_person_id: person.id,
          date: formData.date,
          type: formData.type,
          notes: formData.notes,
          shared: formData.shared,
        });
        showToast('Interaction logged', theme.colors.success);
      }
      leave();
    } catch (error) {
      showToast(
        error.message || (isEdit ? 'Failed to update interaction' : 'Failed to log interaction'),
        theme.colors.danger,
      );
    }
  });

  const deleteConfirmed = () => run(async () => {
    try {
      await deleteInteraction.mutateAsync(interactionId);
      showToast('Interaction deleted', theme.colors.success);
      leave();
    } catch (error) {
      showToast(error.message || 'Failed to delete interaction', theme.colors.danger);
    }
  });

  const handleDelete = async () => {
    if (isSubmitting) return;
    const confirmed = await confirmDestructive({
      title: 'Delete interaction?',
      message: interaction?.shared
        ? 'This shared interaction will be removed for both of you. This cannot be undone.'
        : 'This interaction will be permanently removed. This cannot be undone.',
      confirmLabel: 'Delete',
    });
    if (confirmed) await deleteConfirmed();
  };

  if (isLoadingContact || (isEdit && !initialized && isLoadingInteractions)) {
    return <ScreenState loading title={screenTitle} />;
  }
  if (isContactError && !contact) {
    return <ScreenState title={screenTitle} error={contactError} onRetry={refetchContact} />;
  }
  if (!contact) {
    return <ScreenState title={screenTitle} message="This contact no longer exists." />;
  }
  if (isEdit && !initialized) {
    if (isInteractionsError && !interactions.length) {
      return <ScreenState title={screenTitle} error={interactionsError} onRetry={refetchInteractions} />;
    }
    if (!interaction) {
      return <ScreenState title={screenTitle} message="This interaction no longer exists." />;
    }
    return <ScreenState loading title={screenTitle} />;
  }

  const fullName = `${person.first_name || ''} ${person.last_name || ''}`.trim();
  const isDeleting = deleteInteraction.isPending;

  return (
    <ScreenWrapper keyboardAvoiding={false}>
      <ScreenHeader
        title={screenTitle}
        onBack={() => (isDirty ? router.back() : goOnce(() => router.back()))}
      />

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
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

        {person.is_app_user || formData.shared ? (
          <View style={styles.shareRow}>
            <View style={styles.shareCopy}>
              <Text style={styles.label}>
                {`Share with ${person.first_name || 'them'}`}
              </Text>
              <Text style={styles.shareHint}>
                They can see and edit it. Off, only the person who logged it keeps it.
              </Text>
            </View>
            <Switch
              value={formData.shared}
              onValueChange={(shared) => setFormData((prev) => ({ ...prev, shared }))}
              trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
              thumbColor={theme.colors.background}
              ios_backgroundColor={theme.colors.border}
              accessibilityLabel={`Share with ${person.first_name || 'them'}`}
            />
          </View>
        ) : null}

        <View style={styles.actions}>
          <CustomButton
            title={isEdit ? 'Save Changes' : 'Save Interaction'}
            onPress={handleSave}
            loading={isSubmitting && !isDeleting}
            disabled={isDeleting}
          />
          {isEdit ? (
            <CustomButton
              title="Delete Interaction"
              variant="danger"
              icon="trash-outline"
              onPress={handleDelete}
              loading={isDeleting}
              disabled={isSubmitting && !isDeleting}
            />
          ) : null}
          {interaction?.shared && person.is_app_user ? (
            <CustomButton
              title="Report Interaction"
              variant="text"
              icon="flag-outline"
              onPress={() => setReporting(true)}
              disabled={isSubmitting}
            />
          ) : null}
        </View>
      </ScrollView>
      {reporting && interaction ? (
        <ReportModal person={person} interactionId={interaction.id} onClose={() => setReporting(false)} />
      ) : null}
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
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
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  shareCopy: {
    flex: 1,
    gap: spacing.xxs,
  },
  shareHint: {
    ...theme.typography.footnote,
    color: theme.colors.textLight,
  },
  actions: {
    marginTop: spacing.sm,
    gap: spacing.md,
  },
});

export default LogInteractionScreen;
