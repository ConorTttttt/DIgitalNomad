import type { BookingProviderName } from '../types/nomad';

export interface AccommodationProviderAdapter {
  id: string;
  name: BookingProviderName;
  mode: 'external_redirect_and_manual_quotes' | 'partner_api_planned';
  supportsDormAndPrivatePricing: boolean;
  buildSearchUrl(params: {
    city: string;
    country: string;
    checkIn?: string;
    checkOut?: string;
  }): string;
  statusNote: string;
}

/**
 * Provider adapter architecture designed to keep NomadHQ honest today
 * (redirect links + user-entered quotes, never fabricated live availability)
 * while making future authorised Booking.com Demand API / Hostelworld Partner API
 * integrations drop-in modular.
 */
export const ACCOMMODATION_PROVIDERS: AccommodationProviderAdapter[] = [
  {
    id: 'booking',
    name: 'Booking.com',
    mode: 'external_redirect_and_manual_quotes',
    supportsDormAndPrivatePricing: false,
    buildSearchUrl: ({ city, country, checkIn, checkOut }) => {
      const q = new URLSearchParams({ ss: `${city}, ${country}` });
      if (checkIn) q.set('checkin', checkIn);
      if (checkOut) q.set('checkout', checkOut);
      return `https://www.booking.com/searchresults.html?${q.toString()}`;
    },
    statusNote: 'Live Booking.com Demand API not configured — using external links and user-entered quotes.',
  },
  {
    id: 'hostelworld',
    name: 'Hostelworld',
    mode: 'external_redirect_and_manual_quotes',
    supportsDormAndPrivatePricing: true,
    buildSearchUrl: ({ city, country, checkIn, checkOut }) => {
      const q = new URLSearchParams({ search_keywords: `${city}, ${country}` });
      if (checkIn) q.set('dateFrom', checkIn);
      if (checkOut) q.set('dateTo', checkOut);
      return `https://www.hostelworld.com/s?${q.toString()}`;
    },
    statusNote: 'Hostelworld partner API not configured — track dorm/private-room quotes manually with direct links.',
  },
  {
    id: 'airbnb',
    name: 'Airbnb',
    mode: 'external_redirect_and_manual_quotes',
    supportsDormAndPrivatePricing: false,
    buildSearchUrl: ({ city, country, checkIn, checkOut }) => {
      const slug = encodeURIComponent(`${city}--${country}`);
      const q = new URLSearchParams();
      if (checkIn) q.set('checkin', checkIn);
      if (checkOut) q.set('checkout', checkOut);
      return `https://www.airbnb.co.uk/s/${slug}/homes${q.toString() ? `?${q.toString()}` : ''}`;
    },
    statusNote: 'Save Airbnb listing links, monthly discounts, and personal quotes for side-by-side comparison.',
  },
  {
    id: 'agoda',
    name: 'Agoda',
    mode: 'external_redirect_and_manual_quotes',
    supportsDormAndPrivatePricing: false,
    buildSearchUrl: ({ city, country }) =>
      `https://www.agoda.com/search?textToSearch=${encodeURIComponent(`${city}, ${country}`)}`,
    statusNote: 'Save Agoda links and date-specific quotes; strong inventory across Southeast Asia.',
  },
];

export function buildGoogleMapsPlaceUrl(params: {
  name: string;
  city?: string;
  country?: string;
  lat?: number;
  lng?: number;
  googlePlaceId?: string;
}): string {
  const q = new URLSearchParams({ api: '1' });
  const hasCoords =
    typeof params.lat === 'number' &&
    Number.isFinite(params.lat) &&
    typeof params.lng === 'number' &&
    Number.isFinite(params.lng);

  const labelQuery = [params.name, params.city, params.country].filter(Boolean).join(', ');
  const cleanPlaceId =
    typeof params.googlePlaceId === 'string' &&
    /^[A-Za-z0-9_-]{10,200}$/.test(params.googlePlaceId.trim())
      ? params.googlePlaceId.trim()
      : undefined;

  if (cleanPlaceId) {
    // Official Google Maps URLs require `query` alongside `query_place_id`
    q.set('query', labelQuery || (hasCoords ? `${params.lat},${params.lng}` : 'Place'));
    q.set('query_place_id', cleanPlaceId);
  } else if (hasCoords) {
    q.set('query', `${params.lat},${params.lng}`);
  } else {
    q.set('query', labelQuery || 'Saved Place');
  }
  return `https://www.google.com/maps/search/?${q.toString()}`;
}

