import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_INITIAL_DESTINATIONS } from '../data/destinations';
import { createInitialAppState } from '../data/seedData';
import { buildCountries, countryId, countryImmigration, createDestination } from './countries';

test('countries group cities, places and notes, including countries with nothing yet', () => {
  const state = createInitialAppState();
  state.destinationNotes[countryId('Türkiye')] = 'Try the coast';
  const countries = buildCountries(state, ALL_INITIAL_DESTINATIONS);
  const thailand = countries.find((c) => c.name === 'Thailand')!;
  assert.equal(thailand.cities.length, ALL_INITIAL_DESTINATIONS.filter((d) => d.country === 'Thailand').length);
  assert.ok(thailand.places.length > 0);
  assert.equal(countries.find((c) => c.id === 'country-turkiye')?.notes, 'Try the coast');
  assert.equal(countries.find((c) => c.name === 'Portugal')?.cities.length, 0);
  // Every built-in country name matches the world list, so none appears twice.
  assert.equal(countries.length, buildCountries(state, []).length);
  assert.equal(new Set(countries.map((c) => c.id)).size, countries.length);
});

test('a new city starts unresearched, taking only visa rules from its country', () => {
  const base = { timeZone: 'Asia/Bangkok', localCurrency: 'THB' as const };
  const krabi = createDestination({ ...base, city: ' Krabi ', country: 'thailand' }, ALL_INITIAL_DESTINATIONS);
  assert.equal(krabi.city, 'Krabi');
  assert.equal(krabi.country, 'Thailand');
  assert.equal(krabi.dataStatus, 'awaiting_research');
  assert.equal(krabi.costEstimate, undefined);
  assert.equal(krabi.touristSafety, 'unknown');
  const thai = ALL_INITIAL_DESTINATIONS.filter((d) => d.country === 'Thailand');
  assert.deepEqual(krabi.immigration, countryImmigration(thai)!.immigration);

  const lisbon = createDestination({ ...base, city: 'Lisbon', country: 'Portugal' }, ALL_INITIAL_DESTINATIONS);
  assert.equal(lisbon.immigration.confidence, 'awaiting_research');
  assert.throws(() => createDestination({ ...base, city: 'bangkok', country: 'Thailand' }, ALL_INITIAL_DESTINATIONS), /already/);
});

test('cities only conflict when recorded visa details differ', () => {
  const [bangkok] = ALL_INITIAL_DESTINATIONS.filter((d) => d.city === 'Bangkok');
  const withDays = (visaFreeDays?: number) => ({ ...bangkok, immigration: { ...bangkok.immigration, visaFreeDays } });
  assert.equal(countryImmigration([withDays(60), withDays(undefined)])!.conflicting, false);
  assert.equal(countryImmigration([withDays(60), withDays(30)])!.conflicting, true);
});
