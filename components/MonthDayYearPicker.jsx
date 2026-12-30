import { Picker } from '@react-native-picker/picker';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { spacing, useTheme } from '../constants/theme';
import { textInputKeyboardProps } from './KeyboardDoneAccessory';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const pad = (n) => String(n).padStart(2, '0');

// "YYYY-MM-DD" (year "0000" = unknown year) -> { month: 0-11, day, year|null }
const parseValue = (value) => {
  const match = typeof value === 'string' && value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return { month: null, day: '', year: '' };
  const year = Number(match[1]);
  return { month: Number(match[2]) - 1, day: String(Number(match[3])), year: year === 0 ? '' : String(year) };
};

// Leap year when unknown so Feb 29 birthdays stay valid.
const daysInMonth = (month, year) => new Date(year || 2000, month + 1, 0).getDate();

/**
 * Controlled date picker for month / day / (optional) year.
 *
 * `value` is "YYYY-MM-DD" or null. `onChange` receives the same format, or
 * null when cleared. With `yearOptional`, an empty year emits "0000-MM-DD".
 * Partial input (e.g. a half-typed year) stays local until it's valid.
 */
export default function MonthDayYearPicker({
  label,
  value = null,
  onChange,
  containerStyle,
  yearOptional = false,
  showYear = true,
  allowClear = false,
  maxYear = new Date().getFullYear(),
  clearWhenIncomplete = false,
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const initial = parseValue(value);
  const [month, setMonth] = useState(initial.month);
  const [dayStr, setDayStr] = useState(initial.day);
  const [yearStr, setYearStr] = useState(initial.year);
  const lastEmitted = useRef(value ?? null);

  // Only resync from props when the parent sets a value we didn't emit
  // (e.g. form reset or data loaded), so typing is never clobbered.
  useEffect(() => {
    if ((value ?? null) === lastEmitted.current) return;
    const next = parseValue(value);
    setMonth(next.month);
    setDayStr(next.day);
    setYearStr(next.year);
    lastEmitted.current = value ?? null;
  }, [value]);

  const [showMonthWheel, setShowMonthWheel] = useState(false);
  const [tempMonth, setTempMonth] = useState(month ?? new Date().getMonth());

  const emit = (next) => {
    lastEmitted.current = next;
    onChange?.(next);
  };

  // Emit when month + day (+ year, unless optional/hidden) form a valid date.
  const skip = () => {
    if (clearWhenIncomplete && lastEmitted.current) emit(null);
  };

  const tryEmit = (m, dStr, yStr) => {
    if (m === null || !dStr) return skip();
    const day = Number(dStr);
    const hasYear = yStr.length === 4;
    if (showYear && !hasYear && !yearOptional) return skip();
    const year = hasYear ? Number(yStr) : null;
    if (day < 1 || day > daysInMonth(m, year)) return skip();
    emit(`${year ? year : '0000'}-${pad(m + 1)}-${pad(day)}`);
  };

  const openMonthWheel = () => {
    setTempMonth(month ?? new Date().getMonth());
    setShowMonthWheel(true);
  };

  const handleConfirmMonth = () => {
    setMonth(tempMonth);
    setShowMonthWheel(false);
    tryEmit(tempMonth, dayStr, yearStr);
  };

  const handleDayChange = (text) => {
    const cleaned = text.replace(/[^0-9]/g, '');
    setDayStr(cleaned);
    tryEmit(month, cleaned, yearStr);
  };

  const handleYearChange = (text) => {
    let cleaned = text.replace(/[^0-9]/g, '');
    if (cleaned.length === 4) {
      cleaned = String(Math.min(Math.max(Number(cleaned), 1900), maxYear));
    }
    setYearStr(cleaned);
    if (cleaned.length === 4 || (yearOptional && cleaned.length === 0)) {
      tryEmit(month, dayStr, cleaned);
    } else {
      skip();
    }
  };

  const handleClear = () => {
    setMonth(null);
    setDayStr('');
    setYearStr('');
    emit(null);
  };

  const hasValue = month !== null || dayStr !== '' || yearStr !== '';

  return (
    <View style={[styles.container, containerStyle]}>
      {(label || (allowClear && hasValue)) && (
        <View style={styles.labelRow}>
          {label ? <Text style={styles.label}>{label}</Text> : <View />}
          {allowClear && hasValue ? (
            <Pressable
              onPress={handleClear}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={label ? `Clear ${label}` : 'Clear date'}
            >
              <Text style={styles.clearText}>Clear</Text>
            </Pressable>
          ) : null}
        </View>
      )}
      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.inputBase, styles.monthInput]}
          onPress={openMonthWheel}
          accessibilityRole="button"
          accessibilityLabel={`Month${month !== null ? `, ${MONTHS[month]}` : ''}`}
        >
          <Text style={[styles.inputText, month === null && styles.placeholderText]}>
            {month !== null ? MONTHS[month] : 'Month'}
          </Text>
        </TouchableOpacity>

        <TextInput
          style={[styles.inputBase, styles.dayInput]}
          value={dayStr}
          placeholder="Day"
          placeholderTextColor={theme.colors.placeholder}
          maxLength={2}
          onChangeText={handleDayChange}
          accessibilityLabel="Day"
          {...textInputKeyboardProps({ keyboardType: 'number-pad' })}
        />

        {showYear && (
          <TextInput
            style={[styles.inputBase, styles.yearInput]}
            value={yearStr}
            placeholder={yearOptional ? 'Year (optional)' : 'Year'}
            placeholderTextColor={theme.colors.placeholder}
            maxLength={4}
            onChangeText={handleYearChange}
            accessibilityLabel={yearOptional ? 'Year, optional' : 'Year'}
            {...textInputKeyboardProps({ keyboardType: 'number-pad' })}
          />
        )}
      </View>

      <Modal
        visible={showMonthWheel}
        transparent
        animationType="fade"
        onRequestClose={() => setShowMonthWheel(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.wheelContainer}>
            <Picker
              selectedValue={tempMonth}
              onValueChange={(v) => setTempMonth(v)}
              style={styles.picker}
              itemStyle={styles.pickerItem}
            >
              {MONTHS.map((m, idx) => (
                <Picker.Item
                  key={idx}
                  label={m}
                  value={idx}
                  // iOS renders blank labels without an explicit color.
                  color={theme.colors.text}
                />
              ))}
            </Picker>
            <TouchableOpacity style={styles.confirmBtn} onPress={handleConfirmMonth} accessibilityRole="button" accessibilityLabel="Done choosing month">
              <Text style={styles.confirmText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (theme) => StyleSheet.create({
  container: { gap: spacing.sm },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
  },
  label: {
    ...theme.typography.body,
    fontWeight: theme.fonts.medium,
    color: theme.colors.text,
  },
  clearText: {
    ...theme.typography.bodySmall,
    color: theme.colors.primaryDark,
    fontWeight: theme.fonts.medium,
  },
  inputBase: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    minWidth: 80,
    minHeight: theme.hitTarget,
    justifyContent: 'center',
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
  },
  inputText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
  },
  placeholderText: {
    color: theme.colors.placeholder,
  },
  monthInput: { flex: 2 },
  dayInput: { flex: 1, textAlign: 'center' },
  yearInput: { flex: 1.5, textAlign: 'center' },
  modalOverlay: {
    flex: 1,
    backgroundColor: theme.colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  wheelContainer: {
    backgroundColor: theme.colors.elevated,
    borderRadius: theme.radius.sm,
    width: '80%',
    maxWidth: 400,
    overflow: 'hidden',
  },
  picker: {
    width: '100%',
    backgroundColor: theme.colors.elevated,
    color: theme.colors.text,
  },
  pickerItem: {
    fontSize: theme.fontSize.xl,
    color: theme.colors.text,
    height: 140,
  },
  confirmBtn: {
    paddingVertical: spacing.md,
    minHeight: theme.hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
  confirmText: {
    ...theme.typography.body,
    fontWeight: theme.fonts.medium,
    color: theme.colors.primaryDark,
  },
});
