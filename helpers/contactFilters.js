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

// Listed cities are stored as "City, Region, Country". Split from the right so a
// comma in the city name stays with the city. Free text with no comma has no state or country.
export function placeFromLocation(location) {
  const parts = String(location || '').split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length >= 3) {
    return {
      city: parts.slice(0, -2).join(', '),
      region: parts[parts.length - 2],
      country: parts[parts.length - 1],
    };
  }
  if (parts.length === 2) return { city: parts[0], region: '', country: parts[1] };
  return { city: parts[0] || '', region: '', country: '' };
}

const matchesText = (query, value) => {
  const want = fold(query);
  if (!want) return true;
  const have = fold(value);
  return have !== '' && have.includes(want);
};

/**
 * True when an accepted contact matches search, tags, and the extra filters.
 * Filters combine. A missing birthday year, city, state, country, or organization drops the contact when that filter is on.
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

  const place = placeFromLocation(contact.target?.location);
  const matchesCity = matchesText(filters.location, place.city || contact.target?.location);
  const matchesRegion = matchesText(filters.region, place.region);
  const matchesCountry = matchesText(filters.country, place.country);
  const organization = contact.effective_organization || contact.organization || contact.target?.organization || '';
  const matchesOrganization = matchesText(filters.organization, organization);

  return matchesSearch && matchesTags && matchesManual && matchesAge
    && matchesCity && matchesRegion && matchesCountry && matchesOrganization;
}
