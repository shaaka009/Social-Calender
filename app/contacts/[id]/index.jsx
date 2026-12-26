import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Linking, PanResponder, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Toast from 'react-native-root-toast';
import CustomButton from '../../../components/CustomButton';
import LocationMap from '../../../components/LocationMap';
import EmptyState from '../../../components/EmptyState';
import IconButton from '../../../components/IconButton';
import ScreenHeader from '../../../components/ScreenHeader';
import ScreenState from '../../../components/ScreenState';
import ScreenWrapper from '../../../components/ScreenWrapper';
import { screenPadding, spacing, tagPill, useTheme } from '../../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../../helpers/api';
import { getPersonAvatarColors, getPersonInitials } from '../../../helpers/avatar';
import { LOCATION_MAP_SPAN, locationMapQuery } from '../../../helpers/cities';
import { readableTextOn } from '../../../helpers/color';
import { daysSinceLocal, formatDate } from '../../../helpers/common';
import { confirmDestructive } from '../../../helpers/confirm';
import { canShowMap } from '../../../helpers/maps';
import useConnection from '../../../helpers/useConnection';
import { useInteractions } from '../../../helpers/useInteractions';
import useRefresh from '../../../helpers/useRefresh';
import { useOneShot, useSubmitGuard } from '../../../helpers/useSubmitGuard';
import { useTags } from '../../../helpers/useTags';

const AVATAR_SIZE = 104;
const TAB_COUNT = 2;

const openLink = (url) => {
  Linking.openURL(url).catch(() => {});
};

const ContactProfileScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { id } = useLocalSearchParams();
  const infoScrollRef = useRef(null);
  const interactionsScrollRef = useRef(null);
  const { data: contact, isLoading, isError, error, refetch } = useConnection(id);
  const person = contact?.target || {};
  const avatarColors = getPersonAvatarColors(person);
  const initials = getPersonInitials(person);
  const [region, setRegion] = useState(null);
  const [geocodeFailed, setGeocodeFailed] = useState(false);

  const { data: tagsPalette = [] } = useTags();
  const tagColor = (name) => tagsPalette.find((t) => t.name === name)?.color || theme.colors.textLight;

  const {
    data: interactions = [],
    isLoading: isInteractionsLoading,
    refetch: refetchInteractions,
  } = useInteractions(person.id, { enabled: Boolean(id) && Boolean(person.id) });

  const queryClient = useQueryClient();
  const { isSubmitting: isDeleting, run } = useSubmitGuard();
  const goOnce = useOneShot();

  const [selectedIndex, setSelectedIndex] = useState(0); // 0 => Info, 1 => Interactions
  const [pagerWidth, setPagerWidth] = useState(0);
  const pagerTranslateX = useState(() => new Animated.Value(0))[0];
  const dragStartTranslateX = useRef(0);
  const mapLocked = useRef(false);

  const clampTranslateX = useCallback((value) => {
    if (!pagerWidth) return 0;
    return Math.max(-(TAB_COUNT - 1) * pagerWidth, Math.min(0, value));
  }, [pagerWidth]);

  const snapToIndex = useCallback((index) => {
    const clampedIndex = Math.max(0, Math.min(TAB_COUNT - 1, index));
    if (pagerWidth) {
      Animated.spring(pagerTranslateX, {
        toValue: -clampedIndex * pagerWidth,
        useNativeDriver: true,
        damping: 22,
        stiffness: 240,
        mass: 0.8,
      }).start();
    }
    if (clampedIndex !== selectedIndex) setSelectedIndex(clampedIndex);
  }, [pagerTranslateX, pagerWidth, selectedIndex]);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, pan) => (
      !mapLocked.current
      && pagerWidth > 0
      && Math.abs(pan.dx) > 12
      && Math.abs(pan.dx) > Math.abs(pan.dy) + 6
    ),
    // Capture so a sideways drag wins over the page's vertical scroll.
    onMoveShouldSetPanResponderCapture: (_, pan) => (
      !mapLocked.current
      && pagerWidth > 0
      && Math.abs(pan.dx) > 12
      && Math.abs(pan.dx) > Math.abs(pan.dy) + 6
    ),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      pagerTranslateX.stopAnimation((value) => {
        dragStartTranslateX.current = value;
      });
    },
    onPanResponderMove: (_, pan) => {
      pagerTranslateX.setValue(clampTranslateX(dragStartTranslateX.current + pan.dx));
    },
    onPanResponderRelease: (_, pan) => {
      if (!pagerWidth) return;
      const projected = clampTranslateX(dragStartTranslateX.current + pan.dx + pan.vx * 35);
      const nextIndex = Math.max(0, Math.min(TAB_COUNT - 1, Math.round(-projected / pagerWidth)));
      snapToIndex(nextIndex);
    },
    onPanResponderTerminate: () => {
      snapToIndex(selectedIndex);
    },
  }), [clampTranslateX, pagerTranslateX, pagerWidth, selectedIndex, snapToIndex]);

  const { refreshing, onRefresh } = useRefresh(refetch, person.id ? refetchInteractions : null);

  const legalName = `${person.first_name || ''} ${person.last_name || ''}`.trim();
  const displayName = contact ? contact.nickname || legalName : '';
  // App-user details are only shared once both sides have accepted.
  const detailsHidden = Boolean(person.is_app_user) && person.details_visible === false;
  const detailsHiddenMessage = contact?.status === 'pending'
    ? "Request pending. Details visible once you're connected."
    : "Details visible once you're connected.";

  const daysSinceContact = daysSinceLocal(contact?.last_contact_date);

  const contactInfoItems = useMemo(() => {
    if (!contact) return [];
    const p = contact.target || {};
    const legal = `${p.first_name || ''} ${p.last_name || ''}`.trim();
    const rows = [
      {
        id: 'name',
        label: 'Name',
        value: contact.nickname ? `${legal} (${contact.nickname})` : legal || '—',
      },
      { id: 'org', label: 'Organization', value: contact.effective_organization || p.organization },
      { id: 'email', label: 'Email', value: p.email, url: p.email ? `mailto:${p.email}` : null },
      {
        id: 'phone',
        label: 'Phone',
        value: p.phone,
        url: p.phone ? `tel:${p.phone.replace(/[^\d+]/g, '')}` : null,
      },
    ];
    if (Array.isArray(p.extra_contacts)) {
      p.extra_contacts.forEach((c, idx) => {
        rows.push({
          id: `extra_${idx}`,
          label: c?.type || 'Other Contact',
          value: c?.value || '',
        });
      });
    }
    rows.push({ id: 'birthday', label: 'Birthday', value: p.birthday ? formatDate(p.birthday, 'long') : '' });
    return rows.filter((row) => row.id === 'name' || Boolean(row.value));
  }, [contact]);

  useEffect(() => {
    let cancelled = false;
    setRegion(null);
    setGeocodeFailed(false);
    if (!person.location || !canShowMap) return undefined;
    (async () => {
      try {
        const geo = await Location.geocodeAsync(locationMapQuery(person.location));
        if (cancelled) return;
        if (!geo.length) {
          setGeocodeFailed(true);
          return;
        }
        const { latitude, longitude } = geo[0];
        setRegion({
          latitude,
          longitude,
          latitudeDelta: LOCATION_MAP_SPAN,
          longitudeDelta: LOCATION_MAP_SPAN,
        });
      } catch (e) {
        if (cancelled) return;
        console.warn('Failed to geocode location', e);
        setGeocodeFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [person.location]);

  if (isLoading) {
    return <ScreenState loading />;
  }
  if (isError && !contact) {
    return <ScreenState error={error} onRetry={refetch} />;
  }
  if (!contact) {
    return <ScreenState message="This contact no longer exists." />;
  }

  const showMap = canShowMap && Boolean(person.location) && Boolean(region);
  const isGeocoding = canShowMap && Boolean(person.location) && !region && !geocodeFailed;

  const lastInteraction = interactions[0] || null;

  const openInteractions = () => {
    snapToIndex(1);
    interactionsScrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const handleLogInteraction = () => {
    router.push(`/contacts/${id}/log-interaction`);
  };

  const handleEditInteraction = (interactionId) => {
    router.push({
      pathname: '/contacts/[id]/log-interaction',
      params: { id, interactionId: String(interactionId) },
    });
  };

  const deleteContact = () => run(async () => {
    try {
      await apiFetch(`${ENDPOINTS.CONNECTIONS}${id}/`, { method: 'DELETE' });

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

      // ['connection', id] is left to gcTime: removing it while this screen is
      // still mounted would refetch the deleted contact (404).
      goOnce(() => router.dismissTo('/contacts'));
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to delete contact');
    }
  });

  const handleDeleteContact = async () => {
    if (isDeleting) return;
    const consequences = person.is_app_user
      ? [
        `Remove ${person.first_name || 'them'} from your contacts`,
        'Remove you from their contacts',
        'Delete all associated notes and reminders',
      ]
      : [
        'Remove this contact from your list',
        'Delete all associated notes and reminders',
      ];
    const confirmed = await confirmDestructive({
      title: `Delete ${displayName || 'contact'}?`,
      message: `This will:\n${consequences.map((line) => `\u2022 ${line}`).join('\n')}\n\nThis cannot be undone.`,
      confirmLabel: 'Delete',
    });
    if (confirmed) await deleteContact();
  };

  const renderTab = (index, label) => {
    const selected = selectedIndex === index;
    return (
      <Pressable
        style={styles.headingTab}
        onPress={() => snapToIndex(index)}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
      >
        <Text style={[styles.headingTabText, selected && styles.headingTabTextActive]}>{label}</Text>
        <View style={[styles.headingTabUnderline, selected && styles.headingTabUnderlineActive]} />
      </Pressable>
    );
  };

  return (
    <ScreenWrapper>
      <ScreenHeader
        title="Contact"
        right={
          <IconButton
            name="pencil"
            size={22}
            onPress={() => router.push(`/contacts/${id}/edit`)}
            accessibilityLabel="Edit contact"
          />
        }
      />
      <View style={styles.page}>
        <View style={styles.profileHeaderRow}>
          {person.profile_picture_url ? (
            <Image
              source={{ uri: person.profile_picture_url }}
              style={styles.avatar}
              contentFit="cover"
            />
          ) : (
            <View style={[styles.avatar, styles.placeholderAvatar, { backgroundColor: avatarColors.bg }]}>
              <Text style={[styles.placeholderText, { color: avatarColors.fg }]} maxFontSizeMultiplier={1.3}>
                {initials}
              </Text>
            </View>
          )}
          <View style={styles.nameContainer}>
            <Text style={styles.nameValue} numberOfLines={2}>
              {displayName}
            </Text>
            {contact.nickname ? (
              <Text style={styles.nameSubtitle} numberOfLines={1}>
                {legalName}
              </Text>
            ) : null}
            <View style={styles.statsSection}>
              <View style={styles.statCard}>
                <Text style={styles.statValue} maxFontSizeMultiplier={1.3}>
                  {isInteractionsLoading ? '…' : interactions.length}
                </Text>
                <Text style={styles.statLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  {interactions.length === 1 ? 'Interaction' : 'Interactions'}
                </Text>
              </View>
              <View style={styles.statCard}>
                <Text style={styles.statValue} maxFontSizeMultiplier={1.3}>
                  {contact.tags?.length ?? 0}
                </Text>
                <Text style={styles.statLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  {(contact.tags?.length ?? 0) === 1 ? 'Tag' : 'Tags'}
                </Text>
              </View>
              <View style={styles.statCard}>
                <Text style={styles.statValue} maxFontSizeMultiplier={1.3}>
                  {daysSinceContact !== null ? daysSinceContact : '—'}
                </Text>
                <Text style={styles.statLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  Days since
                </Text>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.headingTabs} accessibilityRole="tablist">
          {renderTab(0, 'Info')}
          {renderTab(1, 'Interactions')}
        </View>

        <View
          style={styles.pager}
          onLayout={({ nativeEvent }) => {
            const nextWidth = nativeEvent.layout.width;
            if (!nextWidth || Math.abs(nextWidth - pagerWidth) < 1) return;
            setPagerWidth(nextWidth);
            pagerTranslateX.setValue(-selectedIndex * nextWidth);
          }}
        >
          <View style={styles.pagerViewport}>
            <Animated.View
              {...panResponder.panHandlers}
              style={[
                styles.pagerTrack,
                {
                  width: pagerWidth ? pagerWidth * TAB_COUNT : '200%',
                  transform: [{ translateX: pagerTranslateX }],
                },
              ]}
            >
              <View style={[styles.pagerPage, pagerWidth ? { width: pagerWidth } : null]}>
                <ScrollView
                  ref={infoScrollRef}
                  directionalLockEnabled
                  contentContainerStyle={styles.pageScroll}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="interactive"
                  refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
                >
          <View>
            <View style={styles.infoSection}>
              {contact.tags?.length ? (
                <>
                  <Text style={styles.subSectionTitle}>Tags</Text>
                  <View style={styles.tagContainer}>
                    {contact.tags.map((tag) => {
                      const color = tagColor(tag);
                      return (
                        <View key={tag} style={[styles.tag, { backgroundColor: color }]}>
                          <Text style={[styles.tagText, { color: readableTextOn(color) }]}>{tag}</Text>
                        </View>
                      );
                    })}
                  </View>
                </>
              ) : null}

              <Text style={styles.subSectionTitle}>Contact info</Text>
              {detailsHidden ? (
                <Text style={styles.detailsHiddenText}>{detailsHiddenMessage}</Text>
              ) : null}
              <View>
                {contactInfoItems.map((item) => (
                  <View key={item.id} style={styles.infoRow}>
                    <Text style={styles.label}>{item.label}</Text>
                    {item.url ? (
                      <Pressable
                        onPress={() => openLink(item.url)}
                        hitSlop={{ top: 6, bottom: 6 }}
                        accessibilityRole="link"
                        accessibilityLabel={`${item.label}, ${item.value}`}
                        style={({ pressed }) => pressed && styles.pressed}
                      >
                        <Text style={[styles.infoValue, styles.linkValue]} numberOfLines={1}>
                          {item.value}
                        </Text>
                      </Pressable>
                    ) : (
                      <Text style={styles.infoValue} numberOfLines={item.id === 'birthday' ? 1 : 2}>
                        {item.value}
                      </Text>
                    )}
                  </View>
                ))}
              </View>

              <Pressable
                style={({ pressed }) => [styles.lastContactCard, pressed && styles.pressed]}
                onPress={openInteractions}
                accessibilityRole="button"
                accessibilityLabel={
                  lastInteraction
                    ? `Last interaction, ${lastInteraction.type_display || 'Interaction'}${lastInteraction.notes ? `, ${lastInteraction.notes}` : ''}`
                    : 'Last interaction, none logged'
                }
                accessibilityHint="Opens the interactions tab"
              >
                <View style={styles.lastContactIconWrap}>
                  <Ionicons name="calendar-outline" size={20} color={theme.colors.primaryDark} />
                </View>
                <View style={styles.lastContactCopy}>
                  <Text style={styles.lastContactLabel}>Last interaction</Text>
                  {isInteractionsLoading ? (
                    <Text style={styles.lastContactValue}>
                      {contact.last_contact_date
                        ? formatDate(contact.last_contact_date, 'medium')
                        : '…'}
                    </Text>
                  ) : lastInteraction ? (
                    <>
                      <Text style={styles.lastContactValue}>
                        {lastInteraction.type_display || 'Interaction'}
                      </Text>
                      {lastInteraction.notes ? (
                        <Text style={styles.lastContactNotes} numberOfLines={3}>
                          {lastInteraction.notes}
                        </Text>
                      ) : null}
                      <Text style={styles.lastContactDate}>
                        {formatDate(lastInteraction.date, 'medium')}
                      </Text>
                    </>
                  ) : (
                    <Text style={[styles.lastContactValue, styles.lastContactValueMuted]}>
                      No interactions logged
                    </Text>
                  )}
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textLight} />
              </Pressable>

              {person.location ? (
                <View style={styles.infoRow}>
                  <Text style={styles.subSectionTitle}>Location</Text>
                  <Text style={styles.infoValue}>{person.location}</Text>
                </View>
              ) : null}

              {(contact.notes || person.notes) ? (
                <View style={styles.infoRow}>
                  <Text style={styles.subSectionTitle}>Notes</Text>
                  <Text style={styles.notesText}>{contact.notes || person.notes}</Text>
                </View>
              ) : null}
            </View>

            <View style={styles.mapContainer}>
              {showMap ? (
                <LocationMap
                  key={`${region.latitude},${region.longitude}`}
                  style={styles.map}
                  region={region}
                  onInteractionChange={(locked) => {
                    mapLocked.current = locked;
                    infoScrollRef.current?.setNativeProps({ scrollEnabled: !locked });
                  }}
                />
              ) : (
                <View style={styles.mapFallback}>
                  <Ionicons name="map-outline" size={40} color={theme.colors.primaryDark} />
                  <Text style={styles.mapFallbackTitle}>
                    {!person.location
                      ? 'No location added'
                      : isGeocoding
                        ? 'Finding location...'
                        : geocodeFailed
                          ? "Couldn't find this location on the map"
                          : 'Location'}
                  </Text>
                  <Text style={styles.mapFallbackSubtitle}>
                    {person.location
                      ? person.location
                      : detailsHidden
                        ? detailsHiddenMessage
                        : 'Add a location when editing this contact to see it here.'}
                  </Text>
                </View>
              )}
            </View>
          </View>
          <CustomButton
            title="Delete Contact"
            variant="text"
            icon="trash-outline"
            onPress={handleDeleteContact}
            loading={isDeleting}
            style={styles.deleteButton}
            textStyle={styles.deleteText}
          />
                </ScrollView>
              </View>
              <View style={[styles.pagerPage, pagerWidth ? { width: pagerWidth } : null]}>
                <ScrollView
                  ref={interactionsScrollRef}
                  directionalLockEnabled
                  contentContainerStyle={styles.pageScroll}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="interactive"
                  refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
                >
          <View style={styles.infoSection}>
            <View style={styles.interactionsHeaderRow}>
              <Text style={[styles.subSectionTitle, styles.flexShrink]}>Recent interactions</Text>
              <CustomButton
                title="Log interaction"
                variant="outline"
                onPress={handleLogInteraction}
                style={styles.quickActionButton}
                icon="add-circle-outline"
              />
            </View>

            {interactions.length > 0 ? (
              interactions.map((interaction) => {
                const dateLabel = formatDate(interaction.date, 'medium') || '—';
                const mine = interaction.actor?.id === contact.owner?.id;
                const visibility = interaction.shared
                  ? (mine ? 'Shared' : `Shared by ${person.first_name || 'them'}`)
                  : 'Personal';
                return (
                  <Pressable
                    key={interaction.id}
                    style={({ pressed }) => [styles.interactionCard, pressed && styles.pressed]}
                    onPress={() => handleEditInteraction(interaction.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${interaction.type_display || 'Interaction'}, ${visibility}, ${dateLabel}`}
                    accessibilityHint="Edit or delete this interaction"
                  >
                    <View style={styles.interactionHeader}>
                      <Text style={styles.interactionType}>
                        {interaction.type_display}
                        <Text style={styles.interactionMeta}>{` (${visibility})`}</Text>
                      </Text>
                      <Text style={styles.interactionDate}>{dateLabel}</Text>
                      <Ionicons name="chevron-forward" size={16} color={theme.colors.textLight} />
                    </View>
                    {interaction.notes ? (
                      <Text style={styles.interactionNotes}>{interaction.notes}</Text>
                    ) : null}
                  </Pressable>
                );
              })
            ) : (
              <EmptyState
                icon="chatbubbles-outline"
                title="No interactions yet"
                message={`Log calls, meetups, and messages with ${person.first_name || 'this contact'} to keep track.`}
              />
            )}
          </View>
          <CustomButton
            title="Delete Contact"
            variant="text"
            icon="trash-outline"
            onPress={handleDeleteContact}
            loading={isDeleting}
            style={styles.deleteButton}
            textStyle={styles.deleteText}
          />
                </ScrollView>
              </View>
            </Animated.View>
          </View>
        </View>
      </View>
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  page: {
    flex: 1,
    paddingTop: spacing.sm,
  },
  pager: {
    flex: 1,
  },
  pagerViewport: {
    flex: 1,
    overflow: 'hidden',
  },
  pagerTrack: {
    flex: 1,
    flexDirection: 'row',
  },
  pagerPage: {
    flex: 1,
  },
  pageScroll: {
    flexGrow: 1,
    paddingBottom: spacing.huge,
  },
  profileHeaderRow: {
    marginHorizontal: screenPadding,
    marginBottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
  },
  placeholderAvatar: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    fontSize: theme.fontSize.display,
    fontWeight: '700',
  },
  nameContainer: {
    flex: 1,
    minWidth: 0,
    gap: spacing.xs,
  },
  nameValue: {
    ...theme.typography.title,
    color: theme.colors.textDark,
    flexShrink: 1,
  },
  nameSubtitle: {
    ...theme.typography.footnote,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },
  statsSection: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  statCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: theme.colors.background,
    borderRadius: theme.radius.sm,
    paddingVertical: spacing.xs,
    gap: spacing.xxs,
  },
  statValue: {
    fontSize: theme.fontSize.lg,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  statLabel: {
    ...theme.typography.caption,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },
  headingTabs: {
    marginHorizontal: screenPadding,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  headingTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    minHeight: theme.hitTarget,
  },
  headingTabText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.textLight,
  },
  headingTabTextActive: {
    color: theme.colors.primaryDark,
  },
  headingTabUnderline: {
    marginTop: spacing.sm,
    alignSelf: 'stretch',
    height: 2,
    backgroundColor: 'transparent',
    borderRadius: 1,
  },
  headingTabUnderlineActive: {
    backgroundColor: theme.colors.primaryDark,
  },
  infoSection: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.sm,
    padding: spacing.lg,
    gap: spacing.md,
    marginHorizontal: screenPadding,
  },
  flexShrink: {
    flexShrink: 1,
  },
  lastContactCard: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: theme.radius.xs,
    backgroundColor: theme.colors.primaryLight,
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.primaryDark,
  },
  lastContactIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lastContactCopy: {
    flex: 1,
    gap: spacing.xxs,
  },
  lastContactLabel: {
    ...theme.typography.caption,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  lastContactValue: {
    ...theme.typography.bodyStrong,
    color: theme.colors.text,
  },
  lastContactValueMuted: {
    color: theme.colors.textLight,
    fontWeight: '500',
    fontStyle: 'italic',
  },
  lastContactNotes: {
    ...theme.typography.bodySmall,
    color: theme.colors.text,
  },
  lastContactDate: {
    ...theme.typography.footnote,
    color: theme.colors.textLight,
  },
  subSectionTitle: {
    ...theme.typography.subheading,
    color: theme.colors.text,
  },
  detailsHiddenText: {
    ...theme.typography.footnote,
    color: theme.colors.textLight,
    fontStyle: 'italic',
  },
  infoRow: {
    gap: spacing.xxs,
    paddingVertical: spacing.xs,
  },
  label: {
    ...theme.typography.caption,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },
  infoValue: {
    ...theme.typography.body,
    color: theme.colors.text,
    flexShrink: 1,
  },
  linkValue: {
    color: theme.colors.primaryDark,
  },
  pressed: {
    opacity: 0.6,
  },
  tagContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  tag: {
    ...tagPill,
  },
  tagText: {
    ...theme.typography.bodySmall,
  },
  notesText: {
    ...theme.typography.callout,
    color: theme.colors.text,
  },
  mapContainer: {
    marginTop: spacing.sm,
    marginHorizontal: screenPadding,
    borderRadius: theme.radius.sm,
    overflow: 'hidden',
    height: 240,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.card,
  },
  map: {
    flex: 1,
  },
  mapFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
    gap: spacing.xs,
  },
  mapFallbackTitle: {
    ...theme.typography.bodyStrong,
    color: theme.colors.text,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  mapFallbackSubtitle: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  quickActionButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  interactionsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  interactionCard: {
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.xs,
    padding: spacing.md,
    gap: spacing.xs,
  },
  interactionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  interactionType: {
    flex: 1,
    ...theme.typography.callout,
    fontWeight: '600',
    color: theme.colors.text,
  },
  interactionDate: {
    ...theme.typography.footnote,
    color: theme.colors.textLight,
  },
  interactionNotes: {
    ...theme.typography.bodySmall,
    color: theme.colors.text,
  },
  interactionMeta: {
    ...theme.typography.footnote,
    color: theme.colors.textLight,
    fontStyle: 'italic',
  },
  deleteButton: {
    alignSelf: 'center',
    marginTop: spacing.xxl,
    paddingHorizontal: spacing.xxl,
  },
  deleteText: {
    color: theme.colors.dangerText,
  },
});

export default ContactProfileScreen;
