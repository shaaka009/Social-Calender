import cities from "../constants/cities.json";

// Every city of 50,000 or more, plus every US place of 5,000 or more.
// Source: GeoNames (CC-BY 4.0), https://www.geonames.org/

const fold = (value) =>
  (value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[.'’]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const INDEX = cities.map(([name, region, country]) => {
  const label = [name, region, country].filter(Boolean).join(", ");
  return { label, city: fold(name), blob: fold(label) };
});

const BY_LABEL = new Map(INDEX.map((row) => [row.blob, row.label]));

export function canonicalCity(value) {
  return BY_LABEL.get(fold(value)) || "";
}

export function searchCities(query, limit = 8) {
  const q = fold(query);
  if (q.length < 2) return [];
  const prefix = [];
  const inName = [];
  const elsewhere = [];
  for (const row of INDEX) {
    if (row.city.startsWith(q)) prefix.push(row.label);
    else if (row.city.includes(q)) inName.push(row.label);
    else if (row.blob.includes(q)) elsewhere.push(row.label);
    if (prefix.length >= limit) break;
  }
  return [...prefix, ...inName, ...elsewhere].slice(0, limit);
}

export function locationProblem(value, initial = "") {
  const next = (value || "").trim();
  const previous = (initial || "").trim();
  if (!next || next === previous) return "";
  if (canonicalCity(next)) return "";
  return "Pick a city from the suggestions.";
}

// Degrees of latitude and longitude shown around the pin. 0.5 is about 35 miles.
export const LOCATION_MAP_SPAN = 0.5;

export function locationMapQuery(value) {
  const trimmed = (value || "").trim();
  if (!trimmed) return "";
  const known = canonicalCity(trimmed);
  if (known) return known;
  // Older profiles stored a US city or "City, State" with no country.
  if (trimmed.split(",").length >= 3 || /,\s*USA$/i.test(trimmed)) return trimmed;
  return `${trimmed}, USA`;
}
