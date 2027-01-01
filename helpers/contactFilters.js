const fold = (value) => String(value || '').trim().toLowerCase();

/** Age in whole years from a birthday with a year. Null when the year is missing. */
export function ageFromBirthday(birthday, today = new Date()) {
  const match = typeof birthday === 'string' && birthday.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  if (!year) return null;
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  let age = today.getFullYear() - year;
  const hadBirthday = today.getMonth() > month
    || (today.getMonth() === month && today.getDate() >= day);
  if (!hadBirthday) age -= 1;
  return age;
}

const parseAgeBound = (value) => {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const age = Number.parseInt(text, 10);
  return Number.isInteger(age) ? age : null;
};

/**
 * True when an accepted contact matches search, tags, and the extra filters.
 * Filters combine. A missing birthday year or city drops the contact when that filter is on.
 */
export function contactMatchesFilters(contact, filters = {}) {
  if (contact?.status !== 'accepted') return false;

  const firstName = contact.target?.first_name || '';
  const lastName = contact.target?.last_name || '';
  const nickname = contact.nickname || '';
  const contactTagList = contact.tags || contact.target?.tags || [];
  const query = fold(filters.searchQuery);
  const matchesSearch = query === ''
    || `${firstName} ${lastName}`.toLowerCase().includes(query)
    || nickname.toLowerCase().includes(query)
    || contactTagList.some((tag) => String(tag).toLowerCase().includes(query));

  const selectedTags = filters.selectedTags || [];
  const matchesTags = selectedTags.length === 0
    || selectedTags.every((tag) => contactTagList.includes(tag));

  const matchesManual = !filters.manualOnly || !contact.target?.is_app_user;

  const ageMin = parseAgeBound(filters.ageMin);
  const ageMax = parseAgeBound(filters.ageMax);
  let matchesAge = true;
  if (ageMin != null || ageMax != null) {
    const age = ageFromBirthday(contact.target?.birthday, filters.today);
    matchesAge = age != null
      && (ageMin == null || age >= ageMin)
      && (ageMax == null || age <= ageMax);
  }

  const locationQuery = fold(filters.location);
  const contactLocation = fold(contact.target?.location);
  const matchesLocation = locationQuery === ''
    || (contactLocation !== '' && contactLocation.includes(locationQuery));

  return matchesSearch && matchesTags && matchesManual && matchesAge && matchesLocation;
}
