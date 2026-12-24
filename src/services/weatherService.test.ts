import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { CloudLightning, CloudRain, Snowflake, Sun } from 'lucide-react';
import {
  averageRainProbability,
  buildOpenMeteoUrl,
  clearWeatherCache,
  describeEuropeanAqi,
  describeWeatherCode,
  fetchWeather,
  formatTemperature,
  formatUpdatedAgo,
  getCachedWeather,
  getUpcomingDays,
  sortByWeather,
  WEATHER_CACHE_STORAGE_KEY,
  WEATHER_CACHE_TTL_MS,
  WEATHER_MAX_STALE_MS,
} from './weatherService';

const A = { id: 'a', lat: 18.7883, lng: 98.9853 };
const B = { id: 'b', lat: 16.0544, lng: 108.2022 };
const NOW = Date.parse('2026-12-24T12:00:00Z');

const store = new Map<string, string>();
let quotaFull = false;
(globalThis as { window?: unknown }).window = {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (quotaFull) throw new Error('QuotaExceededError');
      store.set(k, v);
    },
    removeItem: (k: string) => store.delete(k),
  },
};

beforeEach(() => {
  quotaFull = false;
  clearWeatherCache();
  store.clear();
});

const weather = (temp: number | null, rain = [10, 30]) => ({
  timezone: 'Asia/Bangkok',
  current: {
    temperature_2m: temp,
    apparent_temperature: 30,
    relative_humidity_2m: 60,
    weather_code: 2,
    wind_speed_10m: 8,
  },
  daily: {
    time: ['2026-12-24', '2026-12-25'],
    weather_code: [2, 61],
    temperature_2m_max: [31, 29],
    temperature_2m_min: [20, 19],
    precipitation_probability_max: rain,
    uv_index_max: [7.5, null],
  },
});
const air = (aqi: number | null) => ({ current: { european_aqi: aqi, pm2_5: 9 } });

function mockApi(respond: (kind: 'weather' | 'air', count: number) => unknown) {
  const urls: string[] = [];
  const fetchImpl: typeof fetch = async (input) => {
    const url = String(input);
    urls.push(url);
    const count = new URL(url).searchParams.get('latitude')!.split(',').length;
    const body = respond(url.includes('air-quality') ? 'air' : 'weather', count);
    if (body instanceof Error) throw body;
    return new Response(JSON.stringify(body));
  };
  return { urls, fetchImpl };
}

test('several cities use one request per endpoint and are matched by position', async () => {
  const { urls, fetchImpl } = mockApi((kind) =>
    kind === 'weather' ? [weather(25), weather(28)] : [air(15), air(70)]
  );
  const { ok, data } = await fetchWeather([A, B], { fetchImpl, now: () => NOW });
  assert.equal(ok, true);
  assert.equal(urls.length, 2);
  assert.match(urls[0], /latitude=18\.79,16\.05&longitude=98\.99,108\.20/);
  assert.equal(data.a.weather?.temperatureC, 25);
  assert.equal(data.b.weather?.temperatureC, 28);
  assert.equal(data.b.air?.europeanAqi, 70);
  assert.equal(data.a.weather?.daily[1].uvIndexMax, null);
});

test('a single city returned as an object is normalised to the same map', async () => {
  const { fetchImpl } = mockApi((kind) => (kind === 'weather' ? weather(25) : air(15)));
  const { data } = await fetchWeather([A], { fetchImpl, now: () => NOW });
  assert.deepEqual(Object.keys(data), ['a']);
  assert.equal(data.a.weather?.temperatureC, 25);
  assert.equal(data.a.air?.europeanAqi, 15);
});

test('requests the documented fields', () => {
  const forecast = new URL(buildOpenMeteoUrl('weather', [A])).searchParams;
  assert.equal(forecast.get('forecast_days'), '7');
  assert.equal(forecast.get('timezone'), 'auto');
  assert.match(forecast.get('daily')!, /precipitation_probability_max,uv_index_max/);
  assert.equal(new URL(buildOpenMeteoUrl('air', [A])).searchParams.get('current'), 'european_aqi,pm2_5');
});

test('caches for 30 minutes, fetches only missing cities, and refreshes on request', async () => {
  let now = NOW;
  const { urls, fetchImpl } = mockApi((kind, n) => Array(n).fill(kind === 'weather' ? weather(25) : air(15)));
  const options = { fetchImpl, now: () => now };
  await fetchWeather([A], options);
  now += WEATHER_CACHE_TTL_MS - 1;
  await fetchWeather([A], options);
  assert.equal(urls.length, 2);

  await fetchWeather([A, B], options);
  assert.equal(urls.length, 4);
  assert.match(urls[2], /latitude=16\.05&/);

  now += 1;
  await fetchWeather([A], options);
  assert.equal(urls.length, 6);
  await fetchWeather([A], { ...options, force: true });
  assert.equal(urls.length, 8);
});

test('views loading at the same time share a request', async () => {
  const { urls, fetchImpl } = mockApi((kind) => (kind === 'weather' ? weather(25) : air(15)));
  const options = { fetchImpl, now: () => NOW };
  const [first, second] = await Promise.all([fetchWeather([A], options), fetchWeather([A], options)]);
  assert.equal(urls.length, 2);
  assert.deepEqual(first, second);
});

test('offline keeps saved readings for a day, then reports them as missing', async () => {
  const online = mockApi((kind) => (kind === 'weather' ? weather(25) : air(15)));
  await fetchWeather([A], { fetchImpl: online.fetchImpl, now: () => NOW });
  const offline = mockApi(() => new TypeError('Failed to fetch'));

  const later = await fetchWeather([A], { fetchImpl: offline.fetchImpl, now: () => NOW + 2 * WEATHER_CACHE_TTL_MS });
  assert.equal(later.ok, false);
  assert.equal(later.data.a.weather?.temperatureC, 25);

  const expired = await fetchWeather([A], { fetchImpl: offline.fetchImpl, now: () => NOW + WEATHER_MAX_STALE_MS });
  assert.deepEqual(expired.data.a, { weather: null, air: null });
});

test('one endpoint failing does not lose the other', async () => {
  const { fetchImpl } = mockApi((kind) => (kind === 'weather' ? weather(25) : new Error('down')));
  const { ok, data } = await fetchWeather([A], { fetchImpl, now: () => NOW });
  assert.equal(ok, false);
  assert.equal(data.a.weather?.temperatureC, 25);
  assert.equal(data.a.air, null);
});

test('a rate limit pauses background refreshes but not an explicit one', async () => {
  let calls = 0;
  let now = NOW;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    return new Response('{}', { status: 429, headers: { 'Retry-After': '120' } });
  };
  const options = { fetchImpl, now: () => now };
  assert.equal((await fetchWeather([A], options)).ok, false);
  assert.equal((await fetchWeather([A], options)).ok, false);
  assert.equal(calls, 2);
  await fetchWeather([A], { ...options, force: true });
  assert.equal(calls, 4);
  now += 120_000;
  await fetchWeather([A], options);
  assert.equal(calls, 6);
});

test('stops waiting at the timeout', async () => {
  const fetchImpl: typeof fetch = (_, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });
  const { ok } = await fetchWeather([A], { fetchImpl, timeoutMs: 10, now: () => NOW });
  assert.equal(ok, false);
});

test('rejects a response with the wrong number of cities, and never turns missing values into zero', async () => {
  const short = mockApi((kind) => [kind === 'weather' ? weather(25) : air(15)]);
  const mismatched = await fetchWeather([A, B], { fetchImpl: short.fetchImpl, now: () => NOW });
  assert.equal(mismatched.ok, false);
  assert.equal(mismatched.data.a.weather, null);

  const empty = mockApi((kind) => (kind === 'weather' ? weather(null) : air(null)));
  const missing = await fetchWeather([A], { fetchImpl: empty.fetchImpl, now: () => NOW });
  assert.deepEqual(missing.data.a, { weather: null, air: null });
});

test('skips cities without coordinates and ignores readings for a previous position', async () => {
  const { urls, fetchImpl } = mockApi((kind) => (kind === 'weather' ? weather(25) : air(15)));
  const none = await fetchWeather([{ id: 'new', lat: 0, lng: 0 }], { fetchImpl, now: () => NOW });
  assert.deepEqual(none, { ok: true, data: {} });
  assert.equal(urls.length, 0);

  await fetchWeather([A], { fetchImpl, now: () => NOW });
  assert.equal(getCachedWeather([{ ...A, lat: 40 }], NOW).a.weather, null);
});

test('survives damaged or full storage', async () => {
  store.set(WEATHER_CACHE_STORAGE_KEY, '{not json');
  assert.equal(getCachedWeather([A], NOW).a.weather, null);
  store.set(WEATHER_CACHE_STORAGE_KEY, '{"a":null}');
  assert.equal(getCachedWeather([A], NOW).a.weather, null);

  quotaFull = true;
  const { fetchImpl } = mockApi((kind) => (kind === 'weather' ? weather(25) : air(15)));
  const { data } = await fetchWeather([A], { fetchImpl, now: () => NOW });
  assert.equal(data.a.weather?.temperatureC, 25);
});

test('sorts by each measure with unknowns last', async () => {
  const { fetchImpl } = mockApi((kind) =>
    kind === 'weather' ? [weather(25, [80, 90]), weather(28, [90, 100])] : [air(50), air(15)]
  );
  const { data } = await fetchWeather([A, B], { fetchImpl, now: () => NOW });
  const items = [{ id: 'missing' }, A, B];
  const order = (sort: Parameters<typeof sortByWeather>[2]) =>
    sortByWeather(items, data, sort, NOW).map((i) => i.id);
  assert.deepEqual(order('warmest'), ['b', 'a', 'missing']);
  assert.deepEqual(order('lowest_rain'), ['a', 'b', 'missing']);
  assert.deepEqual(order('cleanest_air'), ['b', 'a', 'missing']);
});

test('forecast days follow the destination date, not the device date', async () => {
  const { fetchImpl } = mockApi((kind) => (kind === 'weather' ? weather(25) : air(15)));
  const { data } = await fetchWeather([A], { fetchImpl, now: () => NOW });
  const reading = data.a.weather!;
  assert.deepEqual(getUpcomingDays(reading, NOW).map((d) => d.dayLabel), ['Today', 'Fri']);
  // 17:30 UTC is already the 25th in Bangkok
  const evening = Date.parse('2026-12-24T17:30:00Z');
  assert.deepEqual(getUpcomingDays(reading, evening).map((d) => d.dayLabel), ['Today']);
  assert.equal(averageRainProbability(reading, evening), 30);
});

test('labels, units and ages', () => {
  assert.deepEqual(describeWeatherCode(0), { label: 'Clear', icon: Sun });
  assert.deepEqual(describeWeatherCode(63), { label: 'Rain', icon: CloudRain });
  assert.deepEqual(describeWeatherCode(75), { label: 'Snow', icon: Snowflake });
  assert.deepEqual(describeWeatherCode(95), { label: 'Storm', icon: CloudLightning });
  assert.equal(describeWeatherCode(null).label, 'Unknown');
  for (let code = 0; code <= 99; code += 1) assert.notEqual(describeWeatherCode(code).label, 'Unknown');

  assert.deepEqual([20, 40, 60, 80, 101].map((v) => describeEuropeanAqi(v).tone), ['green', 'green', 'amber', 'red', 'red']);
  assert.equal(formatTemperature(-0.4, 'C'), '0°');
  assert.equal(formatTemperature(30, 'F', true), '86°F');
  assert.equal(formatTemperature(null, 'C'), '–');
  assert.equal(formatUpdatedAgo(NOW - 5 * 60_000, NOW), '5 mins ago');
  assert.equal(formatUpdatedAgo(NOW - 60_000, NOW), '1 min ago');
});
