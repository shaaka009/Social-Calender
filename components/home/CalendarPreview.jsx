import { Ionicons } from '@expo/vector-icons';
import { Calendar } from '@super-calendar/native';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Reanimated, { Easing as ReanimatedEasing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { EVENT_TYPES } from '../../constants/eventTypes';
import { screenPadding, spacing, theme } from '../../constants/theme';
import { readableTextOn } from '../../helpers/color';
import { formatDate, formatDateLocal, parseDateLocal } from '../../helpers/common';
import IconButton from '../IconButton';
import { buildEventsByDate, getEventRange, toIsoDate } from './calendarPreviewCalculations';

const RANGE_COLOR = theme.colors.primaryLight;
// Weekday labels plus one row per week the month actually needs (4–6).
const WEEKDAY_HEADER_HEIGHT = 24;
const WEEK_ROW_HEIGHT = 79;
// One tall week row, so a day can show more events than the month's two lanes.
const WEEK_VIEW_HEIGHT = 280;
// Shared by the Week/Month pill and the calendar height. Change this to retime both.
const VIEW_SWITCH_MS = 300;
const SUBDUED_TAG_COLOR_MAP = {
  '#ff8c00': '#ffe8cc', // orange
  '#ff4d4f': '#ffd8d9', // red
  '#40a9ff': '#d9efff', // blue
  '#52c41a': '#dcf3d0', // green
  '#faad14': '#ffefcc', // yellow
  '#722ed1': '#e6d8f8', // purple
  '#13c2c2': '#d2f3f3', // teal
};

const getEventColor = (event) => {
  if (event?.tags?.length > 0 && event.tags[0]?.color) {
    const normalizedTagColor = String(event.tags[0].color).trim().toLowerCase();
    return SUBDUED_TAG_COLOR_MAP[normalizedTagColor] || RANGE_COLOR;
  }
  if (event?.type === 'birthday') {
    return theme.colors.dangerLight;
  }
  return RANGE_COLOR;
};

// Sunday-start weeks from the first of the month through the week that holds its last day.
const weeksInMonth = (date) => {
  const firstWeekday = new Date(date.getFullYear(), date.getMonth(), 1).getDay();
  const days = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return Math.ceil((firstWeekday + days) / 7);
};

const startOfWeek = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay());

const weekLabel = (date) => {
  const start = startOfWeek(date);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  const startText = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const endText = end.toLocaleDateString('en-US', {
    month: start.getMonth() === end.getMonth() ? undefined : 'short',
    day: 'numeric',
    year: start.getFullYear() === end.getFullYear() ? undefined : 'numeric',
  });
  if (start.getFullYear() !== end.getFullYear()) return `${startText}, ${start.getFullYear()} – ${endText}`;
  return `${startText} – ${endText}, ${start.getFullYear()}`;
};

const toCalendarEvent = (event) => {
  const range = getEventRange(event);
  if (!range) return null;
  const start = parseDateLocal(range.startDate);
  const endDay = parseDateLocal(range.endDate);
  if (!start || !endDay) return null;
  // super-calendar treats `end` as exclusive, so the last included day is the day after.
  const end = new Date(endDay.getFullYear(), endDay.getMonth(), endDay.getDate() + 1);
  return {
    calendarId: `${event.id ?? event.title}-${range.startDate}`,
    id: event.id,
    title: event.display_title || event.title || 'Event',
    start,
    end,
    allDay: true,
    color: getEventColor(event),
  };
};

const calendarTheme = {
  colors: {
    text: theme.colors.text,
    textMuted: theme.colors.textLight,
    textDisabled: theme.colors.textLight,
    gridLine: theme.colors.border,
    surface: theme.colors.background,
    todayBackground: theme.colors.primaryDark,
    todayText: theme.colors.onPrimary,
    eventBackground: RANGE_COLOR,
    eventText: theme.colors.text,
  },
  text: {
    monthTitle: { fontSize: theme.fontSize.md, fontWeight: '600' },
    weekday: { fontSize: theme.fontSize.sm, fontWeight: '600' },
    dateCell: { fontSize: theme.fontSize.sm, fontWeight: '400' },
    eventTitle: { fontSize: theme.fontSize.xs, fontWeight: theme.fonts.medium, lineHeight: 14 },
    more: { fontSize: theme.fontSize.xs, fontWeight: theme.fonts.semibold },
  },
};

const EventPreview = ({ event, onPress }) => {
  const personName = event.person
    ? `${event.person.first_name || ''} ${event.person.last_name || ''}`.trim()
    : '';
  return (
    <Pressable
      style={({ pressed }) => [styles.eventPreview, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[event.title, personName].filter(Boolean).join(', ')}
    >
      <View style={styles.eventIcon}>
        <Ionicons
          name={EVENT_TYPES.find(t => t.value === event.type)?.icon || 'calendar-outline'}
          size={28}
          color={theme.colors.primary}
        />
        {event.person && (
          <View style={[
            styles.eventBadge,
            { backgroundColor: event.type === 'birthday' ? theme.colors.danger : theme.colors.primaryDark }
          ]}>
            <Ionicons name="person" size={12} color={theme.colors.onPrimary} />
          </View>
        )}
      </View>
      <View style={styles.eventInfo}>
        <Text style={styles.eventTitle} numberOfLines={2}>{event.title}</Text>
        <View style={styles.eventDetails}>
          {personName ? (
            <Text style={styles.eventPerson} numberOfLines={1}>{personName}</Text>
          ) : null}
          {event.tags && event.tags.length > 0 && (
            <View style={styles.tagContainer}>
              {event.tags.map(tag => {
                const tagColor = tag.color || theme.colors.primary;
                return (
                  <View key={tag.id} style={[styles.tag, { backgroundColor: tagColor }]}>
                    <Text style={[styles.tagText, { color: readableTextOn(tagColor) }]}>{tag.name}</Text>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
};

const CalendarPreview = ({ events = [] }) => {
  const [selectedDate, setSelectedDate] = useState(null);
  const [showEventModal, setShowEventModal] = useState(false);
  const [monthDate, setMonthDate] = useState(() => new Date());
  const [view, setView] = useState('week');
  const [optionWidth, setOptionWidth] = useState(0);
  const slide = useRef(new Animated.Value(0)).current;
  const thumbShift = useMemo(
    () => slide.interpolate({ inputRange: [0, 1], outputRange: [0, optionWidth] }),
    [slide, optionWidth]
  );

  const slideTo = (next) => {
    Animated.timing(slide, {
      toValue: next === 'month' ? 1 : 0,
      duration: VIEW_SWITCH_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };
  const closeEventModal = React.useCallback(() => {
    setShowEventModal(false);
  }, []);

  const getDateStr = (event) => event?.start_date || event?.date || null;
  const activeYear = monthDate.getFullYear();

  const validEvents = React.useMemo(
    () => events.filter((event) => getEventRange(event)),
    [events]
  );

  const recurringBirthdaySources = React.useMemo(
    () => validEvents.filter(
      (event) => event?.type === 'birthday' && event?.is_virtual && event?.source === 'person_birthday'
    ),
    [validEvents]
  );

  // Expand virtual birthdays around the currently viewed year so the home calendar
  // shows birthday dots across years without changing events-tab behavior.
  const recurringBirthdayEvents = React.useMemo(() => {
    const expandedEvents = [];
    const seenRecurringKeys = new Set();

    recurringBirthdaySources.forEach((event) => {
      const dateStr = getDateStr(event);
      const [, rawMonth, rawDay] = dateStr.split('-').map(Number);
      if (!rawMonth || !rawDay) return;

      const personKey = event.person_id || event.person?.id || event.id;
      const dedupeKey = `${personKey}-${rawMonth}-${rawDay}`;
      if (seenRecurringKeys.has(dedupeKey)) return;
      seenRecurringKeys.add(dedupeKey);

      const birthYear = Number(String(event.person?.birthday || event.people?.[0]?.birthday || '').slice(0, 4));
      const baseTitle = event.title || 'Birthday';
      for (let year = activeYear - 8; year <= activeYear + 8; year += 1) {
        const birthdayDate = toIsoDate(year, rawMonth, rawDay);
        const age = birthYear > 0 ? year - birthYear : 0;
        expandedEvents.push({
          ...event,
          // Keep the original id so the detail screen can find this birthday in the list cache.
          start_date: birthdayDate,
          end_date: birthdayDate,
          display_title: age > 0 ? `${baseTitle} (turning ${age})` : baseTitle,
        });
      }
    });

    return expandedEvents;
  }, [activeYear, recurringBirthdaySources]);

  const nonRecurringEvents = React.useMemo(
    () => validEvents.filter(
      (event) => !(event?.type === 'birthday' && event?.is_virtual && event?.source === 'person_birthday')
    ),
    [validEvents]
  );

  const calendarEvents = React.useMemo(
    () => [...nonRecurringEvents, ...recurringBirthdayEvents],
    [nonRecurringEvents, recurringBirthdayEvents]
  );

  const eventsByDate = React.useMemo(() => buildEventsByDate(calendarEvents), [calendarEvents]);

  const monthEvents = React.useMemo(
    () => calendarEvents.map(toCalendarEvent).filter(Boolean),
    [calendarEvents]
  );

  const openDay = React.useCallback((day) => {
    const dateString = formatDateLocal(day);
    if (!eventsByDate[dateString]) return;
    setSelectedDate(dateString);
    setShowEventModal(true);
  }, [eventsByDate]);

  const shiftPeriod = (delta) => {
    setMonthDate((current) => (
      view === 'week'
        ? new Date(current.getFullYear(), current.getMonth(), current.getDate() + delta * 7)
        : new Date(current.getFullYear(), current.getMonth() + delta, 1)
    ));
  };

  const showWeek = () => {
    const today = new Date();
    const sameMonth = today.getFullYear() === monthDate.getFullYear() && today.getMonth() === monthDate.getMonth();
    setMonthDate(sameMonth ? today : monthDate);
    slideTo('week');
    setView('week');
  };

  const periodLabel = view === 'week'
    ? weekLabel(monthDate)
    : monthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const monthWeeks = weeksInMonth(monthDate);
  const monthHeight = WEEKDAY_HEADER_HEIGHT + monthWeeks * WEEK_ROW_HEIGHT;
  const calendarHeight = view === 'week' ? WEEK_VIEW_HEIGHT : monthHeight;
  // Height has to reflow the page, so it cannot use the native driver. Reanimated runs it on the UI thread.
  const frameHeight = useSharedValue(WEEK_VIEW_HEIGHT);
  const frameStyle = useAnimatedStyle(() => ({ height: frameHeight.value }));

  useEffect(() => {
    frameHeight.value = withTiming(calendarHeight, {
      duration: VIEW_SWITCH_MS,
      easing: ReanimatedEasing.out(ReanimatedEasing.cubic),
    });
  }, [calendarHeight, frameHeight]);

  return (
    <View style={styles.container}>
      <View style={styles.monthNav}>
        <IconButton
          name="chevron-back"
          onPress={() => shiftPeriod(-1)}
          accessibilityLabel={view === 'week' ? 'Previous week' : 'Previous month'}
          color={theme.colors.primaryDark}
        />
        <Text style={styles.monthLabel} accessibilityRole="header">{periodLabel}</Text>
        <IconButton
          name="chevron-forward"
          onPress={() => shiftPeriod(1)}
          accessibilityLabel={view === 'week' ? 'Next week' : 'Next month'}
          color={theme.colors.primaryDark}
        />
      </View>
      <Reanimated.View style={[styles.calendarFrame, frameStyle]}>
        {/* Both stay mounted so the switch does not blank the calendar while the next view loads. */}
        <View
          pointerEvents={view === 'week' ? 'auto' : 'none'}
          accessibilityElementsHidden={view !== 'week'}
          importantForAccessibility={view === 'week' ? 'auto' : 'no-hide-descendants'}
          style={[styles.calendarLayer, { height: WEEK_VIEW_HEIGHT, opacity: view === 'week' ? 1 : 0 }]}
        >
          <Calendar
            mode="multiweek"
            numberOfWeeks={1}
            date={monthDate}
            events={monthEvents}
            weekStartsOn={0}
            showTitle={false}
            highlightWeekends={false}
            ellipsizeTitle
            moreLabel="+{moreCount}"
            getEventId={(event) => event.calendarId}
            theme={calendarTheme}
            eventCellStyle={(event) => ({ backgroundColor: event.color })}
            onChangeDate={(next) => setMonthDate(next)}
            onPressDay={openDay}
            onPressMore={(_hidden, day) => openDay(day)}
            onPressEvent={(event) => {
              if (event.id) router.push(`/events/${event.id}`);
            }}
          />
        </View>
        <View
          pointerEvents={view === 'month' ? 'auto' : 'none'}
          accessibilityElementsHidden={view !== 'month'}
          importantForAccessibility={view === 'month' ? 'auto' : 'no-hide-descendants'}
          style={[styles.calendarLayer, { height: monthHeight, opacity: view === 'month' ? 1 : 0 }]}
        >
          <Calendar
            mode="month"
            date={monthDate}
            events={monthEvents}
            weekStartsOn={0}
            showTitle={false}
            highlightWeekends={false}
            maxVisibleEventCount={2}
            ellipsizeTitle
            moreLabel="+{moreCount}"
            getEventId={(event) => event.calendarId}
            theme={calendarTheme}
            eventCellStyle={(event) => ({ backgroundColor: event.color })}
            onChangeDate={(next) => setMonthDate(next)}
            onPressDay={openDay}
            onPressMore={(_hidden, day) => openDay(day)}
            onPressEvent={(event) => {
              if (event.id) router.push(`/events/${event.id}`);
            }}
          />
        </View>
      </Reanimated.View>
      <View style={styles.viewToggle}>
        {optionWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[styles.viewThumb, { width: optionWidth, transform: [{ translateX: thumbShift }] }]}
          />
        )}
        {['week', 'month'].map((option) => {
          const selected = view === option;
          return (
            <Pressable
              key={option}
              onPress={() => {
                if (option === 'week') showWeek();
                else {
                  slideTo('month');
                  setView('month');
                }
              }}
              onLayout={(event) => {
                const width = event.nativeEvent.layout.width;
                setOptionWidth((current) => (width > current ? width : current));
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={option === 'week' ? 'Week view' : 'Month view'}
              style={[styles.viewOption, optionWidth > 0 && { width: optionWidth }]}
            >
              <Text style={[styles.viewOptionText, selected && styles.viewOptionTextSelected]}>
                {option === 'week' ? 'Week' : 'Month'}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {calendarEvents.length === 0 && (
        <Text style={styles.emptyText}>No upcoming events</Text>
      )}

      {/* Event Modal — dismiss is a sibling so children stay in the a11y tree */}
      <Modal
        visible={showEventModal}
        transparent={true}
        animationType="fade"
        onRequestClose={closeEventModal}
        onDismiss={() => setSelectedDate(null)}
      >
        <View style={styles.modalOverlay} accessibilityViewIsModal>
          <Pressable
            style={StyleSheet.absoluteFillObject}
            onPress={closeEventModal}
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
          />
          <View style={styles.modalContent} accessibilityRole="summary">
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} accessibilityRole="header">
                Events on {formatDate(selectedDate, 'long')}
              </Text>
              <IconButton
                name="close"
                onPress={closeEventModal}
                accessibilityLabel="Close"
                color={theme.colors.textLight}
              />
            </View>
            <ScrollView style={styles.eventList}>
              {selectedDate && eventsByDate[selectedDate]?.map(event => (
                <EventPreview
                  key={event.id}
                  event={event}
                  onPress={() => {
                    closeEventModal();
                    router.push(`/events/${event.id}`);
                  }}
                />
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.xl,
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  monthLabel: {
    ...theme.typography.heading,
    color: theme.colors.text,
    flexShrink: 1,
    textAlign: 'center',
  },
  viewToggle: {
    flexDirection: 'row',
    alignSelf: 'center',
    marginTop: spacing.md,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.gray,
    overflow: 'hidden',
  },
  viewThumb: {
    position: 'absolute',
    top: 0,
    left: 0,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.primaryLight,
  },
  viewOption: {
    height: 32,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewOptionText: {
    ...theme.typography.label,
    color: theme.colors.text,
  },
  viewOptionTextSelected: {
    color: theme.colors.primaryDark,
  },
  calendarFrame: {
    overflow: 'hidden',
  },
  calendarLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  emptyText: {
    textAlign: 'center',
    color: theme.colors.textLight,
    ...theme.typography.bodySmall,
    fontStyle: 'italic',
    marginTop: spacing.md,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: theme.colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: screenPadding,
  },
  modalContent: {
    backgroundColor: theme.colors.background,
    borderRadius: theme.radius.lg,
    width: '100%',
    maxHeight: '80%',
    ...theme.shadows.medium,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  modalTitle: {
    ...theme.typography.subheading,
    flex: 1,
    color: theme.colors.text,
  },
  eventList: {
    padding: spacing.lg,
  },
  pressed: {
    opacity: 0.6,
  },
  eventPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.sm,
    marginBottom: spacing.sm,
    ...theme.shadows.small,
  },
  eventIcon: {
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md,
    position: 'relative',
  },
  eventBadge: {
    position: 'absolute',
    bottom: -spacing.xs,
    right: -spacing.xs,
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.background,
  },
  eventInfo: {
    flex: 1,
  },
  eventTitle: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fonts.medium,
    color: theme.colors.text,
    marginBottom: spacing.xs,
  },
  eventPerson: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textLight,
  },
  eventDetails: {
    flexDirection: 'column',
    gap: spacing.xs,
  },
  tagContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  tag: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: theme.radius.xs,
  },
  tagText: {
    fontSize: theme.fontSize.caption,
    fontWeight: theme.fonts.medium,
  },
});

export default CalendarPreview;
