import type { WeatherLocation } from './weatherService';

/** Monthly averages of measured weather from Open-Meteo. Kept in localStorage only, like the live weather. */
export const CLIMATE_CACHE_STORAGE_KEY = 'nomadhq_climate_cache_v1';
const ENDPOINT = 'https://archive-api.open-meteo.com/v1/archive';
const YEARS = 5;
const TIMEOUT_MS = 15000;

export interface MonthAverage {
  month: number; // 1..12
  highC: number;
  lowC: number;
  /** Typical total for the month. */
  rainMm: number;
}

export interface ClimateAverages {
  coords: string;
  fromYear: number;
  toYear: number;
  months: MonthAverage[];
}

const coordsKey = ({ lat, lng }: WeatherLocation) => `${lat.toFixed(2)},${lng.toFixed(2)}`;

/** Averages daily readings by month. Null unless every month has readings, so gaps are never filled in. */
export function averageByMonth(payload: unknown): MonthAverage[] | null {
  const daily = (payload as { daily?: Record<string, unknown> } | null)?.daily;
  const [time, highs, lows, rain] = [daily?.time, daily?.temperature_2m_max, daily?.temperature_2m_min, daily?.precipitation_sum];
  if (!Array.isArray(time) || !Array.isArray(highs) || !Array.isArray(lows) || !Array.isArray(rain)) return null;
  const months = Array.from({ length: 12 }, () => ({ high: 0, low: 0, rain: 0, days: 0, years: new Set<string>() }));
  time.forEach((day, i) => {
    const month = months[Number(String(day).slice(5, 7)) - 1];
    if (!month || ![highs[i], lows[i], rain[i]].every((n) => typeof n === 'number')) return;
    month.high += highs[i];
    month.low += lows[i];
    month.rain += rain[i];
    month.days += 1;
    month.years.add(String(day).slice(0, 4));
  });
  if (months.some((m) => m.days === 0)) return null;
  return months.map((m, i) => ({
    month: i + 1,
    highC: m.high / m.days,
    lowC: m.low / m.days,
    rainMm: m.rain / m.years.size,
  }));
}

export function climateFlags({ highC, lowC, rainMm }: MonthAverage): string[] {
  return [highC >= 35 && 'Very hot', highC <= 5 && 'Very cold', lowC <= 0 && highC > 5 && 'Freezing nights', rainMm >= 200 && 'Very wet'].filter(
    (f): f is string => Boolean(f)
  );
}

function readCache(): Record<string, ClimateAverages> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(CLIMATE_CACHE_STORAGE_KEY) || '{}');
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, ClimateAverages>) : {};
  } catch {
    return {};
  }
}

/** Complete past years only, fetched once a year for each city. Null when unavailable. */
export async function fetchClimate(
  location: WeatherLocation,
  { fetchImpl = (input, init) => fetch(input, init), now = new Date() }: { fetchImpl?: typeof fetch; now?: Date } = {}
): Promise<ClimateAverages | null> {
  const toYear = now.getUTCFullYear() - 1;
  const fromYear = toYear - YEARS + 1;
  const coords = coordsKey(location);
  const cached = readCache()[location.id];
  const usable = cached?.coords === coords && Array.isArray(cached.months) && cached.months.length === 12 ? cached : null;
  if (usable?.toYear === toYear) return usable;

  const params = new URLSearchParams({
    latitude: location.lat.toFixed(2),
    longitude: location.lng.toFixed(2),
    start_date: `${fromYear}-01-01`,
    end_date: `${toYear}-12-31`,
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum',
    timezone: 'auto',
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(`${ENDPOINT}?${params}`, { signal: controller.signal });
    const months = response.ok ? averageByMonth(await response.json()) : null;
    if (!months) return usable;
    const averages = { coords, fromYear, toYear, months };
    try {
      window.localStorage.setItem(CLIMATE_CACHE_STORAGE_KEY, JSON.stringify({ ...readCache(), [location.id]: averages }));
    } catch {
      // Storage full or blocked: still show the averages this time
    }
    return averages;
  } catch {
    return usable;
  } finally {
    clearTimeout(timer);
  }
}

export function clearClimateCache(): void {
  try {
    window.localStorage.removeItem(CLIMATE_CACHE_STORAGE_KEY);
  } catch {
    // Nothing to clear when storage is blocked
  }
}
