import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Snowflake,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import type { Destination } from '../types/nomad';

/**
 * Keyless weather and air quality from Open-Meteo. Everything here stays in localStorage:
 * it is deliberately not part of NomadAppState, so it never reaches backups or Cloud Firestore.
 */
export const WEATHER_CACHE_STORAGE_KEY = 'nomadhq_weather_cache_v1';
export const TEMPERATURE_UNIT_STORAGE_KEY = 'nomadhq_temperature_unit_v1';
export const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000;
/** Older readings are no longer useful as "current" weather, even offline. */
export const WEATHER_MAX_STALE_MS = 24 * 60 * 60 * 1000;
export const WEATHER_TIMEOUT_MS = 6000;

const FORECAST_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const AIR_QUALITY_ENDPOINT = 'https://air-quality-api.open-meteo.com/v1/air-quality';

export type TemperatureUnit = 'C' | 'F';
export type WeatherLocation = Pick<Destination, 'id' | 'lat' | 'lng'>;

export interface DailyForecast {
  date: string; // YYYY-MM-DD, local to the destination
  weatherCode: number | null;
  highC: number | null;
  lowC: number | null;
  rainProbabilityPct: number | null;
  uvIndexMax: number | null;
}

export interface WeatherReading {
  fetchedAt: number;
  timeZone: string | null;
  temperatureC: number;
  feelsLikeC: number | null;
  humidityPct: number | null;
  windKmh: number | null;
  weatherCode: number | null;
  daily: DailyForecast[];
}

export interface AirReading {
  fetchedAt: number;
  europeanAqi: number;
  pm25: number | null;
}

/** Either half can be missing: the two endpoints fail independently. */
export interface DestinationWeather {
  weather: WeatherReading | null;
  air: AirReading | null;
}

export type WeatherMap = Record<string, DestinationWeather>;

interface CacheEntry extends DestinationWeather {
  coords: string;
}
type WeatherCache = Record<string, CacheEntry>;
type ReadingKind = 'weather' | 'air';

// ---------------------------------------------------------------------------
// Labels, units and sorting
// ---------------------------------------------------------------------------

export function describeWeatherCode(code: number | null): { label: string; icon: LucideIcon } {
  if (code === null || !Number.isInteger(code) || code < 0 || code > 99) {
    return { label: 'Unknown', icon: Cloud };
  }
  if (code === 0) return { label: 'Clear', icon: Sun };
  if (code === 1) return { label: 'Mostly Clear', icon: Sun };
  if (code === 2) return { label: 'Partly Cloudy', icon: CloudSun };
  if (code === 3) return { label: 'Overcast', icon: Cloud };
  // Open-Meteo skips most codes from 4 to 44; they are grouped here in case it ever sends one.
  if (code === 13 || code === 17 || code === 29) return { label: 'Storm', icon: CloudLightning };
  if (code <= 12) return { label: 'Haze', icon: CloudFog };
  if (code <= 27) return { label: 'Cloudy', icon: Cloud };
  if (code === 28) return { label: 'Fog', icon: CloudFog };
  if (code <= 35) return { label: 'Dust', icon: CloudFog };
  if (code <= 39) return { label: 'Blowing Snow', icon: Snowflake };
  if (code <= 49) return { label: 'Fog', icon: CloudFog };
  if (code === 56 || code === 57) return { label: 'Freezing Drizzle', icon: CloudRain };
  if (code <= 59) return { label: 'Drizzle', icon: CloudRain };
  if (code === 66 || code === 67) return { label: 'Freezing Rain', icon: CloudRain };
  if (code <= 67) return { label: 'Rain', icon: CloudRain };
  if (code <= 69) return { label: 'Sleet', icon: Snowflake };
  if (code <= 79) return { label: 'Snow', icon: Snowflake };
  if (code <= 82) return { label: 'Showers', icon: CloudRain };
  if (code <= 84) return { label: 'Sleet', icon: Snowflake };
  if (code <= 86) return { label: 'Snow Showers', icon: Snowflake };
  if (code <= 90) return { label: 'Hail', icon: Snowflake };
  return { label: 'Storm', icon: CloudLightning };
}

/** European AQI bands, reduced to the three palette tones. */
export function describeEuropeanAqi(aqi: number): { label: string; tone: 'green' | 'amber' | 'red' } {
  if (aqi <= 20) return { label: 'Good', tone: 'green' };
  if (aqi <= 40) return { label: 'Fair', tone: 'green' };
  if (aqi <= 60) return { label: 'Moderate', tone: 'amber' };
  if (aqi <= 80) return { label: 'Poor', tone: 'red' };
  if (aqi <= 100) return { label: 'Very poor', tone: 'red' };
  return { label: 'Extremely poor', tone: 'red' };
}

export function formatTemperature(celsius: number | null, unit: TemperatureUnit, withUnit = false): string {
  if (celsius === null) return '–';
  // "+ 0" turns -0 into 0
  const value = Math.round(unit === 'F' ? (celsius * 9) / 5 + 32 : celsius) + 0;
  return `${value}°${withUnit ? unit : ''}`;
}

export function formatUpdatedAgo(fetchedAt: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - fetchedAt) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} ${minutes === 1 ? 'min' : 'mins'} ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} ${hours === 1 ? 'hr' : 'hrs'} ago`;
}

export function isStaleReading(reading: { fetchedAt: number }, now: number): boolean {
  const age = now - reading.fetchedAt;
  return age < 0 || age >= WEATHER_CACHE_TTL_MS;
}

/** Forecast days that have not already passed at the destination. */
export function getUpcomingDays(
  reading: WeatherReading,
  now: number
): (DailyForecast & { dayLabel: string })[] {
  let today = '';
  try {
    today = new Intl.DateTimeFormat('en-CA', {
      timeZone: reading.timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    // Unrecognised time zone: show every day by name
  }
  return reading.daily
    .filter((d) => d.date >= today)
    .map((d) => ({
      ...d,
      dayLabel:
        d.date === today
          ? 'Today'
          : new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(
              Date.parse(`${d.date}T00:00:00Z`)
            ),
    }));
}

export function averageRainProbability(reading: WeatherReading, now: number): number | null {
  const values = getUpcomingDays(reading, now)
    .map((d) => d.rainProbabilityPct)
    .filter((v): v is number => v !== null);
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
}

export type WeatherSort = 'warmest' | 'lowest_rain' | 'cleanest_air';

/** Sorts a copy. Destinations with no reading go last rather than being treated as zero. */
export function sortByWeather<T extends { id: string }>(
  items: T[],
  data: WeatherMap,
  sort: WeatherSort,
  now: number
): T[] {
  const rank = ({ id }: T): number => {
    const { weather, air } = data[id] ?? { weather: null, air: null };
    if (sort === 'cleanest_air') return air?.europeanAqi ?? Infinity;
    if (!weather) return Infinity;
    if (sort === 'warmest') return -weather.temperatureC;
    return averageRainProbability(weather, now) ?? Infinity;
  };
  return items
    .map((item) => ({ item, rank: rank(item) }))
    .sort((a, b) => (a.rank === b.rank ? 0 : a.rank - b.rank))
    .map(({ item }) => item);
}

// ---------------------------------------------------------------------------
// Local cache
// ---------------------------------------------------------------------------

const listeners = new Set<() => void>();
let version = 0;
/** Holds the cache only while localStorage is unavailable or full. */
let memoryCache: WeatherCache | null = null;
let memoryUnit: TemperatureUnit | null = null;

export function subscribeToWeather(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getWeatherVersion(): number {
  return version;
}

function notify(): void {
  version += 1;
  listeners.forEach((listener) => listener());
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readCache(): WeatherCache {
  if (memoryCache) return memoryCache;
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(WEATHER_CACHE_STORAGE_KEY) || '{}');
    return isRecord(parsed) ? (parsed as WeatherCache) : {};
  } catch {
    return {};
  }
}

function writeCache(cache: WeatherCache): void {
  try {
    window.localStorage.setItem(WEATHER_CACHE_STORAGE_KEY, JSON.stringify(cache));
    memoryCache = null;
  } catch {
    memoryCache = cache;
  }
  notify();
}

export function clearWeatherCache(): void {
  memoryCache = null;
  memoryUnit = null;
  pausedUntil.weather = 0;
  pausedUntil.air = 0;
  try {
    window.localStorage.removeItem(WEATHER_CACHE_STORAGE_KEY);
    window.localStorage.removeItem(TEMPERATURE_UNIT_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
  notify();
}

export function getTemperatureUnit(): TemperatureUnit {
  if (memoryUnit) return memoryUnit;
  try {
    return window.localStorage.getItem(TEMPERATURE_UNIT_STORAGE_KEY) === 'F' ? 'F' : 'C';
  } catch {
    return 'C';
  }
}

export function setTemperatureUnit(unit: TemperatureUnit): void {
  try {
    window.localStorage.setItem(TEMPERATURE_UNIT_STORAGE_KEY, unit);
    memoryUnit = null;
  } catch {
    memoryUnit = unit;
  }
  notify();
}

/** Cities added without coordinates are stored as 0,0. */
export function hasWeatherCoordinates({ lat, lng }: Pick<Destination, 'lat' | 'lng'>): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (lat !== 0 || lng !== 0)
  );
}

/** Two decimals (about 1 km) is finer than the forecast grid. */
function coordsKey({ lat, lng }: WeatherLocation): string {
  return `${lat.toFixed(2)},${lng.toFixed(2)}`;
}

function usable<T extends { fetchedAt: number }>(reading: T | null | undefined, now: number): T | null {
  return reading && now - reading.fetchedAt < WEATHER_MAX_STALE_MS ? reading : null;
}

function lookUp(cache: WeatherCache, location: WeatherLocation, now: number): DestinationWeather {
  const entry = cache[location.id];
  // A corrected destination keeps its ID but may have moved
  if (!isRecord(entry) || entry.coords !== coordsKey(location)) return { weather: null, air: null };
  const weather = usable(entry.weather, now);
  return {
    weather: weather && Array.isArray(weather.daily) ? weather : null,
    air: usable(entry.air, now),
  };
}

/** Cached readings up to a day old, keyed by destination ID. Never touches the network. */
export function getCachedWeather(locations: WeatherLocation[], now: number = Date.now()): WeatherMap {
  const cache = readCache();
  return Object.fromEntries(
    locations.filter(hasWeatherCoordinates).map((l) => [l.id, lookUp(cache, l, now)])
  );
}

// ---------------------------------------------------------------------------
// Open-Meteo requests
// ---------------------------------------------------------------------------

export function buildOpenMeteoUrl(kind: ReadingKind, locations: WeatherLocation[]): string {
  const params: Record<string, string> = {
    latitude: locations.map((l) => l.lat.toFixed(2)).join(','),
    longitude: locations.map((l) => l.lng.toFixed(2)).join(','),
    ...(kind === 'weather'
      ? {
          current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',
          daily:
            'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max',
          forecast_days: '7',
        }
      : { current: 'european_aqi,pm2_5' }),
    timezone: 'auto',
  };
  const query = Object.entries(params)
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
  return `${kind === 'weather' ? FORECAST_ENDPOINT : AIR_QUALITY_ENDPOINT}?${query}`;
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function parseWeather(raw: unknown, fetchedAt: number): WeatherReading | null {
  if (!isRecord(raw) || !isRecord(raw.current)) return null;
  const { current } = raw;
  const temperatureC = num(current.temperature_2m);
  if (temperatureC === null) return null;

  const daily = isRecord(raw.daily) ? raw.daily : {};
  const column = (key: string): unknown[] => (Array.isArray(daily[key]) ? daily[key] : []);
  const codes = column('weather_code');
  const highs = column('temperature_2m_max');
  const lows = column('temperature_2m_min');
  const rain = column('precipitation_probability_max');
  const uv = column('uv_index_max');

  return {
    fetchedAt,
    timeZone: typeof raw.timezone === 'string' ? raw.timezone : null,
    temperatureC,
    feelsLikeC: num(current.apparent_temperature),
    humidityPct: num(current.relative_humidity_2m),
    windKmh: num(current.wind_speed_10m),
    weatherCode: num(current.weather_code),
    daily: column('time')
      .slice(0, 7)
      .flatMap((date, i) =>
        typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date))
          ? [
              {
                date,
                weatherCode: num(codes[i]),
                highC: num(highs[i]),
                lowC: num(lows[i]),
                rainProbabilityPct: num(rain[i]),
                uvIndexMax: num(uv[i]),
              },
            ]
          : []
      ),
  };
}

function parseAir(raw: unknown, fetchedAt: number): AirReading | null {
  if (!isRecord(raw) || !isRecord(raw.current)) return null;
  const europeanAqi = num(raw.current.european_aqi);
  return europeanAqi === null ? null : { fetchedAt, europeanAqi, pm25: num(raw.current.pm2_5) };
}

/** After a 429, background refreshes wait; an explicit refresh still tries. */
const pausedUntil: Record<ReadingKind, number> = { weather: 0, air: 0 };
const DEFAULT_PAUSE_MS = 10 * 60 * 1000;
const MAX_PAUSE_MS = 60 * 60 * 1000;

async function requestBatch(
  kind: ReadingKind,
  locations: WeatherLocation[],
  { fetchImpl, timeoutMs, now }: Required<FetchWeatherOptions>
): Promise<unknown[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(buildOpenMeteoUrl(kind, locations), { signal: controller.signal });
    if (response.status === 429) {
      const retryAfterMs = Number(response.headers.get('Retry-After')) * 1000;
      pausedUntil[kind] = now() + Math.min(retryAfterMs > 0 ? retryAfterMs : DEFAULT_PAUSE_MS, MAX_PAUSE_MS);
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    pausedUntil[kind] = 0;
    const payload: unknown = await response.json();
    // One location comes back as an object, several as an array in request order
    const results = Array.isArray(payload) ? payload : [payload];
    // Results are matched by position, so a different count could label a city with another's weather
    if (results.length !== locations.length) throw new Error('Unexpected Open-Meteo response');
    return results;
  } finally {
    clearTimeout(timer);
  }
}

/** Requests under way, so views opened together share one batch. Resolves to whether it succeeded. */
const pending = new Map<string, Promise<boolean>>();

async function refreshReadings(
  kind: ReadingKind,
  locations: WeatherLocation[],
  options: Required<FetchWeatherOptions>
): Promise<boolean> {
  const { force, now } = options;
  const cache = readCache();
  const wanted = locations.filter((l) => {
    const reading = lookUp(cache, l, now())[kind];
    return force || !reading || isStaleReading(reading, now());
  });
  const pendingKey = (l: WeatherLocation) => `${kind}:${l.id}:${coordsKey(l)}`;
  const shared = wanted.flatMap((l) => pending.get(pendingKey(l)) ?? []);
  const batch = wanted.filter((l) => !pending.has(pendingKey(l)));

  if (batch.length > 0 && !force && now() < pausedUntil[kind]) return false;
  if (batch.length > 0) {
    const request = requestBatch(kind, batch, options)
      .then((results) => {
        const fetchedAt = now();
        // Read again: the other endpoint may have saved while this one was loading
        const latest = readCache();
        const next: WeatherCache = Object.fromEntries(
          Object.entries(latest).filter(
            ([, e]) => isRecord(e) && (usable(e.weather, fetchedAt) || usable(e.air, fetchedAt))
          )
        );
        let complete = true;
        batch.forEach((location, i) => {
          const existing = lookUp(latest, location, fetchedAt);
          const reading =
            kind === 'weather' ? parseWeather(results[i], fetchedAt) : parseAir(results[i], fetchedAt);
          if (!reading) complete = false;
          else next[location.id] = { ...existing, coords: coordsKey(location), [kind]: reading };
        });
        writeCache(next);
        return complete;
      })
      .catch(() => false)
      .finally(() => batch.forEach((l) => pending.delete(pendingKey(l))));
    batch.forEach((l) => pending.set(pendingKey(l), request));
    shared.push(request);
  }
  return (await Promise.all(shared)).every(Boolean);
}

export interface FetchWeatherOptions {
  /** Ignore the 30-minute cache, for an explicit refresh. */
  force?: boolean;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
}

/**
 * Refreshes anything missing or over 30 minutes old, using at most one request per endpoint.
 * Never rejects: on failure `ok` is false and `data` holds whatever is still cached.
 */
export async function fetchWeather(
  locations: WeatherLocation[],
  options: FetchWeatherOptions = {}
): Promise<{ ok: boolean; data: WeatherMap }> {
  const settings: Required<FetchWeatherOptions> = {
    force: options.force ?? false,
    fetchImpl: options.fetchImpl ?? ((input, init) => fetch(input, init)),
    timeoutMs: options.timeoutMs ?? WEATHER_TIMEOUT_MS,
    now: options.now ?? Date.now,
  };
  const located = locations.filter(hasWeatherCoordinates);
  const results = await Promise.all([
    refreshReadings('weather', located, settings),
    refreshReadings('air', located, settings),
  ]);
  return { ok: results.every(Boolean), data: getCachedWeather(located, settings.now()) };
}
