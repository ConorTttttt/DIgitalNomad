import type { PlaceCategory, SavedPlace, VisitFrequency } from '../types/nomad';
import { canPlotPlaceOnOpenStreetMap } from './googleMapsIntegration';
import { estimateTravelTimes, haversineDistanceKm } from './linkParser';

export const VISIT_FREQUENCIES: { id: VisitFrequency; label: string }[] = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'once', label: 'Once' },
  { id: 'ignore', label: "Don't count" },
];

const DAILY: PlaceCategory[] = ['coworking', 'gym', 'cafe'];
const WEEKLY: PlaceCategory[] = [
  'supermarket',
  'restaurant',
  'laundry',
  'swimming_pool',
  'yoga_studio',
  'beach',
  'bar',
  'social_venue',
];

/** You would use one of these at a time, so only the nearest counts. Sights are each their own trip. */
const INTERCHANGEABLE: PlaceCategory[] = [
  ...DAILY,
  'supermarket',
  'restaurant',
  'laundry',
  'swimming_pool',
  'yoga_studio',
  'pharmacy',
  'hospital',
  'transport_station',
  'scooter_rental',
  'bicycle_rental',
];

const WEIGHT: Record<Exclude<VisitFrequency, 'ignore'>, number> = { daily: 7, weekly: 1, once: 0.25 };

export const NEARBY_MINUTES = 15;

export const isPlaceToStay = (p: Pick<SavedPlace, 'category'>) =>
  ['apartment', 'hotel', 'hostel', 'coliving'].includes(p.category);

export function visitFrequency(p: Pick<SavedPlace, 'category' | 'visitFrequency'>): VisitFrequency {
  if (p.visitFrequency) return p.visitFrequency;
  return DAILY.includes(p.category) ? 'daily' : WEEKLY.includes(p.category) ? 'weekly' : 'once';
}

export interface LocationNeed {
  place: SavedPlace;
  frequency: Exclude<VisitFrequency, 'ignore'>;
  walkingMinutes: number;
  distanceKm: number;
}

export interface StayLocation {
  stay: SavedPlace;
  /** 0 to 100, or null when nothing can be measured. */
  score: number | null;
  /** Most frequent first, then nearest. */
  needs: LocationNeed[];
}

export interface CityMapSummary {
  spots: SavedPlace[];
  stays: StayLocation[];
  /** Left out of every score because they have no usable map pin. */
  unpinned: SavedPlace[];
}

/** Full marks up to a 10-minute walk, falling to none at 45 minutes. */
const walkScore = (minutes: number) => Math.min(1, Math.max(0, (45 - minutes) / 35));

function locate(stay: SavedPlace, spots: SavedPlace[]): StayLocation {
  const nearest = new Map<string, LocationNeed>();
  for (const place of spots) {
    const frequency = visitFrequency(place);
    if (frequency === 'ignore') continue;
    const { walkingMinutes, distanceKm } = estimateTravelTimes(
      haversineDistanceKm(stay.lat!, stay.lng!, place.lat!, place.lng!)
    );
    const key = INTERCHANGEABLE.includes(place.category) ? `${place.category}:${frequency}` : place.id;
    const current = nearest.get(key);
    if (!current || walkingMinutes < current.walkingMinutes) {
      nearest.set(key, { place, frequency, walkingMinutes, distanceKm });
    }
  }
  const needs = [...nearest.values()].sort(
    (a, b) => WEIGHT[b.frequency] - WEIGHT[a.frequency] || a.walkingMinutes - b.walkingMinutes
  );
  const total = needs.reduce((sum, n) => sum + WEIGHT[n.frequency], 0);
  const earned = needs.reduce((sum, n) => sum + WEIGHT[n.frequency] * walkScore(n.walkingMinutes), 0);
  return { stay, needs, score: total > 0 ? Math.round((earned / total) * 100) : null };
}

/** Ranks a city's saved places to stay by how close they are to everything else saved there. */
export function summariseCityMap(cityPlaces: SavedPlace[]): CityMapSummary {
  const places = cityPlaces.filter((p) => p.status !== 'rejected');
  const pinned = places.filter((p) => canPlotPlaceOnOpenStreetMap(p));
  const spots = pinned.filter((p) => !isPlaceToStay(p));
  return {
    spots: places.filter((p) => !isPlaceToStay(p)),
    stays: pinned
      .filter(isPlaceToStay)
      .map((stay) => locate(stay, spots))
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1)),
    unpinned: places.filter((p) => !canPlotPlaceOnOpenStreetMap(p)),
  };
}
