/** Keyless place search from Open-Meteo, using GeoNames data. Only the typed name and country are sent. */
const GEOCODING_ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';
const GEOCODING_TIMEOUT_MS = 6000;

export interface PlaceMatch {
  id: string;
  name: string;
  region: string;
  lat: number;
  lng: number;
  timeZone: string | null;
}

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value) return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function parseMatch(raw: unknown, countryCode?: string): PlaceMatch | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.name !== 'string' || typeof r.latitude !== 'number' || typeof r.longitude !== 'number') return null;
  if (!(Math.abs(r.latitude) <= 90 && Math.abs(r.longitude) <= 180)) return null;
  if (countryCode && r.country_code !== countryCode) return null;
  const region = [r.admin2, r.admin1, r.country].filter((v): v is string => typeof v === 'string' && v !== '');
  return {
    id: String(r.id ?? `${r.latitude},${r.longitude}`),
    name: r.name,
    region: [...new Set(region)].join(', '),
    lat: r.latitude,
    lng: r.longitude,
    timeZone: isValidTimeZone(r.timezone) ? r.timezone : null,
  };
}

/** Finds matching places. An empty list means nothing matched; a failed search throws. */
export async function searchPlaces(
  name: string,
  countryCode?: string,
  { fetchImpl = fetch, timeoutMs = GEOCODING_TIMEOUT_MS }: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}
): Promise<PlaceMatch[]> {
  const params = new URLSearchParams({ name: name.trim(), count: '6', language: 'en', format: 'json' });
  if (countryCode) params.set('countryCode', countryCode);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${GEOCODING_ENDPOINT}?${params}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = (await response.json()) as { results?: unknown } | null;
    const results = Array.isArray(payload?.results) ? payload.results : [];
    return results.flatMap((r) => parseMatch(r, countryCode) ?? []);
  } finally {
    clearTimeout(timer);
  }
}
