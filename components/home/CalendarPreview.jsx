import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Calendar } from 'react-native-calendars';
import { EVENT_TYPES } from '../../constants/eventTypes';
import { screenPadding, spacing, theme } from '../../constants/theme';
import { readableTextOn } from '../../helpers/color';
import { formatDate, parseDateLocal } from '../../helpers/common';
import IconButton from '../IconButton';
import useTodayISO from '../events/useTodayISO';
import {
  buildEventsByDate,
  buildMarkedDates,
  buildMultiDayPillsByDate,
  getEventRange,
  parseIsoDateUtc,
  toIsoDate,
} from './calendarPreviewCalculations';

const RANGE_COLOR = theme.colors.primaryLight;
const PILL_BORDER_WIDTH = 1.2;
const DOT_SIZE = 6;
// Dense calendar chrome: allow some Dynamic Type growth without breaking the grid.
const CHROME_FONT_SCALE = 1.2;
const DAY_CELL_HEIGHT = 44;
const DAY_CIRCLE_SIZE = 26;
// Each pill tier adds a band below the day number tall enough for one 11pt title.
const PILL_BAND = 16;
const PILL_RADIUS = { small: theme.radius.xs, middle: theme.radius.sm };
const isMultiDay = (event) => {
  const range = getEventRange(event);
  return Boolean(range) && range.startDate !== range.endDate;
};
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

const getEventBorderColor = (event) => {
  if (event?.tags?.length > 0 && event.tags[0]?.color) {
    return String(event.tags[0].color).trim().toLowerCase();
  }
  if (event?.type === 'birthday') {
    return theme.colors.rose;
  }
  return theme.colors.primary;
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
  const [activeYear, setActiveYear] = useState(new Date().getFullYear());
  const closeEventModal = React.useCallback(() => {
    setShowEventModal(false);
  }, []);

  const getDateStr = (event) => event?.start_date || event?.date || null;
  const todayIsoDate = useTodayISO();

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

  // Group events by date for quick lookup when a day is pressed.
  const eventsByDate = React.useMemo(() => buildEventsByDate(calendarEvents), [calendarEvents]);

  const multiDayPillsByDate = React.useMemo(
    () => buildMultiDayPillsByDate(calendarEvents, { getEventColor, getEventBorderColor }),
    [calendarEvents]
  );

  // Transform events into the format expected by `react-native-calendars`
  // Keep the incoming ISO date intact – this prevents off-by-one errors that
  // were happening because of timezone conversions.
  const baseMarkedDates = React.useMemo(
    () => buildMarkedDates(eventsByDate, multiDayPillsByDate, {
      primary: theme.colors.primary,
      rose: theme.colors.rose,
    }),
    [eventsByDate, multiDayPillsByDate]
  );

  const markedDates = React.useMemo(() => baseMarkedDates, [baseMarkedDates]);
  const handleCalendarDayPress = React.useCallback((day) => {
    if (eventsByDate[day.dateString]) {
      setSelectedDate(day.dateString);
      setShowEventModal(true);
    }
  }, [eventsByDate]);
  const renderCalendarDay = React.useCallback(({ date, state, marking }) => {
    if (!date) return null;

    const dateString = date.dateString;
    const dayEvents = eventsByDate[dateString] || [];
    const hasEvents = dayEvents.length > 0;
    const isDisabled = state === 'disabled';
    const dayPills = multiDayPillsByDate[dateString] || [];
    const hasRange = dayPills.length > 0;
    const hiddenPillCount = Math.max(0, dayEvents.filter(isMultiDay).length - dayPills.length);
    const hasPillStartTitle = dayPills.some((pill) => pill.isStart && Boolean(pill.title));
    const weekDayIndex = parseDateLocal(dateString)?.getDay() ?? 0;
    const overlayZIndex = 100 - weekDayIndex;
    const utcDateForCell = parseIsoDateUtc(dateString);
    const dayOfWeekUtc = utcDateForCell ? utcDateForCell.getUTCDay() : 0;
    const daysRemainingInWeek = 7 - dayOfWeekUtc;
    const isSelected = Boolean(marking?.selected);
    const isToday = dateString === todayIsoDate;
    const eventCountLabel = hasEvents
      ? `${dayEvents.length} event${dayEvents.length === 1 ? '' : 's'}`
      : 'no events';
    const a11yLabel = `${formatDate(dateString, 'long')}${isToday ? ', today' : ''}, ${eventCountLabel}`;

    return (
      <View
        style={[
          styles.customDayFrame,
          hasPillStartTitle && styles.customDayFrameWithOverlayLabel,
          hasPillStartTitle && { zIndex: overlayZIndex, elevation: overlayZIndex },
        ]}
      >
        <View style={styles.customDaySlot}>
          <Pressable
            disabled={!hasEvents}
            onPress={() => handleCalendarDayPress(date)}
            style={styles.customDayPressable}
            accessibilityRole="button"
            accessibilityLabel={a11yLabel}
            accessibilityState={{ disabled: !hasEvents, selected: isSelected }}
          >
            {dayPills.map((pill) => {
              const tier = pill.tier === 'small' ? 'small' : 'middle';
              const visibleTitleDays = Math.max(1, Math.min(pill.duration, daysRemainingInWeek));
              const isLastColumn = daysRemainingInWeek === 1;
              const pillColor = pill.color || RANGE_COLOR;
              const pillBorderColor = pill.borderColor || theme.colors.primary;
              const radius = PILL_RADIUS[tier];
              const innerRadius = Math.max(0, radius - PILL_BORDER_WIDTH);

              return (
                <View
                  key={`${pill.eventId}-${pill.tier}`}
                  style={[
                    styles.pillBlock,
                    tier === 'small' ? styles.pillBlockSmall : styles.pillBlockMiddle,
                    // Tiny overdraw only — same idea as the working DateRangePicker fillers.
                    !pill.isStart && styles.pillOverlapLeft,
                    // Don't overdraw past the calendar's right edge on Saturday.
                    !pill.isEnd && !isLastColumn && styles.pillOverlapRight,
                    isLastColumn && !pill.isEnd && styles.pillWeekEndInset,
                    pill.isStart && (tier === 'small' ? styles.pillInsetStartSmall : styles.pillInsetStartMiddle),
                    pill.isEnd && (tier === 'small' ? styles.pillInsetEndSmall : styles.pillInsetEndMiddle),
                  ]}
                >
                  {/*
                    Padding-chrome outline instead of borderWidth.
                    RN partial borders + borderRadius close the right edge on start
                    pills, which was the persistent start→day-2 “gap”.
                  */}
                  <View
                    style={[
                      styles.pillChrome,
                      { backgroundColor: pillBorderColor },
                      pill.isStart && {
                        paddingLeft: PILL_BORDER_WIDTH,
                        borderTopLeftRadius: radius,
                        borderBottomLeftRadius: radius,
                      },
                      pill.isEnd && {
                        paddingRight: PILL_BORDER_WIDTH,
                        borderTopRightRadius: radius,
                        borderBottomRightRadius: radius,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.pillFill,
                        { backgroundColor: pillColor },
                        pill.isStart && {
                          borderTopLeftRadius: innerRadius,
                          borderBottomLeftRadius: innerRadius,
                        },
                        pill.isEnd && {
                          borderTopRightRadius: innerRadius,
                          borderBottomRightRadius: innerRadius,
                        },
                      ]}
                    />
                  </View>
                  {/* Title sits outside chrome/fill so it can span into following day cells. */}
                  {pill.isStart && Boolean(pill.title) && (
                    <View
                      pointerEvents="none"
                      style={[
                        styles.pillTitleWrap,
                        // Last column: pin left+right inside the cell so ellipsis can't spill out.
                        isLastColumn || visibleTitleDays <= 1
                          ? styles.pillTitleWrapContained
                          : { width: `${Math.max(90, visibleTitleDays * 100 - 6)}%` },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        ellipsizeMode="tail"
                        maxFontSizeMultiplier={CHROME_FONT_SCALE}
                        importantForAccessibility="no"
                        style={styles.pillTitle}
                      >
                        {pill.title}
                      </Text>
                    </View>
                  )}
                </View>
              );
            })}
            <View
              style={[
                styles.customDayNumberCircle,
                isSelected && !hasRange && styles.customSelectedDay,
                isSelected && !hasRange && marking?.selectedColor ? { backgroundColor: marking.selectedColor } : null,
              ]}
            >
              <Text
                maxFontSizeMultiplier={CHROME_FONT_SCALE}
                style={[
                  styles.customDayText,
                  isDisabled && styles.customDayTextDisabled,
                  isToday && styles.customDayTextToday,
                ]}
              >
                {date.day}
              </Text>
            </View>
            {hiddenPillCount > 0 ? (
              <Text style={styles.moreText} maxFontSizeMultiplier={CHROME_FONT_SCALE} importantForAccessibility="no">
                +{hiddenPillCount}
              </Text>
            ) : marking?.marked ? (
              <View
                pointerEvents="none"
                style={[
                  styles.customDayDot,
                  styles.customDayDotBelow,
                  hasRange && {
                    top: undefined,
                    bottom: (dayPills.some((p) => p.tier !== 'small') ? -PILL_BAND : 0) - DOT_SIZE - spacing.xxs,
                  },
                  { backgroundColor: marking?.dotColor || theme.colors.primary },
                ]}
              />
            ) : null}
          </Pressable>
        </View>
      </View>
    );
  }, [eventsByDate, handleCalendarDayPress, multiDayPillsByDate, todayIsoDate]);

  return (
    <View style={styles.container}>
      <Text style={styles.title} accessibilityRole="header">Calendar</Text>
      <View style={styles.calendarWrapper}>
          <Calendar
            style={styles.calendar}
            theme={{
              backgroundColor: 'transparent',
              calendarBackground: 'transparent',
              textSectionTitleColor: theme.colors.text,
              selectedDayBackgroundColor: theme.colors.primaryDark,
              selectedDayTextColor: theme.colors.onPrimary,
              todayTextColor: theme.colors.primaryDark,
              arrowColor: theme.colors.primaryDark,
              dayTextColor: theme.colors.text,
              textDisabledColor: theme.colors.textLight,
              dotColor: theme.colors.primary,
              selectedDotColor: theme.colors.onPrimary,
              monthTextColor: theme.colors.text,
              indicatorColor: theme.colors.primary,
              // Make dots more prominent
              dotStyle: {
                width: 6,
                height: 6,
                borderRadius: 3,
                marginTop: 2,
              },
              // Improve day text styling
              textDayFontSize: theme.fontSize.sm,
              textMonthFontSize: theme.fontSize.md,
              textDayHeaderFontSize: theme.fontSize.sm,
              // Add font weights
              textDayFontWeight: '400',
              textMonthFontWeight: '600',
              textDayHeaderFontWeight: '600',
              // Stretch day cells edge-to-edge and allow pill overdraw between columns.
              'stylesheet.calendar.main': {
                week: {
                  marginVertical: 0,
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  overflow: 'visible',
                },
                dayContainer: {
                  flex: 1,
                  alignItems: 'stretch',
                  overflow: 'visible',
                },
              },
            }}
            markingType={'period'}
            markedDates={markedDates}
            dayComponent={renderCalendarDay}
            enableSwipeMonths={true}
            onDayPress={handleCalendarDayPress}
            onMonthChange={(monthInfo) => {
              if (monthInfo?.year) {
                setActiveYear(monthInfo.year);
              }
            }}
          />
          <View style={styles.calendarBottomSpacer} />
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
    backgroundColor: theme.colors.primaryLight,
    borderRadius: theme.radius.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.xl,
    ...theme.shadows.small,
  },
  title: {
    ...theme.typography.heading,
    color: theme.colors.text,
    marginBottom: spacing.md,
    marginHorizontal: spacing.xs,
  },
  calendarWrapper: {
    borderRadius: theme.radius.lg,
    overflow: 'hidden',
    backgroundColor: theme.colors.background,
  },
  calendar: {
    borderRadius: theme.radius.lg,
  },
  // Extra room below the grid so last-row pills/dots do not get clipped.
  calendarBottomSpacer: {
    height: spacing.sm,
  },
  customDayFrame: {
    width: '100%',
    alignSelf: 'stretch',
    paddingBottom: PILL_BAND + spacing.xxs,
    overflow: 'visible',
  },
  customDayFrameWithOverlayLabel: {
    zIndex: 20,
    elevation: 20,
  },
  customDaySlot: {
    width: '100%',
    alignSelf: 'stretch',
    overflow: 'visible',
  },
  customDayPressable: {
    height: DAY_CELL_HEIGHT,
    width: '100%',
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: spacing.xxs,
    position: 'relative',
    overflow: 'visible',
  },
  customDayNumberCircle: {
    width: DAY_CIRCLE_SIZE,
    height: DAY_CIRCLE_SIZE,
    borderRadius: DAY_CIRCLE_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  // Outer shell: positioning only (no radius / no borders) so neighbors are not clipped.
  pillBlock: {
    position: 'absolute',
    left: 0,
    right: 0,
    overflow: 'visible',
  },
  // Inner pill: wraps the lower half of the day number plus one title band.
  pillBlockSmall: {
    top: spacing.xs,
    bottom: DAY_CELL_HEIGHT - (spacing.xxs + DAY_CIRCLE_SIZE + PILL_BAND),
  },
  // Outer pill: one more title band below the inner pill.
  pillBlockMiddle: {
    top: 0,
    bottom: DAY_CELL_HEIGHT - (spacing.xxs + DAY_CIRCLE_SIZE + 2 * PILL_BAND),
  },
  pillInsetStartSmall: {
    left: 6,
  },
  pillInsetEndSmall: {
    right: 6,
  },
  pillInsetStartMiddle: {
    left: spacing.xxs,
  },
  pillInsetEndMiddle: {
    right: spacing.xxs,
  },
  // Border drawn via padding + background (not borderWidth) so start pills stay open on the right.
  pillChrome: {
    ...StyleSheet.absoluteFill,
    paddingTop: PILL_BORDER_WIDTH,
    paddingBottom: PILL_BORDER_WIDTH,
    paddingLeft: 0,
    paddingRight: 0,
    overflow: 'hidden',
  },
  pillFill: {
    flex: 1,
  },
  // Match the working DateRangePicker filler overdraw (≈2–3px).
  pillOverlapLeft: {
    left: -2,
  },
  pillOverlapRight: {
    right: -2,
  },
  // Keep week-ending segments inside the calendar instead of painting past Saturday.
  pillWeekEndInset: {
    right: spacing.xxs,
  },
  pillTitleWrap: {
    position: 'absolute',
    left: spacing.sm,
    bottom: PILL_BORDER_WIDTH + 1,
    zIndex: 5,
    // Hidden so ellipsis works; wrap itself may still extend past this cell.
    overflow: 'hidden',
  },
  pillTitleWrapContained: {
    right: spacing.xs,
  },
  pillTitle: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.text,
    fontWeight: theme.fonts.medium,
    includeFontPadding: false,
  },
  customSelectedDay: {
    backgroundColor: theme.colors.primary + '40',
  },
  customDayText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
    fontWeight: '400',
  },
  customDayTextToday: {
    color: theme.colors.primaryDark,
    fontWeight: theme.fonts.bold,
  },
  customDayTextDisabled: {
    color: theme.colors.textLight,
  },
  customDayDot: {
    position: 'absolute',
    zIndex: 6,
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
  },
  customDayDotBelow: {
    top: spacing.xxs + DAY_CIRCLE_SIZE + spacing.xs,
    left: '50%',
    marginLeft: -(DOT_SIZE / 2),
  },
  moreText: {
    position: 'absolute',
    top: 0,
    right: 0,
    zIndex: 3,
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fonts.semibold,
    color: theme.colors.textLight,
  },
  emptyText: {
    textAlign: 'center',
    color: theme.colors.textLight,
    ...theme.typography.bodySmall,
    fontStyle: 'italic',
    marginTop: spacing.md,
  },
  // Modal styles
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
  // Event preview styles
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