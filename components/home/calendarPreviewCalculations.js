const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MAX_EVENT_SPAN_DAYS = 366;

const daysInMonth = (year, monthOneBased) => new Date(year, monthOneBased, 0).getDate();

export const toIsoDate = (year, monthOneBased, day) => {
  const safeDay = Math.min(day, daysInMonth(year, monthOneBased));
  return `${year}-${String(monthOneBased).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
};

const isIsoDate = (value) => typeof value === 'string' && ISO_DATE_REGEX.test(value);

const parseIsoDateUtc = (isoDate) => {
  if (!isIsoDate(isoDate)) return null;
  const [year, month, day] = isoDate.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year
    || parsed.getUTCMonth() !== month - 1
    || parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return parsed;
};

const formatIsoDateUtc = (date) => {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getEventRange = (event) => {
  const startDate = event?.start_date || event?.date || null;
  if (!isIsoDate(startDate)) return null;

  const candidateEndDate = event?.end_date || startDate;
  const endDate = isIsoDate(candidateEndDate) ? candidateEndDate : startDate;

  if (endDate < startDate) {
    return { startDate, endDate: startDate };
  }

  return { startDate, endDate };
};

export const expandEventDates = (startDate, endDate) => {
  const startUtc = parseIsoDateUtc(startDate);
  const endUtc = parseIsoDateUtc(endDate);
  if (!startUtc || !endUtc || endUtc < startUtc) return [];

  const dates = [];
  const cursor = new Date(startUtc);

  while (cursor <= endUtc && dates.length < MAX_EVENT_SPAN_DAYS) {
    dates.push(formatIsoDateUtc(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return dates;
};

export const buildEventsByDate = (calendarEvents) => {
  const groupedEvents = {};
  const seenEventIdsByDate = {};

  calendarEvents.forEach((event) => {
    const dateRange = getEventRange(event);
    if (!dateRange) return;

    const eventDates = expandEventDates(dateRange.startDate, dateRange.endDate);
    const fallbackEventId = `${event.title || 'event'}-${dateRange.startDate}-${dateRange.endDate}`;
    const eventId = event?.id != null ? String(event.id) : fallbackEventId;

    eventDates.forEach((dateStr) => {
      if (!groupedEvents[dateStr]) {
        groupedEvents[dateStr] = [];
        seenEventIdsByDate[dateStr] = new Set();
      }

      if (seenEventIdsByDate[dateStr].has(eventId)) return;

      seenEventIdsByDate[dateStr].add(eventId);
      groupedEvents[dateStr].push(event);
    });
  });

  return groupedEvents;
};
