import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Animated, FlatList, Modal, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Toast from 'react-native-root-toast';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import EmptyState from '../../components/EmptyState';
import { formatEventListDate } from '../../components/events/eventDates';
import EventCard from '../../components/events/EventCard';
import useTodayISO from '../../components/events/useTodayISO';
import { eventDetailKey } from '../../components/events/useEventDetail';
import HeaderTextButton from '../../components/HeaderTextButton';
import IconButton from '../../components/IconButton';
import ScreenHeader from '../../components/ScreenHeader';
import ScreenWrapper from '../../components/ScreenWrapper';
import CreateTagModal from '../../components/tags/CreateTagModal';
import TagEditModal from '../../components/tags/TagEditModal';
import TagFilterRow from '../../components/tags/TagFilterRow';
import { screenPadding, spacing, useTheme } from '../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../helpers/api';
import { parseDateLocal } from '../../helpers/common';
import { tagStripStyles } from '../../helpers/tagStripStyles';
import { useEventInvites } from '../../helpers/useDashboard';
import useRefresh from '../../helpers/useRefresh';
import useSwipePager from '../../helpers/useSwipePager';
import { useSubmitGuard } from '../../helpers/useSubmitGuard';
import { useTags } from '../../helpers/useTags';

const getStart = (e) => (
  parseDateLocal(e?.start_date || e?.date) || new Date(0)
);
const getEnd = (e) => (
  parseDateLocal(e?.end_date || e?.start_date || e?.date) || getStart(e)
);
const getStartOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const getEndOfWeek = (date) => {
  const start = getStartOfDay(date);
  const day = start.getDay();
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + (6 - day));
};
const getEndOfMonth = (date) => new Date(date.getFullYear(), date.getMonth() + 1, 0);

const Events = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const queryClient = useQueryClient();
  const {
    data: eventsData,
    isLoading,
    error: eventsError,
    refetch: refetchEvents,
  } = useQuery({
    queryKey: ['events'],
    queryFn: () => apiFetch(ENDPOINTS.EVENTS),
    staleTime: 60 * 1000,
  });
  const events = useMemo(() => (Array.isArray(eventsData) ? eventsData : []), [eventsData]);
  const todayIso = useTodayISO();

  /* --------------------------------------------------
   * Event type selection (upcoming/past)
   * -------------------------------------------------- */
  const eventTypes = ['Upcoming', 'Past'];
  const {
    selectedIndex,
    pagerWidth,
    pagerTranslateX,
    panHandlers,
    snapToIndex,
    onPagerLayout,
  } = useSwipePager(eventTypes.length, { moveThreshold: 10, moveBias: 4 });

  /* --------------------------------------------------
   * Tag filtering (event types)
   * -------------------------------------------------- */
  const [selectedTags, setSelectedTags] = useState([]);

  const { data: tags = [], refetch: refetchTags } = useTags();
  const { data: invites = [], refetch: refetchInvites } = useEventInvites();
  const { refreshing, onRefresh } = useRefresh(refetchEvents, refetchTags, refetchInvites);
  const { isSubmitting: isBulkDeleting, run: runBulkDelete } = useSubmitGuard();

  const [modalVisible, setModalVisible] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const insets = useSafeAreaInsets();
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedEventIds, setSelectedEventIds] = useState(() => new Set());
  const [bulkDeleteModalVisible, setBulkDeleteModalVisible] = useState(false);
  const [bulkDeleteTargetIds, setBulkDeleteTargetIds] = useState([]);
  const [tagEditVisible, setTagEditVisible] = useState(false);
  const [tagEditTarget, setTagEditTarget] = useState(null);

  const toggleTag = useCallback((tag) => {
    setSelectedTags(prev => (
      prev.includes(tag) ? prev.filter(t => t !== tag) : [tag, ...prev]
    ));
  }, []);

  const handleTagFilterAfterEdit = useCallback(
    (updated) => {
      if (!tagEditTarget) return;
      const oldName = tagEditTarget.name;
      if (updated == null) {
        setSelectedTags((prev) => prev.filter((t) => t !== oldName));
        return;
      }
      const newName = updated.name;
      setSelectedTags((prev) => prev.map((t) => (t === oldName ? newName : t)));
    },
    [tagEditTarget]
  );

  /* --------------------------------------------------
   * Derived list
   * -------------------------------------------------- */
  const eventsByType = useMemo(() => {
    const today = parseDateLocal(todayIso);
    const buildEventsForType = (typeIndex) => {
      const timeFilteredEvents = events.filter(event => {
        const eventEndDate = getEnd(event);
        return typeIndex === 0 ? eventEndDate >= today : eventEndDate < today;
      });

      // Filter by tags if any are selected
      const tagFilteredEvents = selectedTags.length === 0
        ? timeFilteredEvents
        : timeFilteredEvents.filter(event =>
          selectedTags.every(tagName =>
            event.tags?.some(tag => tag.name === tagName)
          )
        );

      // Sort events based on their dates.
      // Birthday windowing now comes from backend virtual birthday events.
      return tagFilteredEvents.sort((a, b) => {
        const dateA = getStart(a);
        const dateB = getStart(b);
        return typeIndex === 0
          ? dateA.getTime() - dateB.getTime()
          : dateB.getTime() - dateA.getTime();
      });
    };

    return [buildEventsForType(0), buildEventsForType(1)];
  }, [events, selectedTags, todayIso]);

  const getEventId = useCallback((event) => (
    event?.id != null ? String(event.id) : null
  ), []);
  const isSelectableEvent = useCallback((event) => (
    Boolean(getEventId(event)) && !event?.is_virtual
  ), [getEventId]);

  const upcomingListItems = useMemo(() => {
    const upcomingEvents = eventsByType[0] || [];
    if (upcomingEvents.length === 0) return [];

    const today = parseDateLocal(todayIso);
    const endOfWeek = getEndOfWeek(today);
    const endOfMonth = getEndOfMonth(today);

    const buckets = {
      today: [],
      thisWeek: [],
      thisMonth: [],
      later: [],
    };

    upcomingEvents.forEach((event) => {
      const eventDate = getStartOfDay(getStart(event));
      if (eventDate.getTime() === today.getTime()) {
        buckets.today.push(event);
      } else if (eventDate <= endOfWeek) {
        buckets.thisWeek.push(event);
      } else if (eventDate <= endOfMonth) {
        buckets.thisMonth.push(event);
      } else {
        buckets.later.push(event);
      }
    });

    const orderedSections = [
      { key: 'today', title: 'Today' },
      { key: 'thisWeek', title: 'This Week' },
      { key: 'thisMonth', title: 'This Month' },
      { key: 'later', title: 'Later' },
    ];

    return orderedSections.flatMap((section) => {
      const sectionEvents = buckets[section.key];
      if (!sectionEvents || sectionEvents.length === 0) return [];
      return [
        { type: 'header', key: `header-${section.key}`, title: section.title },
        ...sectionEvents.map((event) => ({ type: 'event', key: `event-${event.id}`, event })),
      ];
    });
  }, [eventsByType, todayIso]);
  const pastListItems = useMemo(() => {
    const pastEvents = eventsByType[1] || [];
    if (pastEvents.length === 0) return [];

    const today = parseDateLocal(todayIso);
    const lastWeekStart = new Date(today);
    lastWeekStart.setDate(lastWeekStart.getDate() - 7);
    const lastMonthStart = new Date(today);
    lastMonthStart.setDate(lastMonthStart.getDate() - 30);

    const buckets = {
      lastWeek: [],
      lastMonth: [],
      everythingPastThat: [],
    };

    pastEvents.forEach((event) => {
      const eventDate = getStartOfDay(getStart(event));
      if (eventDate >= lastWeekStart) {
        buckets.lastWeek.push(event);
      } else if (eventDate >= lastMonthStart) {
        buckets.lastMonth.push(event);
      } else {
        buckets.everythingPastThat.push(event);
      }
    });

    const orderedSections = [
      { key: 'lastWeek', title: 'Last Week' },
      { key: 'lastMonth', title: 'Last Month' },
      { key: 'everythingPastThat', title: 'Earlier' },
    ];

    return orderedSections.flatMap((section) => {
      const sectionEvents = buckets[section.key];
      if (!sectionEvents || sectionEvents.length === 0) return [];
      return [
        { type: 'header', key: `header-${section.key}`, title: section.title },
        ...sectionEvents.map((event) => ({ type: 'event', key: `event-${event.id}`, event })),
      ];
    });
  }, [eventsByType, todayIso]);

  const selectedCount = selectedEventIds.size;
  const modalTargetIds = useMemo(
    () => (bulkDeleteTargetIds.length > 0 ? bulkDeleteTargetIds : [...selectedEventIds]),
    [bulkDeleteTargetIds, selectedEventIds]
  );
  const modalTargetCount = modalTargetIds.length;
  const selectedEventsPreview = useMemo(() => {
    if (modalTargetIds.length === 0) return [];

    const selectedLookup = new Set(modalTargetIds);
    const combinedEvents = [...(eventsByType[0] || []), ...(eventsByType[1] || [])];
    const uniqueSelected = new Map();

    combinedEvents.forEach((event) => {
      const eventId = getEventId(event);
      if (!eventId || !selectedLookup.has(eventId) || uniqueSelected.has(eventId)) return;
      uniqueSelected.set(eventId, event);
    });

    return [...uniqueSelected.values()].sort((a, b) => getStart(a).getTime() - getStart(b).getTime());
  }, [eventsByType, getEventId, modalTargetIds]);
  const allSelectableIds = useMemo(() => {
    const ids = new Set();

    // Upcoming page contains section header rows + event rows.
    upcomingListItems.forEach((item) => {
      if (item?.type === 'header') return;
      const event = item?.event || item;
      if (!isSelectableEvent(event)) return;
      const eventId = getEventId(event);
      if (eventId) ids.add(eventId);
    });

    // Past page contains section header rows + event rows.
    pastListItems.forEach((item) => {
      if (item?.type === 'header') return;
      const event = item?.event || item;
      if (!isSelectableEvent(event)) return;
      const eventId = getEventId(event);
      if (eventId) ids.add(eventId);
    });

    return ids;
  }, [getEventId, isSelectableEvent, pastListItems, upcomingListItems]);

  useEffect(() => {
    if (!isSelectionMode) return;

    setSelectedEventIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set([...prev].filter((id) => allSelectableIds.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [allSelectableIds, isSelectionMode]);

  const handleToggleSelection = useCallback((event) => {
    const eventId = getEventId(event);
    if (!eventId || !isSelectableEvent(event)) return;

    setSelectedEventIds((prev) => {
      const next = new Set(prev);
      if (next.has(eventId)) {
        next.delete(eventId);
      } else {
        next.add(eventId);
      }
      return next;
    });
  }, [getEventId, isSelectableEvent]);

  const handleSelectionDisabledPress = useCallback((event) => {
    if (event?.type === 'birthday' || event?.is_virtual) {
      Toast.show(
        'Birthday events are auto-generated from contacts and cannot be deleted here.',
        {
          duration: Toast.durations.LONG,
          position: Toast.positions.BOTTOM,
          backgroundColor: theme.colors.text,
        }
      );
      return;
    }

    Toast.show('This event cannot be deleted from bulk selection.', {
      duration: Toast.durations.SHORT,
      position: Toast.positions.BOTTOM,
      backgroundColor: theme.colors.text,
    });
  }, [theme]);

  const handleEnterSelectionMode = useCallback(() => {
    setSelectedEventIds(new Set());
    setIsSelectionMode(true);
  }, []);

  const handleExitSelectionMode = useCallback(() => {
    setBulkDeleteModalVisible(false);
    setBulkDeleteTargetIds([]);
    setSelectedEventIds(new Set());
    setIsSelectionMode(false);
  }, []);

  const handleBulkDelete = useCallback(() => {
    const idsToDelete = [...modalTargetIds];
    if (idsToDelete.length === 0) return;

    runBulkDelete(async () => {
      const results = await Promise.allSettled(
        idsToDelete.map((id) => apiFetch(`${ENDPOINTS.EVENTS}${id}/`, { method: 'DELETE' }))
      );

      const failedIds = [];
      let deletedCount = 0;
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          deletedCount += 1;
          queryClient.removeQueries({ queryKey: eventDetailKey(idsToDelete[index]) });
        } else {
          failedIds.push(idsToDelete[index]);
        }
      });

      if (deletedCount > 0) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['events'] }),
          queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        ]);
      }

      if (failedIds.length === 0) {
        Toast.show(
          deletedCount === 1
            ? 'Deleted 1 event'
            : `Deleted ${deletedCount} events`,
          {
            duration: Toast.durations.LONG,
            position: Toast.positions.BOTTOM,
            backgroundColor: theme.colors.success,
          }
        );
        handleExitSelectionMode();
        return;
      }

      if (deletedCount > 0) {
        Toast.show(
          `Deleted ${deletedCount} events, ${failedIds.length} failed`,
          {
            duration: Toast.durations.LONG,
            position: Toast.positions.BOTTOM,
            backgroundColor: theme.colors.warning,
          }
        );
      } else {
        Toast.show('Failed to delete selected events', {
          duration: Toast.durations.LONG,
          position: Toast.positions.BOTTOM,
          backgroundColor: theme.colors.error,
        });
      }

      setSelectedEventIds(new Set(failedIds));
      setBulkDeleteModalVisible(false);
      setBulkDeleteTargetIds([]);
      setIsSelectionMode(true);
    });
  }, [handleExitSelectionMode, modalTargetIds, queryClient, runBulkDelete, theme]);

  const openBulkDeleteModal = useCallback(() => {
    const targetIds = [...selectedEventIds];
    if (targetIds.length === 0) return;
    setBulkDeleteTargetIds(targetIds);
    setBulkDeleteModalVisible(true);
  }, [selectedEventIds]);

  const renderEventItem = useCallback(({ item }) => {
    if (item?.type === 'header') {
      return (
        <View style={styles.sectionDivider}>
          <View style={styles.sectionDividerLine} />
          <Text style={styles.sectionDividerText}>{item.title}</Text>
          <View style={styles.sectionDividerLine} />
        </View>
      );
    }
    const event = item.event || item;
    const eventId = getEventId(event);
    return (
      <EventCard
        event={event}
        isSelectionMode={isSelectionMode}
        isSelected={Boolean(eventId && selectedEventIds.has(eventId))}
        isSelectionDisabled={!isSelectableEvent(event)}
        onToggleSelect={handleToggleSelection}
        onSelectionDisabledPress={handleSelectionDisabledPress}
      />
    );
  }, [
    getEventId,
    handleSelectionDisabledPress,
    handleToggleSelection,
    isSelectableEvent,
    isSelectionMode,
    selectedEventIds,
    styles,
  ]);
  const eventKeyExtractor = useCallback((item, index) => (
    item.key || item.id?.toString() || `list-item-${index}`
  ), []);

  const clearTagFilters = useCallback(() => setSelectedTags([]), []);

  const renderEmptyState = (pageIndex) => {
    if (isLoading) {
      return (
        <View style={styles.loadingState}>
          <ActivityIndicator color={theme.colors.primaryDark} accessibilityLabel="Loading events" />
        </View>
      );
    }
    if (eventsError && !eventsData) {
      return (
        <EmptyState
          icon="cloud-offline-outline"
          title="Couldn't load events"
          message={eventsError.message || 'Something went wrong. Please try again.'}
          actionLabel="Try again"
          actionVariant="outline"
          onAction={() => refetchEvents()}
        />
      );
    }
    if (selectedTags.length > 0) {
      return (
        <EmptyState
          icon="pricetags-outline"
          title="No events match these tags"
          actionLabel="Clear filters"
          actionVariant="outline"
          onAction={clearTagFilters}
        />
      );
    }
    if (pageIndex === 1) {
      return (
        <EmptyState
          icon="time-outline"
          title="No past events"
          message="Events you've had will show up here"
        />
      );
    }
    return (
      <EmptyState
        icon="calendar-outline"
        title="No upcoming events"
        message={events.length === 0
          ? 'Add your first event to start tracking important dates'
          : 'Add an event to see it here'}
        actionLabel="Add event"
        onAction={() => router.push('/events/new')}
      />
    );
  };

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <ScreenHeader
          variant="large"
          title="Events"
          showBack={false}
          right={isSelectionMode ? (
            <>
              <HeaderTextButton title="Cancel" onPress={handleExitSelectionMode} disabled={isBulkDeleting} />
              <HeaderTextButton
                title={`Delete (${selectedCount})`}
                destructive
                onPress={openBulkDeleteModal}
                disabled={selectedCount === 0}
                loading={isBulkDeleting}
              />
            </>
          ) : (
            <>
              <View>
                <IconButton
                  name="mail-outline"
                  size={26}
                  onPress={() => router.push('/events/invites')}
                  accessibilityLabel={invites.length > 0 ? `Event invites, ${invites.length} pending` : 'Event invites'}
                />
                {invites.length > 0 && (
                  <View style={styles.badge} pointerEvents="none">
                    <Text style={styles.badgeText} maxFontSizeMultiplier={1.3}>{invites.length}</Text>
                  </View>
                )}
              </View>
              <IconButton
                name="ellipsis-horizontal-circle-outline"
                size={26}
                onPress={() => setMenuVisible(true)}
                accessibilityLabel="More options"
              />
            </>
          )}
        />

      {/* Event type selector */}
        <View style={styles.headingTabs} accessibilityRole="tablist">
          {eventTypes.map((type, index) => {
            const isActive = index === selectedIndex;
            return (
              <Pressable
                key={type}
                style={styles.headingTab}
                onPress={() => snapToIndex(index)}
                accessibilityRole="tab"
                accessibilityLabel={`${type} events`}
                accessibilityState={{ selected: isActive }}
              >
                <Text style={[styles.headingTabText, isActive && styles.headingTabTextActive]}>
                  {type}
                </Text>
                <View style={[styles.headingTabUnderline, isActive && styles.headingTabUnderlineActive]} />
              </Pressable>
            );
          })}
        </View>

      {/* Tag filter strip */}
      <View style={[styles.tagStrip, styles.eventsTagStrip]}>
        <Pressable
          style={({ pressed }) => [styles.plusButton, pressed && styles.pressed]}
          onPress={() => setModalVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Create tag"
        >
          <View style={styles.plusCircle}>
            <Ionicons name="add" size={20} color={theme.colors.onPrimary} />
          </View>
        </Pressable>

        <View style={styles.tagScroll}>
          {tags.length === 0 ? (
            <View style={styles.chipRow}>
              <View style={styles.ghostTag} pointerEvents="none">
                <Text style={styles.ghostTagText}>Create tags to organize events</Text>
              </View>
            </View>
          ) : (
            <TagFilterRow
              tags={tags}
              selectedNames={selectedTags}
              onToggle={toggleTag}
              onLongPress={(tag) => {
                setTagEditTarget(tag);
                setTagEditVisible(true);
              }}
            />
          )}
          {/* right-edge fade */}
          {tags.length > 0 && (
            <LinearGradient
              colors={[`${theme.colors.background}00`, theme.colors.background]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.tagFade}
              pointerEvents="none"
            />
          )}
        </View>

      <TagEditModal
        visible={tagEditVisible}
        tag={tagEditTarget}
        onClose={() => {
          setTagEditVisible(false);
          setTagEditTarget(null);
        }}
        onAfterChange={handleTagFilterAfterEdit}
      />

      <CreateTagModal visible={modalVisible} onClose={() => setModalVisible(false)} />
      </View>

      <View
        style={styles.listSwipeArea}
        onLayout={onPagerLayout}
      >
        <View style={styles.pagerViewport}>
          <Animated.View
            {...panHandlers}
            style={[
              styles.pagerTrack,
              {
                width: pagerWidth ? pagerWidth * eventTypes.length : '200%',
                transform: [{ translateX: pagerTranslateX }],
              },
            ]}
          >
            {eventTypes.map((_, pageIndex) => {
              const currentPageData = pageIndex === 0 ? upcomingListItems : pastListItems;
              return (
                <View
                  key={`events-page-${pageIndex}`}
                  style={[styles.pagerPage, pagerWidth ? { width: pagerWidth } : null]}
                >
                  <FlatList
                    data={currentPageData}
                    keyExtractor={eventKeyExtractor}
                    renderItem={renderEventItem}
                    contentContainerStyle={styles.listContent}
                    ListEmptyComponent={renderEmptyState(pageIndex)}
                    refreshControl={(
                      <RefreshControl
                        refreshing={refreshing}
                        onRefresh={onRefresh}
                        tintColor={theme.colors.primaryDark}
                      />
                    )}
                    removeClippedSubviews
                    initialNumToRender={8}
                    maxToRenderPerBatch={8}
                    windowSize={7}
                  />
                </View>
              );
            })}
          </Animated.View>
        </View>
      </View>
      </View>

      {!isSelectionMode && (
        <View style={styles.addEventFabContainer} pointerEvents="box-none">
          <Pressable
            style={styles.addEventFab}
            onPress={() => router.push('/events/new')}
            accessibilityRole="button"
            accessibilityLabel="Add event"
          >
            <Ionicons name="add" size={32} color={theme.colors.onPrimary} />
          </Pressable>
        </View>
      )}

      <Modal visible={menuVisible} transparent animationType="fade" onRequestClose={() => setMenuVisible(false)}>
        <View style={styles.container} accessibilityViewIsModal>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setMenuVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
          />
          {/* Just below the header button that opens it. */}
          <View style={[styles.menu, { top: insets.top + spacing.sm + theme.hitTarget }]}>
            <Pressable
              style={({ pressed }) => [styles.menuOption, pressed && styles.pressed]}
              accessibilityRole="button"
              onPress={() => {
                setMenuVisible(false);
                handleEnterSelectionMode();
              }}
            >
              <Ionicons name="checkbox-outline" size={20} color={theme.colors.text} />
              <Text style={styles.menuOptionText}>Select events</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal
        visible={bulkDeleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setBulkDeleteModalVisible(false);
          setBulkDeleteTargetIds([]);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle} accessibilityRole="header">Delete Selected Events</Text>
            <Text style={styles.bulkDeleteMessage}>
              {isBulkDeleting
                ? `Deleting ${modalTargetCount} event${modalTargetCount === 1 ? '' : 's'}...`
                : `Delete ${modalTargetCount} selected event${modalTargetCount === 1 ? '' : 's'}? This action cannot be undone.${selectedEventsPreview.some((e) => e.invite_status) ? " You'll leave events hosted by others." : ''}`}
            </Text>
            {selectedEventsPreview.length > 0 && (
              <View style={styles.bulkDeleteList}>
                {selectedEventsPreview.slice(0, 5).map((event) => (
                  <View key={`delete-preview-${event.id}`} style={styles.bulkDeleteListItemRow}>
                    <Text style={styles.bulkDeleteListItemTitle} numberOfLines={1}>
                      {event.display_title || event.title}
                    </Text>
                    <Text style={styles.bulkDeleteListItemDate} numberOfLines={1}>
                      {formatEventListDate(event)}
                    </Text>
                  </View>
                ))}
                {selectedEventsPreview.length > 5 && (
                  <Text style={styles.bulkDeleteListMore}>
                    +{selectedEventsPreview.length - 5} more
                  </Text>
                )}
              </View>
            )}
            <View style={styles.modalActions}>
              <Pressable
                style={({ pressed }) => [styles.modalBtn, pressed && styles.pressed]}
                onPress={() => {
                  setBulkDeleteModalVisible(false);
                  setBulkDeleteTargetIds([]);
                }}
                disabled={isBulkDeleting}
                accessibilityRole="button"
                accessibilityState={{ disabled: isBulkDeleting }}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.modalBtn, pressed && styles.pressed]}
                onPress={handleBulkDelete}
                disabled={isBulkDeleting}
                accessibilityRole="button"
                accessibilityState={{ disabled: isBulkDeleting, busy: isBulkDeleting }}
              >
                <Text style={styles.deleteText}>{isBulkDeleting ? 'Deleting...' : 'Delete'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  ...tagStripStyles(theme),
  container: {
    flex: 1,
  },
  badge: {
    position: 'absolute',
    top: spacing.xs,
    right: spacing.xxs,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: spacing.xs,
    backgroundColor: theme.colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: theme.colors.onPrimary,
    fontSize: theme.fontSize.xs,
    fontWeight: '700',
  },
  eventsTagStrip: {
    marginTop: spacing.sm,
  },
  headingTabs: {
    marginHorizontal: screenPadding,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    gap: spacing.sm,
  },
  headingTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    minHeight: theme.hitTarget,
  },
  headingTabText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fonts.semibold,
    color: theme.colors.textLight,
  },
  headingTabTextActive: {
    color: theme.colors.primaryDark,
  },
  headingTabUnderline: {
    marginTop: spacing.sm,
    width: '100%',
    height: 2,
    backgroundColor: 'transparent',
    borderRadius: 1,
  },
  headingTabUnderlineActive: {
    backgroundColor: theme.colors.primaryDark,
  },
  listContent: {
    paddingBottom: 160,
  },
  addEventFabContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: spacing.md,
    alignItems: 'center',
    pointerEvents: 'box-none',
  },
  addEventFab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadows.large,
  },
  sectionDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: screenPadding,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: theme.colors.background,
  },
  sectionDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: theme.colors.border,
  },
  sectionDividerText: {
    fontSize: theme.fontSize.caption,
    fontWeight: theme.fonts.bold,
    color: theme.colors.textLight,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  listSwipeArea: {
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
  loadingState: {
    alignItems: 'center',
    paddingTop: spacing.xxxl,
  },
  pressed: {
    opacity: 0.6,
  },

  /* Modal */
  menu: {
    position: 'absolute',
    right: spacing.md,
    minWidth: 200,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    backgroundColor: theme.colors.elevated,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadows.medium,
  },
  menuOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: theme.hitTarget,
  },
  menuOptionText: {
    ...theme.typography.body,
    color: theme.colors.text,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: theme.colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xxl,
  },
  modalContent: {
    backgroundColor: theme.colors.elevated,
    borderRadius: theme.radius.md,
    padding: spacing.xl,
    width: '100%',
    maxWidth: 420,
  },
  modalTitle: {
    ...theme.typography.heading,
    marginBottom: spacing.md,
    color: theme.colors.text,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.xs,
  },
  modalBtn: {
    minHeight: theme.hitTarget,
    minWidth: theme.hitTarget,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
  },
  deleteText: {
    color: theme.colors.dangerText,
    fontSize: theme.fontSize.md,
    fontWeight: theme.fonts.bold,
  },
  bulkDeleteMessage: {
    ...theme.typography.callout,
    color: theme.colors.text,
    marginBottom: spacing.md,
  },
  bulkDeleteList: {
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  bulkDeleteListItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  bulkDeleteListItemTitle: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.text,
    fontSize: theme.fontSize.footnote,
  },
  bulkDeleteListItemDate: {
    color: theme.colors.textLight,
    fontSize: theme.fontSize.caption,
    textAlign: 'right',
  },
  bulkDeleteListMore: {
    color: theme.colors.textLight,
    fontSize: theme.fontSize.footnote,
    fontStyle: 'italic',
    marginTop: spacing.xxs,
  },
});

export default Events;