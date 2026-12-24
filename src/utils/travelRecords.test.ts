import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_INITIAL_DESTINATIONS } from '../data/destinations';
import { createInitialAppState } from '../data/seedData';
import { localStorageAdapter, migrateAppState } from '../services/storageAdapter';
import type { DestinationStay, SavedPlace, Trip, VisaStayLog } from '../types/nomad';
import { buildBeenList, documentStatuses } from './beenList';
import { buildLocalCloudSnapshot, reconstructStateFromCloudSnapshot } from './cloudSyncEngine';
import { calculateStayCost, comparableMonthlyPrice, suggestStayDates } from './stayPlanning';
import { travelAdviceUrl } from './travelAdvice';
import { checkVisaLength, visaIssueDetail } from './visaLength';
import { mergeWorldExplorerImport, parseWorldExplorerBackup } from './worldExplorerImport';

const stay = (id: string, country: string, arrivalDate: string, departureDate: string, extra: object = {}) =>
  ({ id, country, city: `${country} city`, destinationId: id, arrivalDate, departureDate, visaStatus: 'not_checked', ...extra }) as DestinationStay;
const trip = (stays: DestinationStay[], extra: object = {}) => ({ id: 't', name: 'Trip', stays, expenses: [], ...extra }) as unknown as Trip;
const country = (name: string, visaFreeDays: number | undefined, countingRule: string) => ({
  ...ALL_INITIAL_DESTINATIONS[0],
  country: name,
  immigration: { ...ALL_INITIAL_DESTINATIONS[0].immigration, visaFreeDays, countingRule },
}) as (typeof ALL_INITIAL_DESTINATIONS)[number];

const records = {
  visitedPlaces: [{ id: 'v1', country: 'Portugal', city: 'Lisbon' }],
  contacts: [{ id: 'c1', name: 'Sam', emoji: '', nationality: '', metCountry: 'Portugal', metCity: '', livesInCountry: '', livesInCity: '', notes: '' }],
  travelDocuments: [{ id: 'd1', type: 'passport' as const, label: 'Passport', expiryDate: '2030-01-01' }],
  packingLists: [{ id: 't', name: 'Trip', items: [] }],
  packingTemplates: [{ id: 'p1', name: 'Beach', items: [] }],
};

test('device-only records survive a sync, never reach the cloud, and are in backups', () => {
  const state = { ...createInitialAppState(), ...records };
  const { snapshot } = buildLocalCloudSnapshot(state);
  assert.doesNotMatch(JSON.stringify(snapshot), /Lisbon|"Sam"|2030-01-01/);
  const synced = reconstructStateFromCloudSnapshot(snapshot, state);
  const restored = migrateAppState(JSON.parse(localStorageAdapter.exportJSON(state)));
  for (const key of Object.keys(records) as (keyof typeof records)[]) {
    assert.deepEqual(synced[key], records[key]);
    assert.deepEqual(restored[key], records[key]);
  }
});

test('planners saved before these lists existed load with empty ones', () => {
  const { visitedPlaces: _, contacts: __, ...old } = createInitialAppState();
  const state = migrateAppState({ ...old, packingLists: 'broken' });
  assert.deepEqual([state.visitedPlaces, state.contacts, state.packingLists], [[], [], []]);
});

test('visa check counts both end days and joins back-to-back stays', () => {
  const dests = [country('Aland', 30, 'per_entry')];
  const days = (...stays: DestinationStay[]) => checkVisaLength(stays, dests).map((i) => [i.stayId, i.days]);
  assert.deepEqual(days(stay('a', 'Aland', '2027-01-01', '2027-01-30')), []);
  assert.deepEqual(days(stay('a', 'Aland', '2027-01-01', '2027-01-31')), [['a', 31]]);
  assert.deepEqual(days(stay('b', 'Aland', '2027-01-20', '2027-02-10'), stay('a', 'Aland', '2027-01-01', '2027-01-20')), [['b', 41]]);
  assert.deepEqual(days(stay('a', 'Aland', '2027-01-01', '2027-01-20'), stay('b', 'Aland', '2027-02-10', '2027-03-01')), []);
  assert.deepEqual(days(stay('a', 'Aland', '2027-01-01', '2027-06-01', { visaStatus: 'approved' })), []);
  assert.deepEqual(days(stay('a', 'Aland', '2027-02-01', '2027-01-01')), []);
  assert.deepEqual(days(stay('a', 'Elsewhere', '2027-01-01', '2027-12-01')), []);
});

test('visa check uses past stays for rolling and yearly limits, and unknown limits are not guessed', () => {
  const log = { id: 'l', country: 'Aland', entryDate: '2027-01-01', exitDate: '2027-01-31' } as VisaStayLog;
  const visit = stay('a', 'Aland', '2027-03-01', '2027-03-31');
  const run = (days: number | undefined, rule: string, s = visit) => checkVisaLength([s], [country('Aland', days, rule)], [log]).map((i) => i.days);
  assert.deepEqual(run(60, 'rolling_180'), [62]);
  assert.deepEqual(run(62, 'rolling_180'), []);
  assert.deepEqual(run(40, 'rolling_180', stay('a', 'Aland', '2027-09-01', '2027-09-30')), []);
  assert.deepEqual(run(60, 'calendar_year'), [62]);
  assert.deepEqual(run(undefined, 'per_entry'), []);
  const [issue] = checkVisaLength([visit], [country('Aland', 0, 'per_entry')]);
  assert.match(visaIssueDetail(issue), /check the official rules/);
});

test('been list joins manual entries with started real trips', () => {
  const list = buildBeenList(
    [{ id: 'v1', country: 'Portugal', city: '' }, { id: 'v2', country: 'Portugal', city: 'Lisbon', year: 2019 }],
    [
      trip([stay('1', 'Japan', '2026-01-01', '2026-02-01'), stay('2', 'Peru', '2099-01-01', '2099-02-01')]),
      trip([stay('3', 'Chile', '2020-01-01', '2020-02-01')], { isDemonstration: true }),
    ],
    '2026-06-01'
  );
  assert.deepEqual(list.map((c) => [c.name, c.cities.map((x) => x.name), c.recordId, c.fromTrip]), [
    ['Japan', ['Japan city'], null, true],
    ['Portugal', ['Lisbon'], 'v1', false],
  ]);
});

test('documents warn by type and when a trip outlasts them', () => {
  const doc = (type: string, expiryDate: string) => ({ id: type + expiryDate, type, label: '', expiryDate }) as never;
  const levels = (d: never, trips: Trip[] = []) => documentStatuses([d], trips, '2027-01-01')[0].level;
  assert.equal(levels(doc('passport', '2027-05-01')), 'critical');
  assert.equal(levels(doc('insurance', '2027-05-01')), 'ok');
  assert.equal(levels(doc('visa', '2026-12-31')), 'expired');
  assert.equal(levels(doc('insurance', '2027-05-01'), [trip([stay('a', 'Japan', '2027-04-01', '2027-06-01')])]), 'critical');
});

test('stay cost includes fees, and prices compare on the same basis', () => {
  const place = (price: number | undefined, pricingFrequency: string, extra: object = {}) =>
    ({ price, pricingFrequency, priceCurrency: 'GBP', ...extra }) as SavedPlace;
  const fees = { accommodationDetails: { accommodationType: 'hotel', cleaningFee: 20, taxesFee: 5, deposit: 100 } };
  assert.deepEqual(calculateStayCost(place(30, 'night', fees), 10), { total: 325, fees: 25, deposit: 100, currency: 'GBP' });
  assert.equal(calculateStayCost(place(450, 'month'), 15)!.total, 225);
  assert.equal(calculateStayCost(place(300, 'one_off'), 15)!.total, 300);
  assert.equal(calculateStayCost(place(30, 'unknown'), 10), null);
  assert.equal(calculateStayCost(place(undefined, 'night'), 10), null);
  const { exchangeRates } = createInitialAppState();
  assert.ok(comparableMonthlyPrice(place(30, 'night'), 'GBP', exchangeRates)! > comparableMonthlyPrice(place(450, 'month'), 'GBP', exchangeRates)!);
  assert.equal(comparableMonthlyPrice(place(30, 'one_off'), 'GBP', exchangeRates), undefined);
  assert.deepEqual(suggestStayDates(trip([stay('a', 'Japan', '2027-01-01', '2027-02-01')]), '2027-01-10'), { arrival: '2027-02-01', departure: '2027-03-03' });
});

test('travel advice links', () => {
  assert.equal(travelAdviceUrl('Thailand'), 'https://www.gov.uk/foreign-travel-advice/thailand');
  assert.equal(travelAdviceUrl('Myanmar (Burma)'), 'https://www.gov.uk/foreign-travel-advice/myanmar');
  assert.equal(travelAdviceUrl('United Kingdom'), null);
  assert.equal(travelAdviceUrl('Atlantis'), 'https://www.gov.uk/foreign-travel-advice');
});

test('imports a World Explorer backup once', () => {
  const backup = JSON.stringify({
    app: 'world-explorer',
    we_countries: { THA: 'visited', JPN: 'want', FRA: 'none' },
    we_cities: [{ name: 'Porto', countryCode: 'PRT', countryName: 'Portugal', status: 'visited' }, { name: 'Lima', countryCode: 'PER', status: 'want' }],
    we_people: [{ id: 'x', name: ' Ana ', countryCode: 'THA', countryName: 'Thailand', city: 'Pai', nationality: 'Portugal', emoji: '🙂', photoUri: 'file:///x' }, { name: '' }],
    we_trips: [
      { startDate: '2024-01-01', endDate: '2024-02-01', places: [
        { type: 'city', label: 'Porto', countryCode: 'PRT', countryName: 'Portugal' },
        { type: 'country', label: 'France', countryCode: 'FRA', countryName: 'France' }] },
      { startDate: '2099-01-01', places: [{ type: 'city', label: 'Oslo', countryCode: 'NOR', countryName: 'Norway' }] },
    ],
    we_packing_sublists: [{ name: 'Camera', items: [{ label: 'Lens' }] }],
  });
  const parsed = parseWorldExplorerBackup(backup, '2026-01-01');
  assert.deepEqual(parsed.visited.map((v) => [v.country, v.city, v.year]), [['Thailand', '', undefined], ['Portugal', 'Porto', 2024]]);
  assert.deepEqual(parsed.wanted, ['Japan']);
  assert.deepEqual(parsed.contacts.map((c) => [c.name, c.metCountry, c.metCity, 'photoUri' in c]), [['Ana', 'Thailand', 'Pai', false]]);
  const first = mergeWorldExplorerImport({ visitedPlaces: [], contacts: [], packingTemplates: [] }, parsed);
  const second = mergeWorldExplorerImport(first, parseWorldExplorerBackup(backup, '2026-01-01'));
  assert.deepEqual([second.visitedPlaces, second.contacts, second.packingTemplates], [[], [], []]);
  assert.throws(() => parseWorldExplorerBackup('{"a":1}', '2026-01-01'), /not a World Explorer/);
});

test('restoring a backup made before these lists existed keeps them', () => {
  const store = new Map<string, string>();
  (globalThis as Record<string, unknown>).window = {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
  };
  try {
    localStorageAdapter.save({ ...createInitialAppState(), ...records });
    const { contacts: _, visitedPlaces: __, ...old } = createInitialAppState();
    const restored = localStorageAdapter.importJSON(JSON.stringify(old));
    assert.deepEqual([restored.contacts, restored.visitedPlaces], [records.contacts, records.visitedPlaces]);
    assert.deepEqual(restored.packingLists, []);
  } finally {
    delete (globalThis as Record<string, unknown>).window;
  }
});
