import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_INITIAL_DESTINATIONS } from '../data/destinations';
import { createInitialAppState } from '../data/seedData';
import { buildCountries, countryCode, countryLowestCost, countrySeason, countryId, countryImmigration, createDestination, countryCurrencies } from './countries';
import { formatExchangeAmount, getExchangeRate } from './budgetEngine';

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

test('country currencies cover dual use and flag unsupported ones', () => {
  const at = (id: string, ...codes: string[]) =>
    countryCurrencies({ id, cities: codes.map((localCurrency) => ({ localCurrency })) as never });
  assert.deepEqual(at('country-thailand', 'THB', 'THB'), { currencies: ['THB'], unsupported: null });
  assert.deepEqual(at('country-cambodia', 'USD').currencies, ['USD', 'KHR']);
  assert.match(at(countryId('Bolivia'), 'USD').unsupported!, /BOB/);
});

test('exchange rates are never assumed, and small amounts stay readable', () => {
  const rates = { ratesFromGBP: { GBP: 1, THB: 50, VND: 32000 } } as never;
  assert.equal(getExchangeRate('GBP', 'THB', rates), 50);
  assert.equal(getExchangeRate('THB', 'GBP', rates), 0.02);
  assert.equal(getExchangeRate('GBP', 'USD', rates), null);
  assert.equal(formatExchangeAmount(32000, 'VND'), '₫32,000');
  assert.equal(formatExchangeAmount(1 / 32000, 'GBP'), '£0.000031');
  assert.equal(formatExchangeAmount(0, 'GBP'), '£0');
});

test('cities keep a chosen map location, and countries resolve to ISO codes', () => {
  const base = { country: 'Vietnam', timeZone: 'Asia/Ho_Chi_Minh', localCurrency: 'VND' as const };
  const located = createDestination({ ...base, city: 'Tam Ky', lat: 15.57, lng: 108.47 }, ALL_INITIAL_DESTINATIONS);
  assert.deepEqual([located.lat, located.lng], [15.57, 108.47]);
  const unlocated = createDestination({ ...base, city: 'Tam Ky' }, ALL_INITIAL_DESTINATIONS);
  assert.deepEqual([unlocated.lat, unlocated.lng], [0, 0]);
  for (const { country } of ALL_INITIAL_DESTINATIONS) assert.match(countryCode(country) ?? country, /^[A-Z]{2}$/);
  assert.equal(countryCode('Atlantis'), undefined);
});

test('a country season never hides a poor city, and ignores unresearched ones', () => {
  const season = (...statuses: string[]) =>
    countrySeason(statuses.map((status) => ({ monthlyClimate: [{ month: 3, status }] })) as never, 3);
  assert.equal(season('recommended', 'unknown'), 'recommended');
  assert.equal(season('recommended', 'good'), 'good');
  assert.equal(season('recommended', 'less_favourable'), 'varies');
  assert.equal(season('less_favourable'), 'less_favourable');
  assert.equal(season('unknown'), 'unknown');
  assert.equal(season(), 'unknown');
});

test('country cost and visa stay come from researched cities', () => {
  const state = createInitialAppState();
  const inCountry = (name: string) => ALL_INITIAL_DESTINATIONS.filter((d) => d.country === name);
  const thailand = countryLowestCost(inCountry('Thailand'), 'GBP', state.exchangeRates)!;
  assert.ok(thailand.monthly > 0 && inCountry('Thailand').some((d) => d.city === thailand.city));
  assert.equal(countryLowestCost(inCountry('Laos'), 'GBP', state.exchangeRates), null);
  assert.equal(countryImmigration(inCountry('Vietnam'))!.immigration.visaFreeDays, 45);
});
