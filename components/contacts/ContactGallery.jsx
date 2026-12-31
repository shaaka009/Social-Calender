import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { screenPadding, spacing, useTheme } from '../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../helpers/api';
import { formatDate } from '../../helpers/common';
import { confirmDestructive } from '../../helpers/confirm';
import { appendLocalImage, pickSquareImage, resizeGalleryImage } from '../../helpers/localImage';
import { useSubmitGuard } from '../../helpers/useSubmitGuard';
import CustomButton from '../CustomButton';
import IconButton from '../IconButton';
import ReportModal from './ReportModal';

// The path is unique per photo; the query string is a signature that keeps changing.
const source = (photo) => ({ uri: photo.image, cacheKey: photo.image.split('?')[0] });

/** Photo grid and viewer for a contact. Shared with app users, private for manual contacts. */
const ContactGallery = ({ contact, onViewerChange }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState(null);
  const [reporting, setReporting] = useState(false);
  const { isSubmitting: isAdding, run: runAdd } = useSubmitGuard();
  const { isSubmitting: isRemoving, run: runRemove } = useSubmitGuard();

  const person = contact.target;
  const shared = Boolean(person.is_app_user);
  const name = contact.nickname || person.first_name || 'this contact';
  const url = `${ENDPOINTS.CONNECTIONS}${contact.id}/photos/`;
  const queryKey = ['contactPhotos', contact.id];
  const { data: photos, isError, refetch } = useQuery({ queryKey, queryFn: () => apiFetch(url) });

  const isMine = (photo) => photo.uploader === contact.owner?.id;
  const describe = (photo) => {
    const date = formatDate(new Date(photo.created_at));
    if (!shared) return `Added ${date}`;
    return `Added by ${isMine(photo) ? 'you' : name}, ${date}`;
  };

  const show = (photo) => {
    setSelected(photo);
    setReporting(false);
    onViewerChange(Boolean(photo));
  };
  const drop = (id) => {
    queryClient.setQueryData(queryKey, (list = []) => list.filter((photo) => photo.id !== id));
    show(null);
  };

  const handleAdd = () => runAdd(async () => {
    const uri = await pickSquareImage();
    if (!uri) return;
    try {
      const body = new FormData();
      appendLocalImage(body, 'image', await resizeGalleryImage(uri));
      const photo = await apiFetch(url, { method: 'POST', body });
      queryClient.setQueryData(queryKey, (list = []) => [photo, ...list]);
    } catch (err) {
      Alert.alert("Couldn't add photo", err.message || 'Please try again.');
    }
  });

  const handleRemove = async (photo) => {
    const confirmed = await confirmDestructive({
      title: 'Remove photo?',
      message: `${shared ? `This deletes the photo for you and ${name}.` : 'This deletes the photo.'} This cannot be undone.`,
      confirmLabel: 'Remove',
    });
    if (!confirmed) return;
    await runRemove(async () => {
      try {
        await apiFetch(`${url}${photo.id}/`, { method: 'DELETE' });
        drop(photo.id);
      } catch (err) {
        // 404 means the other person already removed it.
        if (err.status === 404) drop(photo.id);
        else Alert.alert("Couldn't remove photo", err.message || 'Please try again.');
      }
    });
  };

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <View style={styles.heading}>
          <Text style={styles.title} accessibilityRole="header">Photos</Text>
          <View style={styles.audience}>
            <Ionicons name={shared ? 'people-outline' : 'lock-closed-outline'} size={14} color={theme.colors.textSecondary} />
            <Text style={styles.meta}>{shared ? `Shared with ${name}` : 'Only you'}</Text>
          </View>
        </View>
        <Pressable
          onPress={handleAdd}
          disabled={!photos || isAdding}
          accessibilityRole="button"
          accessibilityLabel="Add photo"
          accessibilityState={{ disabled: !photos || isAdding, busy: isAdding }}
          hitSlop={10}
          style={({ pressed }) => [styles.add, pressed && styles.pressed, (!photos || isAdding) && styles.addDisabled]}
        >
          {isAdding ? (
            <ActivityIndicator color={theme.colors.primaryDark} />
          ) : (
            <>
              <Ionicons name="add" size={theme.fontSize.lg} color={theme.colors.primaryDark} />
              <Text style={styles.addLabel}>Add</Text>
            </>
          )}
        </Pressable>
      </View>

      {photos ? (
        photos.length ? (
          <View style={styles.grid}>
            {photos.map((photo, index) => (
              <View key={photo.id} style={styles.cell}>
                <Pressable
                  style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
                  onPress={() => show(photo)}
                  accessibilityRole="button"
                  accessibilityLabel={`Photo ${index + 1} of ${photos.length}, ${describe(photo)}`}
                >
                  <Image source={source(photo)} style={styles.fill} contentFit="cover" />
                </Pressable>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.meta}>
            {shared ? `No photos yet. You and ${name} can both add and remove photos here.` : 'No photos yet.'}
          </Text>
        )
      ) : isError ? (
        <View style={styles.error}>
          <Text style={styles.meta}>{"Couldn't load photos."}</Text>
          <CustomButton title="Try again" variant="text" size="sm" onPress={() => refetch()} />
        </View>
      ) : (
        <ActivityIndicator color={theme.colors.primaryDark} accessibilityLabel="Loading photos" />
      )}

      {selected ? (
        <Modal visible animationType="fade" onRequestClose={() => show(null)}>
          <View
            style={[styles.viewer, { paddingTop: insets.top, paddingBottom: insets.bottom + spacing.sm }]}
            accessibilityViewIsModal
          >
            <View style={styles.viewerBar}>
              <Text style={[styles.meta, styles.heading]}>{describe(selected)}</Text>
              <IconButton name="close" accessibilityLabel="Close photo" onPress={() => show(null)} />
            </View>
            <Image
              source={source(selected)}
              style={styles.fill}
              contentFit="contain"
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Photo, ${describe(selected)}`}
            />
            <View style={styles.viewerActions}>
              {shared && !isMine(selected) ? (
                <CustomButton
                  title="Report"
                  accessibilityLabel="Report photo"
                  variant="text"
                  icon="flag-outline"
                  onPress={() => setReporting(true)}
                  disabled={isRemoving}
                  textStyle={styles.danger}
                />
              ) : null}
              <CustomButton
                title="Remove"
                accessibilityLabel="Remove photo"
                variant="text"
                icon="trash-outline"
                onPress={() => handleRemove(selected)}
                loading={isRemoving}
                textStyle={styles.danger}
              />
            </View>
          </View>
          {reporting ? (
            <ReportModal
              person={person}
              photoId={selected.id}
              onClose={() => setReporting(false)}
              onReported={() => drop(selected.id)}
            />
          ) : null}
        </Modal>
      ) : null}
    </View>
  );
};

const createStyles = (theme) => StyleSheet.create({
  section: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.sm,
    padding: spacing.lg,
    gap: spacing.md,
    marginHorizontal: screenPadding,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  heading: {
    flexShrink: 1,
  },
  title: {
    ...theme.typography.subheading,
    color: theme.colors.text,
  },
  audience: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  meta: {
    ...theme.typography.footnote,
    color: theme.colors.textSecondary,
    flexShrink: 1,
  },
  error: {
    alignItems: 'flex-start',
  },
  add: {
    height: theme.typography.subheading.lineHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  addLabel: {
    ...theme.typography.subheading,
    color: theme.colors.primaryDark,
  },
  addDisabled: {
    opacity: 0.4,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    margin: -spacing.xs,
  },
  cell: {
    width: '33.33%',
    padding: spacing.xs,
  },
  tile: {
    aspectRatio: 1,
    borderRadius: theme.radius.xs,
    overflow: 'hidden',
    backgroundColor: theme.colors.gray,
  },
  fill: {
    flex: 1,
  },
  pressed: {
    opacity: 0.6,
  },
  viewer: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  viewerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingLeft: screenPadding,
    paddingRight: spacing.sm,
  },
  viewerActions: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.md,
    paddingTop: spacing.sm,
  },
  danger: {
    color: theme.colors.dangerText,
  },
});

export default ContactGallery;
