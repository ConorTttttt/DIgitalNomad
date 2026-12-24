import type { Destination, PlaceCategory, SavedPlace } from '../types/nomad';
import { countryCode } from '../utils/countries';
import { canPlotPlaceOnOpenStreetMap, suggestPlaceCategory } from '../utils/googleMapsIntegration';
import { haversineDistanceKm } from '../utils/linkParser';

/**
 * Keyless search of OpenStreetMap places, using Photon's public server. That server is only for
 * occasional searches, so call this when the user submits a search, never on each keystroke.
 */
const PHOTON_ENDPOINT = 'https://photon.komoot.io/api/';
const SEARCH_TIMEOUT_MS = 8000;
const SEARCH_RADIUS_KM = 40;
const MAX_RESULTS = 8;

export interface OsmPlace {
  id: string;
  name: string;
  category: PlaceCategory;
  neighbourhood?: string;
  address?: string;
  lat: number;
  lng: number;
}

const CATEGORY_BY_TAG: Record<string, PlaceCategory> = {
  'tourism:hotel': 'hotel',
  'tourism:motel': 'hotel',
  'tourism:guest_house': 'hotel',
  'tourism:hostel': 'hostel',
  'tourism:apartment': 'apartment',
  'amenity:coworking_space': 'coworking',
  'office:coworking': 'coworking',
  'leisure:fitness_centre': 'gym',
  'leisure:swimming_pool': 'swimming_pool',
  'leisure:beach_resort': 'beach',
  'natural:beach': 'beach',
  'natural:peak': 'hiking_trail',
  'amenity:cafe': 'cafe',
  'shop:coffee': 'cafe',
  'shop:bakery': 'cafe',
  'amenity:restaurant': 'restaurant',
  'amenity:fast_food': 'restaurant',
  'amenity:food_court': 'restaurant',
  'amenity:bar': 'bar',
  'amenity:pub': 'bar',
  'amenity:biergarten': 'bar',
  'amenity:nightclub': 'bar',
  'shop:supermarket': 'supermarket',
  'shop:convenience': 'supermarket',
  'amenity:pharmacy': 'pharmacy',
  'amenity:hospital': 'hospital',
  'amenity:clinic': 'hospital',
  'shop:laundry': 'laundry',
  'amenity:motorcycle_rental': 'scooter_rental',
  'amenity:bicycle_rental': 'bicycle_rental',
  'amenity:bus_station': 'transport_station',
  'railway:station': 'transport_station',
  'aeroway:aerodrome': 'transport_station',
  'amenity:place_of_worship': 'tourist_attraction',
  'leisure:park': 'tourist_attraction',
  'natural:waterfall': 'tourist_attraction',
  'waterway:waterfall': 'tourist_attraction',
};

export function categoryFromOsmTag(key: string, value: string, name: string): PlaceCategory {
  const known = CATEGORY_BY_TAG[`${key}:${value}`];
  if (known) return known;
  const suggested = suggestPlaceCategory(name);
  if (suggested !== 'custom') return suggested;
  return key === 'tourism' || key === 'historic' ? 'tourist_attraction' : 'custom';
}

const text = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;

/** Streets and administrative areas are not places to visit. */
const isVisitable = (key: string, value: string) =>
  key !== 'highway' && (key !== 'boundary' || value === 'national_park' || value === 'protected_area');

function parseFeature(raw: unknown): OsmPlace | null {
  const feature = raw as { properties?: Record<string, unknown>; geometry?: { coordinates?: unknown } } | null;
  const p = feature?.properties;
  const coordinates = feature?.geometry?.coordinates;
  if (!p || !Array.isArray(coordinates)) return null;
  const [lng, lat] = coordinates as unknown[];
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
  const name = text(p.name, 200);
  const key = text(p.osm_key, 60) ?? '';
  const value = text(p.osm_value, 60) ?? '';
  if (!name || !isVisitable(key, value)) return null;
  const street = [text(p.housenumber, 20), text(p.street, 120)].filter(Boolean).join(' ');
  const address = [street, text(p.district, 80), text(p.city, 80), text(p.postcode, 20)].filter(Boolean).join(', ');
  return {
    id: `${p.osm_type ?? ''}${p.osm_id ?? `${lat},${lng}`}`,
    name,
    category: categoryFromOsmTag(key, value, name),
    neighbourhood: text(p.district, 120),
    address: address || undefined,
    lat,
    lng,
  };
}

const clamp = (n: number, limit: number) => Math.min(limit, Math.max(-limit, n)).toFixed(3);

/** Finds places in or near a city. An empty list means nothing matched; a failed search throws. */
export async function searchCityPlaces(
  query: string,
  city: Pick<Destination, 'city' | 'country' | 'lat' | 'lng'>,
  { fetchImpl = fetch, timeoutMs = SEARCH_TIMEOUT_MS }: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}
): Promise<OsmPlace[]> {
  const located = city.lat !== 0 || city.lng !== 0;
  const params = new URLSearchParams({
    q: located ? query.trim() : `${query.trim()} ${city.city}`,
    limit: '15',
    lang: 'en',
  });
  if (located) {
    const latSpan = SEARCH_RADIUS_KM / 111;
    const lngSpan = latSpan / Math.max(0.1, Math.cos((city.lat * Math.PI) / 180));
    params.set('lat', clamp(city.lat, 90));
    params.set('lon', clamp(city.lng, 180));
    params.set(
      'bbox',
      [
        clamp(city.lng - lngSpan, 180),
        clamp(city.lat - latSpan, 90),
        clamp(city.lng + lngSpan, 180),
        clamp(city.lat + latSpan, 90),
      ].join(',')
    );
  } else {
    const code = countryCode(city.country);
    if (code) params.set('countrycode', code);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${PHOTON_ENDPOINT}?${params}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = (await response.json()) as { features?: unknown } | null;
    if (!Array.isArray(payload?.features)) throw new Error('Unexpected response');
    return payload.features.flatMap((f) => parseFeature(f) ?? []).slice(0, MAX_RESULTS);
  } finally {
    clearTimeout(timer);
  }
}

/** The saved place a result refers to. Another branch of the same chain is not a match. */
export function findSavedMatch(result: OsmPlace, places: SavedPlace[]): SavedPlace | undefined {
  const name = result.name.toLowerCase();
  return places.find(
    (p) =>
      p.name.trim().toLowerCase() === name &&
      (!canPlotPlaceOnOpenStreetMap(p) || haversineDistanceKm(p.lat!, p.lng!, result.lat, result.lng) < 0.15)
  );
}

/** Gives a saved place the result's location, keeping everything the user entered. */
export function pinSavedPlace(place: SavedPlace, result: OsmPlace): SavedPlace {
  return {
    ...place,
    lat: result.lat,
    lng: result.lng,
    coordinatesOrigin: 'osm_pin',
    neighbourhood: place.neighbourhood || result.neighbourhood,
    address: place.address || result.address,
  };
}
