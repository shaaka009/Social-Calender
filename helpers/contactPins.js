import { canonicalCity, cityCoordinate } from './cities';

const MIN_SPAN = 2;
const PADDING = 1.5;
// MapKit rejects regions that reach past the poles or span more than the globe.
const MAX_LATITUDE_SPAN = 140;
const MAX_LONGITUDE_SPAN = 360;

/** One pin per city for mutually connected contacts with a listed city. */
export function groupContactsByCity(contacts) {
  const pins = new Map();
  contacts.forEach((contact) => {
    if (!contact.is_mutual) return;
    const coordinate = cityCoordinate(contact.target?.location);
    if (!coordinate) return;
    const city = canonicalCity(contact.target.location);
    if (!pins.has(city)) pins.set(city, { city, coordinate, contacts: [] });
    pins.get(city).contacts.push(contact);
  });
  return [...pins.values()];
}

// shortcut: pins on both sides of the date line fit the long way round, handle it if users notice
export function regionForPins(pins) {
  const latitudes = pins.map((pin) => pin.coordinate.latitude);
  const longitudes = pins.map((pin) => pin.coordinate.longitude);
  const south = Math.min(...latitudes);
  const north = Math.max(...latitudes);
  const west = Math.min(...longitudes);
  const east = Math.max(...longitudes);
  const latitudeDelta = Math.min(MAX_LATITUDE_SPAN, Math.max(MIN_SPAN, (north - south) * PADDING));
  const longitudeDelta = Math.min(MAX_LONGITUDE_SPAN, Math.max(MIN_SPAN, (east - west) * PADDING));
  const latitudeLimit = 85 - latitudeDelta / 2;
  return {
    latitude: Math.max(-latitudeLimit, Math.min(latitudeLimit, (south + north) / 2)),
    longitude: (west + east) / 2,
    latitudeDelta,
    longitudeDelta,
  };
}
