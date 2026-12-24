import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  fetchWeather,
  getCachedWeather,
  getTemperatureUnit,
  getWeatherVersion,
  subscribeToWeather,
  type TemperatureUnit,
  type WeatherLocation,
  type WeatherMap,
} from '../services/weatherService';

export function useTemperatureUnit(): TemperatureUnit {
  return useSyncExternalStore(subscribeToWeather, getTemperatureUnit);
}

/**
 * Shows cached weather at once, then refreshes whatever is out of date in one batch.
 * Rechecks each minute while visible, and when the connection returns.
 */
export function useWeather(
  locations: WeatherLocation[],
  enabled = true
): { data: WeatherMap; loading: boolean; failed: boolean; now: number; refresh: () => void } {
  // Callers build a new array on every render; only a change of place should refetch
  const key = locations.map((l) => `${l.id}:${l.lat}:${l.lng}`).join('|');
  const stable = useMemo(() => locations, [key]);

  const version = useSyncExternalStore(subscribeToWeather, getWeatherVersion);
  const [tick, setTick] = useState(0);
  // Also moves on when another view saves a reading, so that reading is never dated in the future
  const now = useMemo(() => Date.now(), [version, tick]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const latestRun = useRef(0);

  const data = useMemo(() => getCachedWeather(stable, now), [stable, now, version]);

  const load = useCallback(
    async (force: boolean) => {
      const run = ++latestRun.current;
      setLoading(true);
      const { ok } = await fetchWeather(stable, { force });
      if (run !== latestRun.current) return;
      setTick((t) => t + 1);
      setFailed(!ok);
      setLoading(false);
    },
    [stable]
  );

  useEffect(() => {
    if (!enabled || stable.length === 0) return;
    void load(false);
    const check = () => {
      if (document.visibilityState === 'hidden') return;
      setTick((t) => t + 1);
      void load(false);
    };
    const timer = window.setInterval(check, 60_000);
    window.addEventListener('online', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      latestRun.current += 1;
      window.clearInterval(timer);
      window.removeEventListener('online', check);
      document.removeEventListener('visibilitychange', check);
      setLoading(false);
    };
  }, [enabled, stable, load]);

  return { data, loading, failed, now, refresh: () => void load(true) };
}
