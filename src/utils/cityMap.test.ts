import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SavedPlace } from '../types/nomad';
import { summariseCityMap, visitFrequency } from './cityMap';

// 0.01° of latitude is about 1.1 km, or a 17-minute walk
const place = (id: string, category: SavedPlace['category'], lat?: number, extra: Partial<SavedPlace> = {}) =>
  ({ id, name: id, category, lat, lng: lat === undefined ? undefined : 100, status: 'interested', source: 'User entry', ...extra }) as SavedPlace;

test('ranks places to stay by daily places before occasional ones', () => {
  const { stays } = summariseCityMap([
    place('by-temple', 'hostel', 10.05),
    place('by-gym', 'hotel', 10),
    place('gym', 'gym', 10.001),
    place('temple', 'tourist_attraction', 10.051),
  ]);
  assert.deepEqual(stays.map((s) => s.stay.id), ['by-gym', 'by-temple']);
  assert.ok(stays[0].score! > 90 && stays[1].score! < 10);
  assert.deepEqual(stays[0].needs.map((n) => n.place.id), ['gym', 'temple']);
});

test('only the nearest of several gyms counts, but every sight does', () => {
  const [{ needs, score }] = summariseCityMap([
    place('hotel', 'hotel', 10),
    place('far-gym', 'gym', 10.2),
    place('near-gym', 'gym', 10.001),
    place('a', 'tourist_attraction', 10.001),
    place('b', 'tourist_attraction', 10.002),
  ]).stays;
  assert.deepEqual(needs.map((n) => n.place.id), ['near-gym', 'a', 'b']);
  assert.equal(score, 100);
});

test('unpinned, rejected and ignored places are never scored', () => {
  const { stays, unpinned, spots } = summariseCityMap([
    place('hotel', 'hotel', 10),
    place('no-pin-hotel', 'hotel'),
    place('no-pin-gym', 'gym'),
    place('google-gym', 'gym', 10, { coordinatesOrigin: 'google_places_api' }),
    place('rejected', 'gym', 10, { status: 'rejected' }),
    place('ignored', 'cafe', 10, { visitFrequency: 'ignore' }),
  ]);
  assert.deepEqual(stays.map((s) => [s.stay.id, s.score]), [['hotel', null]]);
  assert.deepEqual(unpinned.map((p) => p.id), ['no-pin-hotel', 'no-pin-gym', 'google-gym']);
  assert.deepEqual(spots.map((p) => p.id), ['no-pin-gym', 'google-gym', 'ignored']);
});

test('the chosen frequency overrides the category default', () => {
  assert.equal(visitFrequency({ category: 'beach' }), 'weekly');
  assert.equal(visitFrequency({ category: 'beach', visitFrequency: 'daily' }), 'daily');
});
