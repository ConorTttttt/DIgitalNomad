import type { PlaceCategory } from '../types/nomad';
import {
  extractLocationFromAddressComponents,
  isValidGooglePlaceId,
  mapGooglePlaceTypesToCategory,
} from '../utils/googleMapsIntegration';

export interface PlaceAutocompleteSuggestion {
  placeId: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
  types: string[];
}

export interface GooglePlaceResult {
  placeId: string;
  name: string;
  formattedAddress: string;
  city?: string;
  country?: string;
  neighbourhood?: string;
  suggestedCategory: PlaceCategory;
  types: string[];
  googleMapsUri?: string;
}

export interface PlacesApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: string;
  configured?: boolean;
  quotaExceeded?: boolean;
  status?: number;
}

interface RawGooglePlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  addressComponents?: { longText?: string; shortText?: string; types?: string[] }[];
  location?: { latitude?: number; longitude?: number };
  types?: string[];
  primaryType?: string;
  googleMapsUri?: string;
}

interface RawSuggestion {
  placePrediction?: {
    placeId?: string;
    text?: { text?: string };
    structuredFormat?: {
      mainText?: { text?: string };
      secondaryText?: { text?: string };
    };
    types?: string[];
  };
}

export function createPlacesSessionToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function notifyQuotaExceededIfApplicable(
  status: number,
  payload: { quotaExceeded?: boolean; errorStatus?: string; rateLimited?: boolean }
) {
  // Never fire the Google Maps Platform quota banner for NomadHQ's own local rate limiter or daily budget guard
  if (payload?.rateLimited === true) {
    return false;
  }
  if (
    payload?.quotaExceeded === true ||
    payload?.errorStatus === 'RESOURCE_EXHAUSTED' ||
    status === 429
  ) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
    return true;
  }
  return false;
}

function mapRawGooglePlace(raw: RawGooglePlace | null | undefined): GooglePlaceResult | null {
  if (!raw || !isValidGooglePlaceId(raw.id)) return null;
  const name = raw.displayName?.text?.trim() || 'Unnamed Place';
  const formattedAddress = raw.formattedAddress?.trim() || '';
  const loc = extractLocationFromAddressComponents(raw.addressComponents, formattedAddress);
  const types = Array.isArray(raw.types) ? raw.types : [];

  // Intentionally omit Google Places lat/lng so Google-sourced coordinates are never cached
  // beyond retention limits or rendered on the non-Google Leaflet/OpenStreetMap map.
  return {
    placeId: raw.id.trim(),
    name,
    formattedAddress,
    city: loc.city,
    country: loc.country,
    neighbourhood: loc.neighbourhood,
    suggestedCategory: mapGooglePlaceTypesToCategory(types, raw.primaryType, name),
    types,
    googleMapsUri: raw.googleMapsUri,
  };
}

export async function fetchGoogleMapsHealth(): Promise<{ googleMapsConfigured: boolean }> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return { googleMapsConfigured: false };
    const data = (await res.json()) as { googleMapsConfigured?: boolean };
    return { googleMapsConfigured: Boolean(data?.googleMapsConfigured) };
  } catch {
    return { googleMapsConfigured: false };
  }
}

export async function fetchPlaceAutocomplete(params: {
  input: string;
  sessionToken: string;
  locationBias?: { lat: number; lng: number; radiusMeters?: number };
  signal?: AbortSignal;
}): Promise<PlacesApiResponse<PlaceAutocompleteSuggestion[]>> {
  try {
    const res = await fetch('/api/places/autocomplete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-NomadHQ-Client': 'web',
      },
      body: JSON.stringify({
        input: params.input,
        sessionToken: params.sessionToken,
        locationBias: params.locationBias,
      }),
      signal: params.signal,
    });
    const payload = (await res.json().catch(() => ({}))) as {
      suggestions?: RawSuggestion[];
      error?: string;
      configured?: boolean;
      quotaExceeded?: boolean;
      rateLimited?: boolean;
      errorStatus?: string;
    };

    if (!res.ok) {
      const quotaExceeded = notifyQuotaExceededIfApplicable(res.status, payload);
      return {
        ok: false,
        error: payload?.error || 'Unable to load Google Places suggestions.',
        configured: payload?.configured,
        quotaExceeded,
        status: res.status,
      };
    }

    const suggestions: PlaceAutocompleteSuggestion[] = (payload.suggestions || [])
      .map((s) => s?.placePrediction)
      .filter((pred): pred is NonNullable<RawSuggestion['placePrediction']> =>
        Boolean(pred && isValidGooglePlaceId(pred.placeId))
      )
      .map((pred) => ({
        placeId: pred.placeId!.trim(),
        mainText: pred.structuredFormat?.mainText?.text || pred.text?.text || 'Unnamed Place',
        secondaryText: pred.structuredFormat?.secondaryText?.text || '',
        fullText: pred.text?.text || pred.structuredFormat?.mainText?.text || '',
        types: Array.isArray(pred.types) ? pred.types : [],
      }));

    return { ok: true, data: suggestions };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'aborted' };
    }
    return { ok: false, error: 'Network unavailable — Google Places search requires an online connection.' };
  }
}

export async function searchGooglePlacesText(params: {
  textQuery: string;
  pageSize?: number;
  locationBias?: { lat: number; lng: number; radiusMeters?: number };
}): Promise<PlacesApiResponse<GooglePlaceResult[]>> {
  try {
    const res = await fetch('/api/places/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-NomadHQ-Client': 'web',
      },
      body: JSON.stringify(params),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      places?: RawGooglePlace[];
      error?: string;
      configured?: boolean;
      quotaExceeded?: boolean;
      rateLimited?: boolean;
      errorStatus?: string;
    };

    if (!res.ok) {
      const quotaExceeded = notifyQuotaExceededIfApplicable(res.status, payload);
      return {
        ok: false,
        error: payload?.error || 'Unable to search Google Places.',
        configured: payload?.configured,
        quotaExceeded,
        status: res.status,
      };
    }

    const places = (payload.places || [])
      .map((raw) => mapRawGooglePlace(raw))
      .filter((p): p is GooglePlaceResult => p !== null);

    return { ok: true, data: places };
  } catch {
    return { ok: false, error: 'Network unavailable — Google Places search requires an online connection.' };
  }
}

export async function fetchGooglePlaceDetails(
  placeId: string,
  sessionToken?: string
): Promise<PlacesApiResponse<GooglePlaceResult>> {
  if (!isValidGooglePlaceId(placeId)) {
    return { ok: false, error: 'Invalid Google Place ID.' };
  }
  try {
    const qs = sessionToken ? `?sessionToken=${encodeURIComponent(sessionToken)}` : '';
    const res = await fetch(`/api/places/details/${encodeURIComponent(placeId.trim())}${qs}`, {
      headers: {
        'X-NomadHQ-Client': 'web',
      },
    });
    const payload = (await res.json().catch(() => ({}))) as {
      place?: RawGooglePlace;
      error?: string;
      configured?: boolean;
      quotaExceeded?: boolean;
      rateLimited?: boolean;
      errorStatus?: string;
    };

    if (!res.ok) {
      const quotaExceeded = notifyQuotaExceededIfApplicable(res.status, payload);
      return {
        ok: false,
        error: payload?.error || 'Unable to fetch place details.',
        configured: payload?.configured,
        quotaExceeded,
        status: res.status,
      };
    }

    const mapped = mapRawGooglePlace(payload.place);
    if (!mapped) {
      return { ok: false, error: 'Place details response was incomplete.' };
    }
    return { ok: true, data: mapped };
  } catch {
    return { ok: false, error: 'Network unavailable — unable to fetch place details.' };
  }
}
