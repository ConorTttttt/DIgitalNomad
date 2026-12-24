import test from 'node:test';
import assert from 'node:assert/strict';
import { searchPlaces } from './geocodingService';

const hoiAn = {
  id: 1580541, name: 'Hoi An', latitude: 15.87944, longitude: 108.335, country_code: 'VN',
  timezone: 'Asia/Ho_Chi_Minh', admin1: 'Da Nang', country: 'Vietnam',
};
const reply = (body: unknown, status = 200): typeof fetch => async () => new Response(JSON.stringify(body), { status });

test('returns matches in the chosen country and drops malformed ones', async () => {
  let url = '';
  const fetchImpl: typeof fetch = async (input) => {
    url = String(input);
    return new Response(JSON.stringify({
      results: [hoiAn, { ...hoiAn, country_code: 'US' }, { ...hoiAn, latitude: 'x' }, { ...hoiAn, id: 2, timezone: 'Nope/Zone' }],
    }));
  };
  const matches = await searchPlaces(' Hoi An ', 'VN', { fetchImpl });
  const params = new URL(url).searchParams;
  assert.equal(params.get('name'), 'Hoi An');
  assert.equal(params.get('countryCode'), 'VN');
  assert.deepEqual(matches[0], {
    id: '1580541', name: 'Hoi An', region: 'Da Nang, Vietnam', lat: 15.87944, lng: 108.335, timeZone: 'Asia/Ho_Chi_Minh',
  });
  assert.deepEqual(matches.map((m) => m.timeZone), ['Asia/Ho_Chi_Minh', null]);
});

test('no match is empty, while a failed search throws', async () => {
  assert.deepEqual(await searchPlaces('Zzz', 'VN', { fetchImpl: reply({ generationtime_ms: 1 }) }), []);
  await assert.rejects(searchPlaces('Hoi An', 'VN', { fetchImpl: reply({}, 429) }), /429/);
});
