import { createDefaultReadinessChecklist } from '../data/seedData';
import type {
  CurrencyCode,
  Destination,
  DestinationStay,
  ExchangeRatesConfig,
  LifestylePlan,
  SavedPlace,
  Trip,
} from '../types/nomad';
import { convertCurrency, normalizePriceToMonthly } from './budgetEngine';

/** Today in the device's own time zone. */
export function todayISO(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

/** Follows on from the trip's last stay, or starts in a month when that has passed. */
export function suggestStayDates(trip: Trip | undefined, today = todayISO()) {
  const lastDeparture = trip?.stays.map((s) => s.departureDate).sort().at(-1);
  const arrival = lastDeparture && lastDeparture >= today ? lastDeparture : addDays(today, 30);
  return { arrival, departure: addDays(arrival, 30) };
}

export function createStay(
  destination: Destination,
  arrivalDate: string,
  departureDate: string,
  lifestylePlans: LifestylePlan[],
  accommodationPlaceId?: string
): DestinationStay {
  return {
    id: `stay-${crypto.randomUUID()}`,
    destinationId: destination.id,
    country: destination.country,
    city: destination.city,
    arrivalDate,
    departureDate,
    lifestylePlanId: lifestylePlans.find((p) => p.destinationId === destination.id)?.id,
    ...(accommodationPlaceId ? { accommodationPlaceId } : {}),
    visaStatus: 'not_checked',
    transportBooked: false,
    notes: '',
    checklist: createDefaultReadinessChecklist(['destination_researched']),
  };
}

export interface StayCost {
  total: number;
  fees: number;
  deposit: number;
  currency: CurrencyCode;
}

/** The whole cost of a stay, or null when the price or how often it is charged is unknown. */
export function calculateStayCost(place: SavedPlace, nights: number): StayCost | null {
  const { price, pricingFrequency: frequency, accommodationDetails: details } = place;
  if (price === undefined || frequency === 'unknown' || nights <= 0) return null;
  const perNight = { night: price, day: price, week: price / 7, month: price / 30, one_off: 0 }[frequency];
  const fees = (details?.cleaningFee ?? 0) + (details?.taxesFee ?? 0);
  return {
    total: (frequency === 'one_off' ? price : perNight * nights) + fees,
    fees,
    deposit: details?.deposit ?? 0,
    currency: place.priceCurrency,
  };
}

/** A price per 30 days in one currency, so different prices can be compared. Undefined when they cannot. */
export function comparableMonthlyPrice(
  place: SavedPlace,
  currency: CurrencyCode,
  rates: ExchangeRatesConfig
): number | undefined {
  if (place.pricingFrequency === 'one_off') return undefined;
  const monthly = normalizePriceToMonthly(place.price, place.pricingFrequency);
  return monthly === undefined ? undefined : convertCurrency(monthly, place.priceCurrency, currency, rates);
}
