import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { averageByMonth, climateFlags, clearClimateCache, fetchClimate } from './climateService';

const store = new Map<string, string>();
(globalThis as Record<string, unknown>).window = {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
};
beforeEach(() => store.clear());

const days = [2024, 2025].flatMap((y) => Array.from({ length: 12 }, (_, m) => [1, 2].map((d) => `${y}-${String(m + 1).padStart(2, '0')}-0${d}`)).flat());
const payload = {
  daily: {
    time: days,
    temperature_2m_max: days.map((_, i) => 30 + (i % 2) * 2),
    temperature_2m_min: days.map(() => 20),
    precipitation_sum: days.map(() => 10),
  },
};
const now = new Date('2026-05-01T00:00:00Z');
const location = { id: 'x', lat: 1, lng: 2 };

test('temperatures are daily averages and rain is a monthly total', () => {
  assert.deepEqual(averageByMonth(payload)![0], { month: 1, highC: 31, lowC: 20, rainMm: 20 });
  assert.equal(averageByMonth({ daily: { ...payload.daily, precipitation_sum: days.map(() => null) } }), null);
  assert.equal(averageByMonth({}), null);
  assert.deepEqual(climateFlags({ month: 1, highC: 36, lowC: 25, rainMm: 250 }), ['Very hot', 'Very wet']);
});

test('fetches complete years once, refetches when the city moves, and survives failure', async () => {
  const urls: string[] = [];
  const ok = (async (url: string) => (urls.push(url), new Response(JSON.stringify(payload)))) as unknown as typeof fetch;
  const fail = (async () => new Response('', { status: 500 })) as unknown as typeof fetch;
  assert.equal(await fetchClimate(location, { fetchImpl: fail, now }), null);
  const first = await fetchClimate(location, { fetchImpl: ok, now });
  assert.match(urls[0], /start_date=2021-01-01&end_date=2025-12-31/);
  assert.deepEqual(await fetchClimate(location, { fetchImpl: ok, now }), first);
  assert.equal(urls.length, 1);
  await fetchClimate({ ...location, lat: 5 }, { fetchImpl: ok, now });
  assert.equal(urls.length, 2);
  assert.equal((await fetchClimate({ ...location, lat: 5 }, { fetchImpl: fail, now: new Date('2027-05-01') }))!.toYear, 2025);
  clearClimateCache();
  assert.equal(store.size, 0);
});
