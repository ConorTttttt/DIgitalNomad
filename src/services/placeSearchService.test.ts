import test from 'node:test';
import assert from 'node:assert/strict';
import type { SavedPlace } from '../types/nomad';
import { categoryFromOsmTag, findSavedMatch, pinSavedPlace, searchCityPlaces, type OsmPlace } from './placeSearchService';

const chiangMai = { city: 'Chiang Mai', country: 'Thailand', lat: 18.79, lng: 98.98 };
const feature = (properties: object, coordinates: unknown = [98.97, 18.8]) => ({ properties, geometry: { coordinates } });
const cafe = { name: 'Graph Cafe', osm_key: 'amenity', osm_value: 'cafe', osm_type: 'N', osm_id: 5, street: 'Moon Muang', housenumber: '25', district: 'Si Phum', city: 'Chiang Mai' };
const reply = (body: unknown, status = 200, seen: string[] = []): typeof fetch => async (input) => {
  seen.push(String(input));
  return new Response(JSON.stringify(body), { status });
};

test('searches around the city and drops streets, areas and malformed results', async () => {
  const seen: string[] = [];
  const results = await searchCityPlaces(' graph ', chiangMai, {
    fetchImpl: reply({ features: [
      feature(cafe),
      feature({ ...cafe, osm_key: 'highway', osm_value: 'residential' }),
      feature({ ...cafe, osm_key: 'boundary', osm_value: 'administrative' }),
      feature({ ...cafe, name: undefined }),
      feature(cafe, ['x', 1]),
      feature(cafe, [98, 95]),
      null,
    ] }, 200, seen),
  });
  assert.deepEqual(results, [{
    id: 'N5', name: 'Graph Cafe', category: 'cafe', neighbourhood: 'Si Phum',
    address: '25 Moon Muang, Si Phum, Chiang Mai', lat: 18.8, lng: 98.97,
  }]);
  const params = new URL(seen[0]).searchParams;
  assert.equal(params.get('q'), 'graph');
  const [west, south, east, north] = params.get('bbox')!.split(',').map(Number);
  assert.ok(west < 98.98 && east > 98.98 && south < 18.79 && north > 18.79);
});

test('a city without a map location is searched by name and country', async () => {
  const seen: string[] = [];
  await searchCityPlaces('gym', { ...chiangMai, lat: 0, lng: 0 }, { fetchImpl: reply({ features: [] }, 200, seen) });
  const params = new URL(seen[0]).searchParams;
  assert.equal(params.get('q'), 'gym Chiang Mai');
  assert.equal(params.get('countrycode'), 'TH');
  assert.equal(params.has('bbox'), false);
});

test('no match is empty, while a failed search throws', async () => {
  assert.deepEqual(await searchCityPlaces('zzz', chiangMai, { fetchImpl: reply({ features: [] }) }), []);
  await assert.rejects(searchCityPlaces('zzz', chiangMai, { fetchImpl: reply({}, 429) }), /429/);
  await assert.rejects(searchCityPlaces('zzz', chiangMai, { fetchImpl: reply({}) }), /Unexpected/);
});

test('categories come from the map tag, then the name', () => {
  assert.equal(categoryFromOsmTag('tourism', 'hostel', 'Stamps'), 'hostel');
  assert.equal(categoryFromOsmTag('leisure', 'sports_centre', 'Go Gym'), 'gym');
  assert.equal(categoryFromOsmTag('tourism', 'museum', 'MAIIAM'), 'tourist_attraction');
  assert.equal(categoryFromOsmTag('shop', 'books', 'The Lost Book Shop'), 'custom');
});

test('matches a saved place but not another branch, and pinning keeps user details', () => {
  const result: OsmPlace = { id: 'N1', name: 'Graph Cafe', category: 'cafe', address: 'New St', lat: 18.8, lng: 98.97 };
  const saved = (extra: object) => ({ id: 'p', name: 'graph cafe', source: 'User entry', notes: 'Good', ...extra }) as SavedPlace;
  assert.ok(findSavedMatch(result, [saved({ lat: 18.8, lng: 98.9701 })]));
  assert.ok(findSavedMatch(result, [saved({})]));
  assert.equal(findSavedMatch(result, [saved({ lat: 18.85, lng: 98.97 })]), undefined);
  const pinned = pinSavedPlace(saved({ address: 'My address' }), result);
  assert.deepEqual(
    [pinned.id, pinned.name, pinned.notes, pinned.address, pinned.lat, pinned.coordinatesOrigin],
    ['p', 'graph cafe', 'Good', 'My address', 18.8, 'osm_pin']
  );
});
