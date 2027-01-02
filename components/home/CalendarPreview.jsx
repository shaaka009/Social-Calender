import { FontAwesome, Ionicons } from '@expo/vector-icons';
import { Calendar } from '@super-calendar/native';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Reanimated, { cancelAnimation, Easing as ReanimatedEasing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { EVENT_TYPES } from '../../constants/eventTypes';
import { eventBarColor } from '../../constants/tagColors';
import { screenPadding, spacing, tagPill, useTheme } from '../../constants/theme';
import { readableTextOn } from '../../helpers/color';
import { formatDate, formatDateLocal, parseDateLocal } from '../../helpers/common';
import IconButton from '../IconButton';
import { buildEventsByDate, getEventRange, toIsoDate } from './calendarPreviewCalculations';

// Weekday labels plus one row per week the month actually needs (4–6).
const WEEKDAY_HEADER_HEIGHT = 24;
const WEEK_ROW_HEIGHT = 79;
// One tall week row, so a day can show more events than the month's two lanes.
const WEEK_VIEW_HEIGHT = 280;
// Shared by the Week/Month pill and the calendar height. Change this to retime both.
const VIEW_SWITCH_MS = 300;
// Quiet time after the last swipe. The month title, week title, and month
// height all wait, and a second swipe in this window replaces the target.
const MONTH_SETTLE_MS = 280;
// How long the selected day's purple fill takes to fade in.
const SELECT_FADE_MS = 150;
const WEEK_GRID_HEIGHT = WEEK_VIEW_HEIGHT - WEEKDAY_HEADER_HEIGHT;
// Cells only draw a right border, so Sunday (column 0) has no left edge.
const FIRST_COLUMN_BORDER = { borderLeftWidth: StyleSheet.hairlineWidth };
const columnBorder = (day) => (day.getDay() === 0 ? FIRST_COLUMN_BORDER : undefined);

const getEventColor = (event, theme) => {
  if (event?.tags?.length > 0 && event.tags[0]?.color) {
    return eventBarColor(event.tags[0].color, theme.dark) || theme.colors.primaryLight;
  }
  return theme.colors.primaryLight;
};

// Sunday-start weeks from the first of the month through the week that holds its last day.
const weeksInMonth = (date) => {
  const firstWeekday = new Date(date.getFullYear(), date.getMonth(), 1).getDay();
  const days = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return Math.ceil((firstWeekday + days) / 7);
};

const startOfWeek = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay());

const focusDateForMonth = (monthAnchor) => {
  const today = new Date();
  const sameMonth = today.getFullYear() === monthAnchor.getFullYear()
    && today.getMonth() === monthAnchor.getMonth();
  return sameMonth ? today : monthAnchor;
};

const getCalendarEventId = (event) => event.calendarId;
// Fixed px so stripe width stays the same on short and long pills.
// shortcut: RN linear-gradient has no repeating form, so stops cover 4096px; extend if a bar can be longer.
const STRIPE_GAP_PX = 2;
const STRIPE_WIDTH_PX = 4;
const STRIPE_COVER_PX = 4096;
const invitedStripeStops = [];
for (let start = 0; start < STRIPE_COVER_PX; start += STRIPE_GAP_PX + STRIPE_WIDTH_PX) {
  const mid = start + STRIPE_GAP_PX;
  const end = mid + STRIPE_WIDTH_PX;
  invitedStripeStops.push(`transparent ${start}px ${mid}px`, `rgba(24,21,23,0.18) ${mid}px ${end}px`);
}
const INVITED_EVENT_STRIPES = `linear-gradient(135deg, ${invitedStripeStops.join(', ')})`;
const calendarEventCellStyle = (event) => ({
  backgroundColor: event.color,
  ...(event.invited ? { backgroundImage: INVITED_EVENT_STRIPES } : null),
});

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

const toCalendarEvent = (event, theme) => {
  const range = getEventRange(event);
  if (!range) return null;
  const start = parseDateLocal(range.startDate);
  const endDay = parseDateLocal(range.endDate);
  if (!start || !endDay) return null;
  // super-calendar treats `end` as exclusive, so the last included day is the day after.
  const end = new Date(endDay.getFullYear(), endDay.getMonth(), endDay.getDate() + 1);
  const isBirthday = event.type === 'birthday';
  return {
    calendarId: `${event.id ?? event.title}-${range.startDate}`,
    id: event.id,
    title: event.display_title || event.title || 'Event',
    start,
    end,
    allDay: true,
    color: getEventColor(event, theme),
    invited: !isBirthday && Boolean(event.invite_status),
    // Background events take no bar lane but keep the grid drawn when every event
    // is a birthday. The patched calendar draws `marker` left of the date.
    ...(isBirthday && {
      display: 'background',
      marker: <FontAwesome name="birthday-cake" size={13} color={theme.colors.primaryDark} allowFontScaling={false} />,
    }),
  };
};

const calendarThemeFor = (theme) => ({
  colors: {
    text: theme.colors.text,
    textMuted: theme.colors.textLight,
    textDisabled: theme.colors.textLight,
    gridLine: theme.colors.border,
    surface: theme.colors.background,
    todayBackground: theme.colors.primary,
    todayText: theme.colors.onPrimary,
    selectedBackground: theme.colors.selectedDay,
    selectedText: theme.colors.textDark,
    eventBackground: theme.colors.primaryLight,
    eventText: theme.colors.text,
  },
  text: {
    monthTitle: { fontSize: theme.fontSize.md, fontWeight: '600' },
    // 20pt line plus the calendar's 4pt header padding is the 24pt header the week heights assume.
    weekday: { fontSize: theme.fontSize.sm, fontWeight: '600', lineHeight: 20 },
    dateCell: { fontSize: theme.fontSize.sm, fontWeight: '400' },
    eventTitle: { fontSize: theme.fontSize.xs, fontWeight: theme.fonts.medium, lineHeight: 14 },
    more: { fontSize: theme.fontSize.xs, fontWeight: theme.fonts.semibold },
  },
});

const EventPreview = ({ event, onPress }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const title = event.display_title || event.title;
  const personName = event.person
    ? `${event.person.first_name || ''} ${event.person.last_name || ''}`.trim()
    : '';
  return (
    <Pressable
      style={({ pressed }) => [styles.eventPreview, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[title, personName].filter(Boolean).join(', ')}
    >
      <View style={styles.eventIcon}>
        <Ionicons
          name={EVENT_TYPES.find(t => t.value === event.type)?.icon || 'calendar-outline'}
          size={28}
          color={theme.colors.primaryDark}
        />
        {event.person && (
          <View style={[
            styles.eventBadge,
            { backgroundColor: theme.colors.primary }
          ]}>
            <Ionicons name="person" size={16} color={theme.colors.onPrimary} />
          </View>
        )}
      </View>
      <View style={styles.eventInfo}>
        <Text style={styles.eventTitle} numberOfLines={2}>{title}</Text>
        <View style={styles.eventDetails}>
          {personName ? (
            <Text style={styles.eventPerson} numberOfLines={1}>{personName}</Text>
          ) : null}
          {event.tags && event.tags.length > 0 && (
            <View style={styles.tagContainer}>
              {event.tags.map(tag => {
                const tagColor = tag.color || theme.colors.textLight;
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
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [selectedDate, setSelectedDate] = useState(null);
  const [showEventModal, setShowEventModal] = useState(false);
  const [monthDate, setMonthDate] = useState(() => new Date());
  const [titleDate, setTitleDate] = useState(monthDate);
  // The day whose week grows in week view. Starts on today; a tap can move it.
  const [focusDate, setFocusDate] = useState(() => new Date());
  const [view, setView] = useState('week');
  const [switching, setSwitching] = useState(false);
  const [optionWidth, setOptionWidth] = useState(0);
  const slide = useRef(new Animated.Value(0)).current;
  const todayScale = useRef(new Animated.Value(1)).current;
  const thumbShift = useMemo(
    () => slide.interpolate({ inputRange: [0, 1], outputRange: [0, optionWidth] }),
    [slide, optionWidth]
  );

  const slideTo = (next) => {
    slide.stopAnimation();
    Animated.timing(slide, {
      toValue: next === 'month' ? 1 : 0,
      duration: VIEW_SWITCH_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };

  const measureOption = (event) => {
    const width = event.nativeEvent.layout.width;
    setOptionWidth((current) => (width > current ? width : current));
  };

  const goToToday = () => {
    const today = new Date();
    setFocusDate(today);
    setMonthDate(today);
    todayScale.stopAnimation();
    todayScale.setValue(1);
    Animated.sequence([
      Animated.timing(todayScale, {
        toValue: 0.86,
        duration: 90,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(todayScale, {
        toValue: 1,
        speed: 16,
        bounciness: 12,
        useNativeDriver: true,
      }),
    ]).start();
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
  // shows birthdays across years without changing events-tab behavior.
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
    () => calendarEvents.map((event) => toCalendarEvent(event, theme)).filter(Boolean),
    [calendarEvents, theme]
  );

  const openDay = React.useCallback((day) => {
    setFocusDate(day);
    // A gray day from the neighboring month still picks that week, and the
    // grid follows so the selected week stays on screen.
    setMonthDate((current) => (
      day.getFullYear() === current.getFullYear() && day.getMonth() === current.getMonth()
        ? current
        : day
    ));
    const dateString = formatDateLocal(day);
    if (!eventsByDate[dateString]) return;
    setSelectedDate(dateString);
    setShowEventModal(true);
  }, [eventsByDate]);

  const shiftPeriod = (delta) => {
    if (view === 'week') {
      setFocusDate((current) => {
        const next = new Date(current.getFullYear(), current.getMonth(), current.getDate() + delta * 7);
        setMonthDate(next);
        return next;
      });
      return;
    }
    setMonthDate((current) => {
      const next = new Date(current.getFullYear(), current.getMonth() + delta, 1);
      setFocusDate(focusDateForMonth(next));
      return next;
    });
  };

  const finishSwitch = React.useCallback(() => setSwitching(false), []);

  const showWeek = () => {
    if (view === 'week') return;
    weekMode.value = 1;
    slideTo('week');
    setSwitching(true);
    setView('week');
  };

  const showMonth = () => {
    if (view === 'month') return;
    weekMode.value = 0;
    slideTo('month');
    setSwitching(true);
    setView('month');
  };

  const monthWeeks = weeksInMonth(monthDate);
  const monthHeight = WEEKDAY_HEADER_HEIGHT + monthWeeks * WEEK_ROW_HEIGHT;
  // 0 is the full month, 1 is the current week grown to the week height.
  const progress = useSharedValue(view === 'week' ? 1 : 0);
  const weekMode = useSharedValue(view === 'week' ? 1 : 0);
  const monthH = useSharedValue(monthHeight);
  const weekCollapse = useMemo(() => ({
    date: focusDate,
    progress,
    monthRowHeight: WEEK_ROW_HEIGHT,
    weekRowHeight: WEEK_GRID_HEIGHT,
    selectedFadeMs: SELECT_FADE_MS,
  }), [focusDate, progress]);

  const viewRef = useRef(view);
  const liveDate = view === 'week' ? focusDate : monthDate;
  const labelDate = viewRef.current === view ? titleDate : liveDate;
  const periodLabel = view === 'week'
    ? weekLabel(labelDate)
    : labelDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  useEffect(() => {
    const wasMonth = viewRef.current === 'month';
    const wasWeek = viewRef.current === 'week';
    viewRef.current = view;
    const applyTitle = (date, byWeek) => {
      setTitleDate((current) => {
        if (byWeek) {
          return startOfWeek(current).getTime() === startOfWeek(date).getTime() ? current : date;
        }
        return current.getFullYear() === date.getFullYear() && current.getMonth() === date.getMonth()
          ? current
          : date;
      });
    };
    if (view === 'week' && wasWeek) {
      const timeout = setTimeout(() => applyTitle(focusDate, true), MONTH_SETTLE_MS);
      return () => clearTimeout(timeout);
    }
    if (view !== 'month' || !wasMonth) {
      monthH.value = monthHeight;
      applyTitle(view === 'week' ? focusDate : monthDate, view === 'week');
      return;
    }
    const nextHeight = monthHeight;
    if (monthH.value !== nextHeight) cancelAnimation(monthH);
    const timeout = setTimeout(() => {
      applyTitle(monthDate, false);
      if (monthH.value !== nextHeight) {
        monthH.value = withTiming(nextHeight, {
          duration: VIEW_SWITCH_MS,
          easing: ReanimatedEasing.inOut(ReanimatedEasing.cubic),
        });
      }
    }, MONTH_SETTLE_MS);
    return () => clearTimeout(timeout);
  }, [focusDate, monthDate, monthHeight, monthH, view]);

  useEffect(() => {
    progress.set(withTiming(view === 'week' ? 1 : 0, {
      duration: VIEW_SWITCH_MS,
      easing: ReanimatedEasing.inOut(ReanimatedEasing.cubic),
    }, (finished) => {
      if (finished) runOnJS(finishSwitch)();
    }));
  }, [view, progress, finishSwitch]);

  const frameStyle = useAnimatedStyle(() => ({
    height: monthH.value + (WEEK_VIEW_HEIGHT - monthH.value) * progress.value,
  }));
  // Swap on the UI thread as soon as the collapse reaches its last frame.
  const monthLayerStyle = useAnimatedStyle(() => ({
    opacity: weekMode.value === 1 && progress.value >= 1 ? 0 : 1,
  }));
  const weekPagerStyle = useAnimatedStyle(() => ({
    opacity: weekMode.value === 1 && progress.value >= 1 ? 1 : 0,
  }));

  // Settled week view uses the calendar's own week pager, so a partial swipe
  // shows the neighboring week's days. The pager stays mounted and hidden so it
  // has already measured before the Week/Month animation reveals it.
  const calTheme = useMemo(() => calendarThemeFor(theme), [theme]);
  const selectedDates = useMemo(() => [focusDate], [focusDate]);

  const weekSettled = view === 'week' && !switching;
  const onWeekPage = (next) => {
    // The week pager stays mounted under the month. Its scroll reports are not swipes.
    if (!weekSettled) return;
    setFocusDate((current) => {
      const offset = (current.getDay() - next.getDay() + 7) % 7;
      const selected = new Date(next.getFullYear(), next.getMonth(), next.getDate() + offset);
      setMonthDate(selected);
      return selected;
    });
  };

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
        {/* Keep the month laid out at its full height so the pager does not
            remeasure on every frame. The frame clips down to the grown week. */}
        <Reanimated.View
          pointerEvents={weekSettled ? 'none' : 'auto'}
          style={[styles.monthLayer, { height: monthHeight }, monthLayerStyle]}
        >
          <Calendar
            mode="month"
            date={monthDate}
            events={monthEvents}
            weekStartsOn={0}
            showTitle={false}
            highlightWeekends={false}
            // Fixed, because the pager doesn't redraw cached months when this changes.
            maxVisibleEventCount={2}
            weekCollapse={weekCollapse}
            selectedDates={selectedDates}
            swipeEnabled={view === 'month' && !switching}
            ellipsizeTitle
            moreLabel="+{moreCount}"
            getEventId={getCalendarEventId}
            calendarCellStyle={columnBorder}
            theme={calTheme}
            eventCellStyle={calendarEventCellStyle}
            onChangeDate={(next) => {
              if (view !== 'month' || switching) return;
              setMonthDate(next);
              setFocusDate(focusDateForMonth(next));
            }}
            onPressDay={openDay}
            onPressMore={(_hidden, day) => openDay(day)}
            onPressEvent={(event) => {
              if (event.id) router.push(`/events/${event.id}`);
            }}
          />
        </Reanimated.View>
          <Reanimated.View
            pointerEvents={weekSettled ? 'auto' : 'none'}
            style={[StyleSheet.absoluteFill, weekPagerStyle]}
          >
            <Calendar
              mode="multiweek"
              numberOfWeeks={1}
              date={focusDate}
              events={monthEvents}
              weekStartsOn={0}
              showTitle={false}
              highlightWeekends={false}
              selectedDates={selectedDates}
              swipeEnabled
              ellipsizeTitle
              moreLabel="+{moreCount}"
              getEventId={getCalendarEventId}
              calendarCellStyle={columnBorder}
              theme={calTheme}
              eventCellStyle={calendarEventCellStyle}
              onChangeDate={onWeekPage}
              onPressDay={openDay}
              onPressMore={(_hidden, day) => openDay(day)}
              onPressEvent={(event) => {
                if (event.id) router.push(`/events/${event.id}`);
              }}
            />
          </Reanimated.View>
      </Reanimated.View>
      <View style={styles.viewToggleWrap}>
        <Animated.View style={[styles.todayButton, { transform: [{ scale: todayScale }] }]}>
          <Pressable
            onPress={goToToday}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Today"
            style={styles.todayButtonHit}
          >
            <Ionicons name="refresh" size={16} color={theme.colors.text} />
          </Pressable>
        </Animated.View>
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
                if (option === view) return;
                if (option === 'week') showWeek();
                else showMonth();
              }}
              onLayout={measureOption}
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
        <View style={styles.todaySpacer} />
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

const createStyles = (theme) => StyleSheet.create({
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
  viewToggleWrap: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  viewToggle: {
    flexDirection: 'row',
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
  todayButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.gray,
  },
  todaySpacer: {
    width: 32,
  },
  todayButtonHit: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
    color: theme.colors.textDark,
  },
  calendarFrame: {
    overflow: 'hidden',
  },
  // Out of flow so the frame can ease its height without reflowing the week rows.
  monthLayer: {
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
    backgroundColor: theme.colors.elevated,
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
    width: 24,
    height: 24,
    borderRadius: 12,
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
    ...tagPill,
  },
  tagText: {
    fontSize: theme.fontSize.caption,
    fontWeight: theme.fonts.medium,
  },
});

export default CalendarPreview;
