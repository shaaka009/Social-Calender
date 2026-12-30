export const formatDateLocal = (date) => {
  if (!date) return '';
  if (date.noYear) {
    return `0000-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

// Parse a date string in YYYY-MM-DD format into a Date object in the local timezone.
// Unlike `new Date("YYYY-MM-DD")` (which treats the string as UTC), this avoids
// inadvertent day shifts in non-UTC time-zones.
// Year 0000 means "month/day known, year unknown" (birthdays); JS would otherwise
// map year 0 → 1900.
export const parseDateLocal = (dateStr) => {
  if (!dateStr) return null;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const [year, month, day] = parts;
  const noYear = year === 0;
  // Use a leap year base so Feb 29 stays valid when the year is unknown.
  const date = new Date(noYear ? 2000 : year, month - 1, day, 0, 0, 0, 0);
  if (noYear) date.noYear = true;
  return date;
};

/** Today's date as YYYY-MM-DD in the device's timezone (never UTC). */
export const todayLocalISO = () => formatDateLocal(new Date());

// Matches MINIMUM_AGE on the server.
const MINIMUM_AGE = 18;

export const isUnderage = (birthDate) =>
  `${Number(birthDate.slice(0, 4)) + MINIMUM_AGE}${birthDate.slice(4)}` > todayLocalISO();

/**
 * Whole calendar days from `dateStr` (YYYY-MM-DD) to today, local time.
 * Positive when the date is in the past. Returns null for missing/invalid input.
 */
export const daysSinceLocal = (dateStr) => {
  const date = parseDateLocal(dateStr);
  if (!date || date.noYear) return null;
  const today = parseDateLocal(todayLocalISO());
  return Math.round((today - date) / 86400000);
};

const DATE_FORMATS = {
  short: { month: "short", day: "numeric" }, // Nov 27
  medium: { month: "short", day: "numeric", year: "numeric" }, // Nov 27, 2026
  long: { month: "long", day: "numeric", year: "numeric" }, // November 27, 2026
};

/**
 * The app's one date formatter. Accepts "YYYY-MM-DD" or a Date. Year-unknown
 * dates ("0000-MM-DD") drop the year in every style.
 */
export const formatDate = (value, style = "medium") => {
  const date = value instanceof Date ? value : parseDateLocal(value);
  if (!date || isNaN(date)) return "";
  const { year, ...withoutYear } = DATE_FORMATS[style] || DATE_FORMATS.medium;
  const options = date.noYear ? withoutYear : { ...withoutYear, ...(year ? { year } : {}) };
  return date.toLocaleDateString("en-US", options);
};

const PHONE_TYPE = /phone|mobile|cell/i;

/** True when a contact-method label is a phone number field. */
export const isPhoneContactType = (type) => PHONE_TYPE.test(String(type || ""));

/**
 * US-style display: (555) 123-4567. Leaves anything that is not 10 digits,
 * or 11 digits starting with 1, unchanged.
 */
export const formatPhone = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  const national = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (national.length !== 10) return raw;
  const formatted = `(${national.slice(0, 3)}) ${national.slice(3, 6)}-${national.slice(6)}`;
  return digits.length === 11 && raw.startsWith("+") ? `+1 ${formatted}` : formatted;
};

/** Safely parse a fetch Response body as JSON (handles empty/HTML error pages). */
export async function parseJsonResponse(response) {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}
