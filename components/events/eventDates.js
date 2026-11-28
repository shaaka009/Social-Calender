import { formatDate, parseDateLocal } from '../../helpers/common';

const toDate = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : parseDateLocal(value);
  return date && !isNaN(date) ? date : null;
};

const withoutYear = (date) => {
  const copy = new Date(date);
  copy.noYear = true;
  return copy;
};

const isSameDay = (a, b) => a.toDateString() === b.toDateString();

/** "Nov 27 – Dec 2, 2026" style ranges; a single date when start/end match. */
export const formatDateRange = (start, end, style = 'medium') => {
  const a = toDate(start);
  if (!a) return '';
  const b = toDate(end);
  if (!b || isSameDay(a, b)) return formatDate(a, style);
  const sameYear = a.noYear || a.getFullYear() === b.getFullYear();
  const first = style !== 'short' && sameYear ? formatDate(withoutYear(a), style) : formatDate(a, style);
  return `${first} – ${formatDate(b, style)}`;
};

const inCurrentYear = (date) => !date || date.noYear || date.getFullYear() === new Date().getFullYear();

/** List/card rows: "Nov 27", adding the year only when it isn't the current one. */
export const formatListDateRange = (start, end) => {
  const style = inCurrentYear(toDate(start)) && inCurrentYear(toDate(end)) ? 'short' : 'medium';
  return formatDateRange(start, end, style);
};

export const formatEventListDate = (event) => (
  formatListDateRange(event?.start_date || event?.date, event?.end_date)
);
