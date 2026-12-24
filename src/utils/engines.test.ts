import test from 'node:test';
import assert from 'node:assert/strict';
import { convertWorkingHours, checkCoworkingCompatibility } from './timezoneEngine';
import {
  DEFAULT_DEMO_EXCHANGE_RATES,
  convertCurrency,
  calculateDestinationBudget,
  calculateLifestylePlanMonthlyTotal,
} from './budgetEngine';
import { evaluateDestinationMatch } from './destinationScoring';
import {
  parseExternalLink,
  parseKMLString,
  parseGeoJSONString,
  parseCSVPlacesString,
  haversineDistanceKm,
} from './linkParser';
import { validateTripAdvisories, evaluateVisaDayTracker } from './tripValidator';
import { ALL_INITIAL_DESTINATIONS } from '../data/destinations';
import { createInitialAppState } from '../data/seedData';

test('Working-hours engine converts UK 09:00-17:00 to Nepal (UTC+5:45) accurately for GMT and BST', () => {
  // Winter GMT (January 15)
  const gmt = convertWorkingHours({
    employerTimeZone: 'Europe/London',
    destinationTimeZone: 'Asia/Kathmandu',
    workStart: '09:00',
    workEnd: '17:00',
    dateISO: '2026-01-15',
  });
  assert.equal(gmt.localStart, '14:45');
  assert.equal(gmt.localEnd, '22:45');
  assert.equal(gmt.destinationOffsetLabel, 'UTC+5:45');
  assert.equal(gmt.employerDSTActive, false);

  // Summer BST (July 15)
  const bst = convertWorkingHours({
    employerTimeZone: 'Europe/London',
    destinationTimeZone: 'Asia/Kathmandu',
    workStart: '09:00',
    workEnd: '17:00',
    dateISO: '2026-07-15',
  });
  assert.equal(bst.localStart, '13:45');
  assert.equal(bst.localEnd, '21:45');
  assert.equal(bst.employerDSTActive, true);
});

test('Working-hours engine handles Sri Lanka (UTC+5:30), Thailand (UTC+7), and Japan overnight (UTC+9)', () => {
  const sriLanka = convertWorkingHours({
    employerTimeZone: 'Europe/London',
    destinationTimeZone: 'Asia/Colombo',
    workStart: '09:00',
    workEnd: '17:00',
    dateISO: '2026-01-15',
  });
  assert.equal(sriLanka.localStart, '14:30');
  assert.equal(sriLanka.localEnd, '22:30');
  assert.equal(sriLanka.destinationOffsetLabel, 'UTC+5:30');

  const thailand = convertWorkingHours({
    employerTimeZone: 'Europe/London',
    destinationTimeZone: 'Asia/Bangkok',
    workStart: '09:00',
    workEnd: '17:00',
    dateISO: '2026-07-15',
  });
  assert.equal(thailand.localStart, '15:00');
  assert.equal(thailand.localEnd, '23:00');
  assert.equal(thailand.compatibleWithMaxFinish, true);

  const japan = convertWorkingHours({
    employerTimeZone: 'Europe/London',
    destinationTimeZone: 'Asia/Tokyo',
    workStart: '09:00',
    workEnd: '17:00',
    dateISO: '2026-01-15',
  });
  assert.equal(japan.localStart, '18:00');
  assert.equal(japan.localEnd, '02:00');
  assert.equal(japan.crossesMidnight, true);
  assert.equal(japan.compatibleWithMaxFinish, false);

  const cwLimited = checkCoworkingCompatibility(japan, 9, 21, false);
  assert.equal(cwLimited.status, 'incompatible');
  const cw24 = checkCoworkingCompatibility(japan, 0, 24, true);
  assert.equal(cw24.status, 'compatible');
});

test('Budget engine prevents double counting when accommodation includes coworking/gym and converts currencies', () => {
  const state = createInitialAppState();
  const coliving = state.savedPlaces.find((p) => p.id === 'place-cm-coliv-1')!;
  const coworking = state.savedPlaces.find((p) => p.id === 'place-cm-cw-1')!;

  const summary = calculateDestinationBudget({
    assumptions: {
      accommodation: 480,
      food: 220,
      groceries: 100,
      coworking: 80,
      gym: 30,
      localTransport: 40,
      mobileData: 12,
      utilities: 40,
      laundry: 15,
      entertainment: 80,
      travelInsurance: 55,
      visaFees: 0,
      flights: 300,
      emergencyContingencyPct: 10,
    },
    stayDays: 30,
    currency: 'GBP',
    rates: DEFAULT_DEMO_EXCHANGE_RATES,
    selectedAccommodation: coliving,
    selectedCoworking: coworking,
  });

  // Coworking should be 0 because Alt_ChiangMai coliving includes coworking
  const cwRow = summary.breakdown.find((b) => b.label === 'Coworking')!;
  assert.equal(cwRow.monthlyAmount, 0);
  assert.equal(cwRow.includedInAccommodation, true);
  assert.equal(summary.avoidedDoubleCountingItems.length, 1);

  // Plan A (£832) vs Plan B (£927)
  const planA = state.lifestylePlans.find((p) => p.id === 'plan-cm-a')!;
  const planB = state.lifestylePlans.find((p) => p.id === 'plan-cm-b')!;
  assert.equal(calculateLifestylePlanMonthlyTotal(planA, 'GBP', DEFAULT_DEMO_EXCHANGE_RATES).total, 832);
  assert.equal(calculateLifestylePlanMonthlyTotal(planB, 'GBP', DEFAULT_DEMO_EXCHANGE_RATES).total, 927);

  // Currency conversion THB -> GBP
  const gbpFromThb = convertCurrency(4450, 'THB', 'GBP', DEFAULT_DEMO_EXCHANGE_RATES);
  assert.equal(Math.round(gbpFromThb), 100);
});

test('Destination database excludes Myanmar, Venezuela, Falkland Islands and separates Exploratory', () => {
  const countries = new Set(ALL_INITIAL_DESTINATIONS.map((d) => d.country));
  assert.equal(countries.has('Myanmar'), false);
  assert.equal(countries.has('Venezuela'), false);
  assert.equal(countries.has('Falkland Islands'), false);
  assert.equal(countries.has('Thailand'), true);
  assert.equal(countries.has('Colombia'), true);

  const exploratory = ALL_INITIAL_DESTINATIONS.filter((d) => d.continent === 'Exploratory');
  assert.equal(exploratory.length, 3);
});

test('Destination scoring never overrides unresolved immigration or unknown data', () => {
  const state = createInitialAppState();
  const daNang = ALL_INITIAL_DESTINATIONS.find((d) => d.id === 'da-nang')!;
  // Da Nang has remoteWorkingPermission: 'unclear', so score must be capped at <= 59
  const res = evaluateDestinationMatch(daNang, state.preferences, DEFAULT_DEMO_EXCHANGE_RATES, 3);
  assert.equal(res.cappedByRisk, true);
  assert.ok(res.score !== null && res.score <= 59);

  // Exploratory city with unknown fields should return null score (Insufficient data)
  const paramaribo = ALL_INITIAL_DESTINATIONS.find((d) => d.id === 'paramaribo')!;
  const expRes = evaluateDestinationMatch(paramaribo, state.preferences, DEFAULT_DEMO_EXCHANGE_RATES, 3);
  assert.equal(expRes.score, null);
  assert.equal(expRes.statusLabel, 'Insufficient data');
});

test('Link parser, KML/CSV/GeoJSON importers, and trip advisory warnings work reliably', () => {
  const parsed = parseExternalLink('https://www.booking.com/hotel/th/chiang-mai-nimman-loft.en-gb.html');
  assert.equal(parsed.valid, true);
  assert.equal(parsed.platform, 'Booking.com');
  assert.equal(parsed.suggestedCategory, 'apartment');
  assert.equal(parsed.suggestedCity, 'Chiang Mai');

  const unsafe = parseExternalLink('javascript:alert(1)');
  assert.equal(unsafe.valid, false);

  const kml = `<kml><Document><Placemark><name>Test Nimman Gym</name><description>Chiang Mai gym</description><Point><coordinates>98.9679,18.8002,0</coordinates></Point></Placemark></Document></kml>`;
  const kmlPts = parseKMLString(kml, []);
  assert.equal(kmlPts.length, 1);
  assert.equal(kmlPts[0].category, 'gym');
  assert.equal(kmlPts[0].city, 'Chiang Mai');

  const csv = `name,city,country,category,lat,lng\nBlue Cafe,Da Nang,Vietnam,cafe,16.05,108.24`;
  const csvPts = parseCSVPlacesString(csv, []);
  assert.equal(csvPts.length, 1);
  assert.equal(csvPts[0].city, 'Da Nang');

  const geo = JSON.stringify({
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: { name: 'Sunset Beach', city: 'Da Nang' }, geometry: { type: 'Point', coordinates: [108.24, 16.05] } }],
  });
  const geoPts = parseGeoJSONString(geo, []);
  assert.equal(geoPts.length, 1);
  assert.ok(haversineDistanceKm(18.7968, 98.9675, 18.7985, 98.9693) < 0.5);

  const state = createInitialAppState();
  const warnings = validateTripAdvisories({
    trip: state.trips[0],
    destinations: ALL_INITIAL_DESTINATIONS,
    savedPlaces: state.savedPlaces,
    lifestylePlans: state.lifestylePlans,
    prefs: state.preferences,
    rates: DEFAULT_DEMO_EXCHANGE_RATES,
  });
  // Da Nang stay has visaStatus: 'not_checked' and transportBooked: false
  assert.ok(warnings.some((w) => w.category === 'visa'));
  assert.ok(warnings.some((w) => w.category === 'transport'));

  const visaProgress = evaluateVisaDayTracker(state.visaLogs, '2027-02-04');
  const th = visaProgress.find((v) => v.country === 'Thailand')!;
  assert.equal(th.daysUsed, 31);
  assert.equal(th.daysRemaining, 29);
});
