import type { TravelDocument, TravelDocumentType, Trip, VisitedPlace } from '../types/nomad';
import { countryId } from './countries';

export interface BeenCity {
  name: string;
  year?: number;
  /** The record to remove, or null when it comes from a trip. */
  recordId: string | null;
}

export interface BeenCountry {
  id: string;
  name: string;
  cities: BeenCity[];
  /** The record marking the country itself, when there is one. */
  recordId: string | null;
  year?: number;
  fromTrip: boolean;
}

/** Everywhere visited: places added by hand, plus stays that have started on real trips. */
export function buildBeenList(visited: VisitedPlace[], trips: Trip[], today: string): BeenCountry[] {
  const countries = new Map<string, BeenCountry>();
  const get = (name: string) => {
    const id = countryId(name);
    let country = countries.get(id);
    if (!country) countries.set(id, (country = { id, name, cities: [], recordId: null, fromTrip: false }));
    return country;
  };
  for (const v of visited) {
    const country = get(v.country);
    if (v.city) country.cities.push({ name: v.city, year: v.year, recordId: v.id });
    else Object.assign(country, { recordId: v.id, year: v.year });
  }
  for (const trip of trips) {
    if (trip.isDemonstration) continue;
    for (const stay of trip.stays) {
      if (!stay.arrivalDate || stay.arrivalDate > today) continue;
      const country = get(stay.country);
      country.fromTrip = true;
      if (!country.cities.some((c) => c.name.toLowerCase() === stay.city.toLowerCase())) {
        country.cities.push({ name: stay.city, year: Number(stay.arrivalDate.slice(0, 4)), recordId: null });
      }
    }
  }
  for (const c of countries.values()) c.cities.sort((a, b) => a.name.localeCompare(b.name));
  return [...countries.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Days of notice before a document expires. Renewing a passport takes longest. */
const NOTICE: Record<TravelDocumentType, { warning: number; critical: number }> = {
  passport: { warning: 270, critical: 180 },
  visa: { warning: 60, critical: 30 },
  residence_permit: { warning: 90, critical: 30 },
  insurance: { warning: 30, critical: 14 },
  other: { warning: 30, critical: 14 },
};

export interface DocumentStatus {
  document: TravelDocument;
  days: number;
  level: 'ok' | 'warning' | 'critical' | 'expired';
  /** The first upcoming trip that ends after the document expires. */
  tripName?: string;
}

/** Documents by expiry date, soonest first. */
export function documentStatuses(documents: TravelDocument[], trips: Trip[], today: string): DocumentStatus[] {
  return [...documents]
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
    .map((document) => {
      const days = Math.round((Date.parse(`${document.expiryDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
      const notice = NOTICE[document.type] ?? NOTICE.other;
      const trip = trips.find(
        (t) =>
          !t.isDemonstration && t.stays.some((s) => s.departureDate >= today && s.departureDate > document.expiryDate)
      );
      const level = days < 0 ? 'expired' : days <= notice.critical || trip ? 'critical' : days <= notice.warning ? 'warning' : 'ok';
      return { document, days, level, tripName: trip?.name };
    });
}
