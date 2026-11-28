import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import Toast from 'react-native-root-toast';
import CustomButton from '../../../components/CustomButton';
import ScreenHeader from '../../../components/ScreenHeader';
import ScreenState from '../../../components/ScreenState';
import ScreenWrapper from '../../../components/ScreenWrapper';
import { screenPadding, spacing, theme } from '../../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../../helpers/api';
import useConnection from '../../../helpers/useConnection';
import { useOneShot, useSubmitGuard } from '../../../helpers/useSubmitGuard';

const DeleteContactScreen = () => {
  const { id } = useLocalSearchParams();
  const { data: contact, isLoading, isError, error, refetch } = useConnection(id);
  const person = contact?.target || {};
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitGuard();
  const goOnce = useOneShot();

  const handleDelete = () => run(async () => {
    try {
      await apiFetch(`${ENDPOINTS.CONNECTIONS}${id}/`, {
        method: 'DELETE',
      });

      queryClient.invalidateQueries({ queryKey: ['connections'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['events'] });

      Toast.show('Contact deleted', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.success,
        shadow: true,
        animation: true,
        hideOnPress: true,
        delay: 0,
      });

      // Pop the delete + detail screens instead of pushing a second tabs instance.
      // ['connection', id] is left to gcTime: removing it while this screen and the
      // detail screen are still mounted would refetch the deleted contact (404).
      goOnce(() => router.dismissTo('/contacts'));
    } catch (error) {
      Alert.alert('Error', error.message || 'Failed to delete contact');
    }
  });

  if (isLoading) {
    return <ScreenState loading title="Delete Contact" />;
  }
  if (isError && !contact) {
    return <ScreenState title="Delete Contact" error={error} onRetry={refetch} />;
  }
  if (!contact) {
    return <ScreenState title="Delete Contact" message="This contact no longer exists." />;
  }

  const isAppUser = Boolean(contact.target?.is_app_user);
  const fullName = `${person.first_name || ''} ${person.last_name || ''}`.trim();
  const consequences = isAppUser
    ? [
      `Remove ${person.first_name} from your contacts`,
      'Remove you from their contacts',
      'Delete all associated notes and reminders',
    ]
    : [
      'Remove this contact from your list',
      'Delete all associated notes and reminders',
    ];

  return (
    <ScreenWrapper>
      <ScreenHeader title="Delete Contact" onBack={() => goOnce(() => router.back())} />

      <ScrollView contentContainerStyle={styles.container}>
        <Ionicons name="warning" size={64} color={theme.colors.danger} style={styles.warningIcon} />

        <Text style={styles.message}>
          Are you sure you want to delete {fullName} from your contacts?
        </Text>

        <Text style={styles.submessage}>This action will:</Text>
        <View style={styles.bulletPoints}>
          {consequences.map((line) => (
            <Text key={line} style={styles.bulletPoint}>{`\u2022 ${line}`}</Text>
          ))}
        </View>
        <Text style={styles.submessage}>This action cannot be undone.</Text>

        <View style={styles.actions}>
          <CustomButton
            title="Cancel"
            variant="outline"
            onPress={() => goOnce(() => router.back())}
            style={styles.button}
            disabled={isSubmitting}
          />
          <CustomButton
            title="Delete"
            variant="danger"
            onPress={handleDelete}
            style={styles.button}
            loading={isSubmitting}
          />
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: screenPadding,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningIcon: {
    marginBottom: spacing.xl,
  },
  message: {
    ...theme.typography.subheading,
    color: theme.colors.text,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  submessage: {
    ...theme.typography.body,
    color: theme.colors.textLight,
    textAlign: 'center',
    marginVertical: spacing.sm,
  },
  bulletPoints: {
    alignSelf: 'stretch',
    paddingHorizontal: spacing.xl,
    marginVertical: spacing.sm,
    gap: spacing.sm,
  },
  bulletPoint: {
    ...theme.typography.body,
    color: theme.colors.text,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    alignSelf: 'stretch',
    marginTop: spacing.xxxl,
  },
  button: {
    flex: 1,
  },
});

export default DeleteContactScreen;
