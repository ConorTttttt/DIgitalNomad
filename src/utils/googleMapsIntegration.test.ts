import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import type { PlaceCollection, SavedPlace } from '../types/nomad';
import { buildGoogleMapsPlaceUrl } from '../services/accommodationProviders';
import {
  buildGoogleMapsShortlistExport,
  canPlotPlaceOnOpenStreetMap,
  exportPlacesToEnhancedCSV,
  exportPlacesToEnhancedKML,
  extractLocationFromAddressComponents,
  isValidGooglePlaceId,
  mapGooglePlaceTypesToCategory,
  MAX_GOOGLE_MAPS_SHORTLIST_PLACE_IDS,
  neutralizeCsvCell,
  parseEnhancedKMLString,
  parseGoogleTakeoutCsv,
  parseGoogleTakeoutSavedJson,
  parseGoogleTakeoutZip,
  parseWebShareTargetParams,
} from './googleMapsIntegration';
import {
  DailyRequestBudget,
  SlidingWindowRateLimiter,
  verifyProxyRequestAuth,
} from './proxyGuard';
import { migrateAppState } from '../services/storageAdapter';

const nowIso = '2026-03-01T00:00:00.000Z';

function makePlace(overrides: Partial<SavedPlace>): SavedPlace {
  return {
    id: overrides.id || 'place-1',
    name: overrides.name || 'Punspace Nimman',
    category: overrides.category || 'coworking',
    country: overrides.country || 'Thailand',
    city: overrides.city || 'Chiang Mai',
    providerLinks: overrides.providerLinks || [],
    photoUrls: overrides.photoUrls || [],
    notes: overrides.notes || '',
    priceCurrency: overrides.priceCurrency || 'GBP',
    pricingFrequency: overrides.pricingFrequency || 'month',
    datePrices: overrides.datePrices || [],
    tags: overrides.tags || [],
    source: overrides.source || 'Personal Entry',
    priority: overrides.priority || 'medium',
    status: overrides.status || 'shortlisted',
    collectionIds: overrides.collectionIds || [],
    tripIds: overrides.tripIds || [],
    createdAt: nowIso,
    updatedAt: nowIso,
    ...overrides,
  };
}

test('isValidGooglePlaceId accepts genuine Place IDs and rejects empty/placeholder strings', () => {
  assert.equal(isValidGooglePlaceId('ChIJN1t_tDeuEmsRUsoyG83frY4'), true);
  assert.equal(isValidGooglePlaceId('ChIJ-abc_1234567890'), true);
  assert.equal(isValidGooglePlaceId(''), false);
  assert.equal(isValidGooglePlaceId('short'), false);
  assert.equal(isValidGooglePlaceId('mock_place_id_12345'), false);
  assert.equal(isValidGooglePlaceId('demo-place-12345678'), false);
  assert.equal(isValidGooglePlaceId('has spaces in id 123'), false);
});

test('parseGoogleTakeoutSavedJson preserves links, notes, and treats Takeout [0,0] placeholder as unpinned', () => {
  const takeoutJson = JSON.stringify({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [98.9675, 18.7968] },
        properties: {
          Title: 'Graph Contemporary Cafe',
          'Google Maps URL': 'https://www.google.com/maps/search/?api=1&query=Graph&query_place_id=ChIJAbCdEfGhIjKlMnOpQrStUvW',
          Comment: 'Strong espresso and reliable Wi-Fi',
          Location: {
            Address: 'Nimman, Chiang Mai, Thailand',
            'Country Code': 'TH',
          },
        },
      },
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [0, 0] },
        properties: {
          Title: 'Unpinned Gym Lead',
          'Google Maps URL': 'https://maps.google.com/?cid=123456789',
          Note: 'Check day pass cost in Bangkok',
        },
      },
    ],
  });

  const existing = [makePlace({ id: 'existing-1', name: 'Other Place' })];
  const parsed = parseGoogleTakeoutSavedJson(takeoutJson, existing, 'Saved Places');

  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, 'Graph Contemporary Cafe');
  assert.equal(parsed[0].category, 'cafe');
  assert.equal(parsed[0].lat, 18.7968);
  assert.equal(parsed[0].lng, 98.9675);
  assert.equal(parsed[0].googlePlaceId, 'ChIJAbCdEfGhIjKlMnOpQrStUvW');
  assert.equal(parsed[0].notes, 'Strong espresso and reliable Wi-Fi');
  assert.equal(parsed[0].city, 'Chiang Mai');
  assert.equal(parsed[0].country, 'Thailand');

  // Second item has [0,0] Takeout placeholder and no Place ID — must stay unpinned and undefined!
  assert.equal(parsed[1].name, 'Unpinned Gym Lead');
  assert.equal(parsed[1].category, 'gym');
  assert.equal(parsed[1].lat, undefined);
  assert.equal(parsed[1].lng, undefined);
  assert.equal(parsed[1].googlePlaceId, undefined);
  assert.equal(parsed[1].originalUrl, 'https://maps.google.com/?cid=123456789');
  assert.equal(parsed[1].notes, 'Check day pass cost in Bangkok');
});

test('parseGoogleTakeoutCsv handles multi-line quoted notes, list name mapping, and duplicate detection', () => {
  const csv = [
    'Title,Note,URL,Tags,Comment',
    '"Punspace Nimman","Great call booths,\nfast fibre","https://www.google.com/maps/place/Punspace/@18.7970,98.9680,17z","coworking;fast-wifi","Top work spot"',
    '"Ristr8to Coffee","Morning flat white","https://maps.app.goo.gl/exampleShortLink","","No coordinates in short link"',
  ].join('\n');

  const existing = [
    makePlace({
      id: 'existing-punspace',
      name: 'Punspace Nimman',
      city: 'Chiang Mai',
      providerLinks: [],
    }),
  ];

  const items = parseGoogleTakeoutCsv(csv, existing, 'Takeout/Saved/Chiang Mai Workspots.csv');
  assert.equal(items.length, 2);

  // First item matches existing Punspace Nimman -> flagged as duplicate with attach_link action
  assert.equal(items[0].isDuplicate, true);
  assert.equal(items[0].duplicatePlaceId, 'existing-punspace');
  assert.equal(items[0].action, 'attach_link');
  assert.equal(items[0].suggestedCollectionName, 'Chiang Mai Workspots');
  assert.equal(items[0].lat, 18.797);
  assert.equal(items[0].lng, 98.968);
  assert.match(items[0].notes, /Great call booths/);
  assert.match(items[0].notes, /Top work spot/);

  // Second item has a short Google Maps link with no coordinates or Place ID -> never fabricated
  assert.equal(items[1].name, 'Ristr8to Coffee');
  assert.equal(items[1].category, 'cafe');
  assert.equal(items[1].lat, undefined);
  assert.equal(items[1].lng, undefined);
  assert.equal(items[1].googlePlaceId, undefined);
  assert.equal(items[1].originalUrl, 'https://maps.app.goo.gl/exampleShortLink');
  assert.equal(items[1].isDuplicate, false);
  assert.equal(items[1].action, 'import');
});

test('parseGoogleTakeoutZip extracts multiple Takeout lists from a ZIP archive', async () => {
  const zip = new JSZip();
  zip.file(
    'Takeout/Saved/Favourite places.csv',
    'Title,Note,URL,Comment\n"Yellow Coworking","24/7 desks","https://www.google.com/maps/place/Yellow+Coworking/@18.8001,98.9665,17z","Chiang Mai"'
  );
  zip.file(
    'Takeout/Saved/Want to go.csv',
    'Title,Note,URL,Comment\n"Khao Soi Khun Yai","Lunch spot","https://www.google.com/maps/search/?api=1&query=Khao+Soi+Chiang+Mai","Great noodles"'
  );
  const bytes = await zip.generateAsync({ type: 'uint8array' });

  const result = await parseGoogleTakeoutZip(bytes, []);
  assert.equal(result.processedFiles.length, 2);
  assert.equal(result.items.length, 2);
  assert.deepEqual(result.detectedCollections.sort(), ['Favourite places', 'Want to go']);
  assert.equal(result.items[0].category, 'coworking');
  assert.equal(result.items[1].lat, undefined);
  assert.equal(result.items[1].lng, undefined);
});

test('parseEnhancedKMLString and exportPlacesToEnhancedKML preserve folders, links, notes, and Place IDs', () => {
  const collections: PlaceCollection[] = [
    { id: 'col-1', name: 'Chiang Mai Shortlist', createdAt: nowIso, updatedAt: nowIso },
  ];
  const places: SavedPlace[] = [
    makePlace({
      id: 'p-pinned',
      name: 'Alt ChiangMai Coliving',
      category: 'coliving',
      lat: 18.7912,
      lng: 98.9834,
      googlePlaceId: 'ChIJRealPlaceId1234567890',
      notes: 'Fast Wi-Fi & quiet rooms',
      website: 'https://altcoliving.example/chiang-mai',
      collectionIds: ['col-1'],
    }),
    makePlace({
      id: 'p-unpinned',
      name: 'Unpinned Cafe Idea',
      category: 'cafe',
      lat: undefined,
      lng: undefined,
      notes: 'Pin later',
      collectionIds: ['col-1'],
    }),
  ];

  const exported = exportPlacesToEnhancedKML(places, collections, 'NomadHQ Export');
  assert.equal(exported.exportedCount, 1);
  assert.equal(exported.skippedUnpinnedCount, 1);
  assert.match(exported.kml, /<Folder>/);
  assert.match(exported.kml, /Chiang Mai Shortlist/);
  assert.match(exported.kml, /ChIJRealPlaceId1234567890/);

  // Re-import the exported KML and confirm folder collection, URL, notes, coords, and Place ID round-trip
  const reimported = parseEnhancedKMLString(exported.kml, []);
  assert.equal(reimported.length, 1);
  assert.equal(reimported[0].name, 'Alt ChiangMai Coliving');
  assert.equal(reimported[0].suggestedCollectionName, 'Chiang Mai Shortlist');
  assert.equal(reimported[0].category, 'coliving');
  assert.equal(reimported[0].originalUrl, 'https://altcoliving.example/chiang-mai');
  assert.equal(reimported[0].googlePlaceId, 'ChIJRealPlaceId1234567890');
  assert.equal(reimported[0].lat, 18.7912);
  assert.equal(reimported[0].lng, 98.9834);
  assert.match(reimported[0].notes, /Fast Wi-Fi/);

  // Enhanced CSV exports both pinned and unpinned places without inventing coords or Place IDs
  const csv = exportPlacesToEnhancedCSV(places, collections);
  assert.match(csv, /google_place_id/);
  assert.match(csv, /ChIJRealPlaceId1234567890/);
  assert.match(csv, /Unpinned Cafe Idea/);
  assert.match(csv, /Chiang Mai Shortlist/);
});

test('buildGoogleMapsPlaceUrl uses query_place_id only when valid and never invents IDs', () => {
  const withPlaceId = buildGoogleMapsPlaceUrl({
    name: 'Punspace Nimman',
    city: 'Chiang Mai',
    country: 'Thailand',
    lat: 18.7968,
    lng: 98.9675,
    googlePlaceId: 'ChIJRealPlaceId1234567890',
  });
  const u1 = new URL(withPlaceId);
  assert.equal(u1.searchParams.get('api'), '1');
  assert.equal(u1.searchParams.get('query_place_id'), 'ChIJRealPlaceId1234567890');

  const withoutPlaceId = buildGoogleMapsPlaceUrl({
    name: 'Unpinned Spot',
    city: 'Tokyo',
    country: 'Japan',
  });
  const u2 = new URL(withoutPlaceId);
  assert.equal(u2.searchParams.get('query_place_id'), null);
  assert.equal(u2.searchParams.get('query'), 'Unpinned Spot, Tokyo, Japan');
});

test('buildGoogleMapsShortlistExport enforces max 20 valid Place IDs and skips missing IDs', () => {
  const places: SavedPlace[] = [];
  for (let i = 1; i <= 23; i++) {
    places.push(
      makePlace({
        id: `valid-${i}`,
        name: `Verified Place ${i}`,
        city: 'Chiang Mai',
        googlePlaceId: `ChIJValidPlaceIdNumber_${String(i).padStart(4, '0')}`,
      })
    );
  }
  places.push(
    makePlace({
      id: 'missing-id',
      name: 'No Place ID Spot',
      googlePlaceId: undefined,
    })
  );
  places.push(
    makePlace({
      id: 'invalid-id',
      name: 'Fake ID Spot',
      googlePlaceId: 'mock_invalid_12345',
    })
  );

  const shortlist = buildGoogleMapsShortlistExport(places);
  assert.equal(shortlist.maxAllowed, MAX_GOOGLE_MAPS_SHORTLIST_PLACE_IDS);
  assert.equal(shortlist.includedPlaces.length, 20);
  assert.equal(shortlist.placeIds.length, 20);
  assert.equal(shortlist.truncatedPlaces.length, 3);
  assert.equal(shortlist.skippedMissingPlaceId.length, 2);
  // 20 stops split cleanly into 2 multi-stop Google Maps Directions URLs (10 stops each)
  assert.equal(shortlist.routeUrls.length, 2);
  assert.match(shortlist.routeUrls[0].url, /origin_place_id=ChIJValidPlaceIdNumber_0001/);
  assert.match(shortlist.routeUrls[0].url, /destination_place_id=ChIJValidPlaceIdNumber_0010/);
  assert.match(shortlist.routeUrls[0].url, /waypoint_place_ids=/);
});

test('parseWebShareTargetParams extracts URL embedded in Android share text and preserves title & notes', () => {
  const androidShare = parseWebShareTargetParams(
    '?title=Graph+Cafe&text=Great+cold+brew+https%3A%2F%2Fwww.google.com%2Fmaps%2Fplace%2FGraph%2BCafe%2F%4018.7968%2C98.9675%2C17z',
    '/share-target'
  );
  assert.ok(androidShare);
  assert.equal(androidShare.title, 'Graph Cafe');
  assert.equal(
    androidShare.url,
    'https://www.google.com/maps/place/Graph+Cafe/@18.7968,98.9675,17z'
  );
  assert.equal(androidShare.notes, 'Great cold brew');
  assert.equal(androidShare.lat, 18.7968);
  assert.equal(androidShare.lng, 98.9675);
  assert.equal(androidShare.platform, 'Google Maps');

  const normalVisit = parseWebShareTargetParams('', '/');
  assert.equal(normalVisit, null);
});

test('mapGooglePlaceTypesToCategory and extractLocationFromAddressComponents map Places API (New) payloads accurately', () => {
  assert.equal(mapGooglePlaceTypesToCategory(['coffee_shop', 'food'], 'cafe'), 'cafe');
  assert.equal(mapGooglePlaceTypesToCategory(['fitness_center'], 'gym'), 'gym');
  assert.equal(mapGooglePlaceTypesToCategory(['coworking_space']), 'coworking');

  const loc = extractLocationFromAddressComponents(
    [
      { longText: 'Suthep', types: ['sublocality_level_1'] },
      { longText: 'Chiang Mai', types: ['locality'] },
      { longText: 'Thailand', types: ['country'] },
    ],
    'Nimman, Chiang Mai, Thailand'
  );
  assert.equal(loc.city, 'Chiang Mai');
  assert.equal(loc.country, 'Thailand');
  assert.equal(loc.neighbourhood, 'Suthep');
});

test('canPlotPlaceOnOpenStreetMap allows user/import coordinates and blocks Google Places API coordinates', () => {
  assert.equal(
    canPlotPlaceOnOpenStreetMap(
      makePlace({ lat: 18.7968, lng: 98.9675, coordinatesOrigin: 'osm_pin' })
    ),
    true
  );
  assert.equal(
    canPlotPlaceOnOpenStreetMap(
      makePlace({ lat: 18.7968, lng: 98.9675, coordinatesOrigin: 'takeout_import' })
    ),
    true
  );
  assert.equal(
    canPlotPlaceOnOpenStreetMap(
      makePlace({ lat: 18.7968, lng: 98.9675, coordinatesOrigin: 'google_places_api' })
    ),
    false
  );
  // Legacy records before coordinatesOrigin field was introduced
  assert.equal(
    canPlotPlaceOnOpenStreetMap(
      makePlace({
        lat: 18.7968,
        lng: 98.9675,
        source: 'Google Places API (New)',
        coordinatesOrigin: undefined,
      })
    ),
    false
  );
});

test('migrateAppState preserves user data and safely flags legacy Google Places API records', () => {
  const legacyState = {
    version: 1,
    theme: 'light',
    preferences: { name: 'Alex' },
    savedPlaces: [
      makePlace({
        id: 'legacy-google-place',
        name: 'Legacy Places API Spot',
        lat: 35.6762,
        lng: 139.6503,
        googlePlaceId: 'ChIJ51cu8IcbXWARiRtXIothAS4',
        notes: 'Keep my personal note',
        source: 'Google Places API (New)',
      }),
      makePlace({
        id: 'legacy-manual-place',
        name: 'Manual OSM Pin Spot',
        lat: 18.7968,
        lng: 98.9675,
        notes: 'Manual pin stays plottable',
        source: 'Personal Entry',
      }),
    ],
    collections: [],
    trips: [],
    visaLogs: [],
    researchItems: [],
  };

  const migrated = migrateAppState(legacyState);
  assert.equal(migrated.savedPlaces.length, 2);

  const googleRecord = migrated.savedPlaces.find((p) => p.id === 'legacy-google-place');
  assert.ok(googleRecord);
  assert.equal(googleRecord.notes, 'Keep my personal note');
  assert.equal(googleRecord.googlePlaceId, 'ChIJ51cu8IcbXWARiRtXIothAS4');
  assert.equal(googleRecord.coordinatesOrigin, 'google_places_api');
  assert.equal(googleRecord.googleReference?.placeId, 'ChIJ51cu8IcbXWARiRtXIothAS4');
  assert.equal(canPlotPlaceOnOpenStreetMap(googleRecord), false);

  const manualRecord = migrated.savedPlaces.find((p) => p.id === 'legacy-manual-place');
  assert.ok(manualRecord);
  assert.equal(canPlotPlaceOnOpenStreetMap(manualRecord), true);
});

test('parseGoogleTakeoutZip merges intra-batch duplicates across JSON and CSV files', async () => {
  const zip = new JSZip();
  zip.file(
    'Takeout/Maps (your places)/Saved Places.json',
    JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [98.9675, 18.7968] },
          properties: {
            Title: 'Graph Cafe',
            'Google Maps URL': 'https://www.google.com/maps/search/?api=1&query=Graph+Cafe&query_place_id=ChIJGraphCafePlaceId12345',
            Location: { Address: 'Nimman, Chiang Mai, Thailand' },
          },
        },
      ],
    })
  );
  zip.file(
    'Takeout/Saved/Favourite places.csv',
    'Title,Note,URL,Comment\n"Graph Cafe","Great iced latte","https://www.google.com/maps/search/?api=1&query=Graph+Cafe&query_place_id=ChIJGraphCafePlaceId12345","Morning spot"'
  );
  const bytes = await zip.generateAsync({ type: 'uint8array' });

  const result = await parseGoogleTakeoutZip(bytes, []);
  assert.equal(result.items.length, 2);

  const primary = result.items.find((i) => !i.duplicateWithinBatch);
  const duplicate = result.items.find((i) => i.duplicateWithinBatch);
  assert.ok(primary);
  assert.ok(duplicate);
  assert.equal(duplicate.action, 'skip');
  assert.ok(primary.suggestedCollectionNames?.includes('Google Maps Saved Places'));
  assert.ok(primary.suggestedCollectionNames?.includes('Favourite places'));
  assert.match(primary.notes, /Great iced latte/);
});

test('multi-collection CSV and KML round-trip preserves collections, neighbourhood, URLs, and neutralizes CSV formulas', () => {
  const collections: PlaceCollection[] = [
    { id: 'col-a', name: 'Workspots', createdAt: nowIso, updatedAt: nowIso },
    { id: 'col-b', name: 'Chiang Mai Favourites', createdAt: nowIso, updatedAt: nowIso },
  ];
  const places: SavedPlace[] = [
    makePlace({
      id: 'p-multi',
      name: 'Camp Maya',
      category: 'cafe',
      city: 'Chiang Mai',
      country: 'Thailand',
      neighbourhood: 'Nimman',
      lat: -33.8688,
      lng: 151.2093,
      coordinatesOrigin: 'osm_pin',
      googlePlaceId: 'ChIJMultiCollectionId12345',
      notes: '=CMD() suspicious note',
      collectionIds: ['col-a', 'col-b'],
    }),
    makePlace({
      id: 'p-google-api',
      name: 'Google Places Ref Only',
      lat: 18.8,
      lng: 98.97,
      coordinatesOrigin: 'google_places_api',
      googlePlaceId: 'ChIJGoogleRefOnlyId123456',
      collectionIds: ['col-a'],
    }),
  ];

  // CSV formula neutralization protects text cells while preserving negative numeric coordinates
  assert.equal(neutralizeCsvCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);
  assert.equal(neutralizeCsvCell('-33.8688', true), `"-33.8688"`);

  const csv = exportPlacesToEnhancedCSV(places, collections);
  assert.match(csv, /"'=CMD\(\) suspicious note"/);
  assert.match(csv, /"-33\.8688","151\.2093"/);
  // Google Places API coordinates must be omitted from CSV export
  assert.doesNotMatch(csv, /18\.8.*98\.97/);

  const parsedCsv = parseGoogleTakeoutCsv(csv, [], 'nomadhq-places.csv');
  assert.equal(parsedCsv.length, 2);
  assert.deepEqual(parsedCsv[0].suggestedCollectionNames, ['Workspots', 'Chiang Mai Favourites']);
  assert.equal(parsedCsv[0].neighbourhood, 'Nimman');
  assert.ok(parsedCsv[0].originalUrl?.includes('query_place_id=ChIJMultiCollectionId12345'));

  // KML export omits google_places_api record and preserves multi-collection metadata on valid record
  const kmlRes = exportPlacesToEnhancedKML(places, collections, 'Audit Export');
  assert.equal(kmlRes.exportedCount, 1);
  assert.equal(kmlRes.skippedUnpinnedCount, 1);
  const parsedKml = parseEnhancedKMLString(kmlRes.kml, []);
  assert.equal(parsedKml.length, 1);
  assert.deepEqual(parsedKml[0].suggestedCollectionNames, ['Workspots', 'Chiang Mai Favourites']);
  assert.equal(parsedKml[0].neighbourhood, 'Nimman');
});

test('proxyGuard enforces same-origin/client header, optional token, sliding rate limits, and UTC daily budget', () => {
  // Missing X-NomadHQ-Client header rejected
  const missingHeader = verifyProxyRequestAuth({
    host: 'localhost:3000',
    origin: 'http://localhost:3000',
  });
  assert.equal(missingHeader.allowed, false);
  assert.equal(missingHeader.status, 403);

  // Cross-origin rejected even with client header
  const crossOrigin = verifyProxyRequestAuth({
    host: 'localhost:3000',
    origin: 'https://evil.example',
    clientHeader: 'web',
  });
  assert.equal(crossOrigin.allowed, false);
  assert.equal(crossOrigin.status, 403);

  // Valid same-origin with header accepted
  const validSameOrigin = verifyProxyRequestAuth({
    host: 'localhost:3000',
    origin: 'http://localhost:3000',
    clientHeader: 'web',
  });
  assert.equal(validSameOrigin.allowed, true);

  // Optional API_PROXY_TOKEN check
  const missingToken = verifyProxyRequestAuth({
    host: 'localhost:3000',
    origin: 'http://localhost:3000',
    clientHeader: 'web',
    requiredProxyToken: 'super-secret-token',
  });
  assert.equal(missingToken.allowed, false);
  assert.equal(missingToken.status, 401);

  const validToken = verifyProxyRequestAuth({
    host: 'localhost:3000',
    origin: 'http://localhost:3000',
    clientHeader: 'web',
    authorization: 'Bearer super-secret-token',
    requiredProxyToken: 'super-secret-token',
  });
  assert.equal(validToken.allowed, true);

  // Sliding window rate limiter
  const limiter = new SlidingWindowRateLimiter(2, 60_000);
  assert.equal(limiter.check('127.0.0.1:/api/places/search', 1_000).allowed, true);
  assert.equal(limiter.check('127.0.0.1:/api/places/search', 2_000).allowed, true);
  const blocked = limiter.check('127.0.0.1:/api/places/search', 3_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 58);
  // Window expires cleanly
  assert.equal(limiter.check('127.0.0.1:/api/places/search', 62_000).allowed, true);

  // Daily UTC budget cap
  const budget = new DailyRequestBudget(2);
  const day1 = Date.UTC(2026, 5, 1, 10, 0, 0);
  const day2 = Date.UTC(2026, 5, 2, 0, 1, 0);
  assert.equal(budget.consume(day1).allowed, true);
  assert.equal(budget.consume(day1).allowed, true);
  assert.equal(budget.consume(day1).allowed, false);
  // Resets on next UTC day
  assert.equal(budget.consume(day2).allowed, true);
});

test('parseWebShareTargetParams rejects unsafe URLs, handles empty /share-target, and preserves short Google Maps links', () => {
  assert.equal(parseWebShareTargetParams('', '/share-target'), null);
  assert.equal(
    parseWebShareTargetParams('?url=javascript:alert(1)', '/share-target'),
    null
  );

  const shortShare = parseWebShareTargetParams(
    '?title=Coffee+Spot&text=Check+this+out+https%3A%2F%2Fmaps.app.goo.gl%2Fabc123XYZ.',
    '/share-target'
  );
  assert.ok(shortShare);
  assert.equal(shortShare.url, 'https://maps.app.goo.gl/abc123XYZ');
  assert.equal(shortShare.lat, undefined);
  assert.equal(shortShare.lng, undefined);
  assert.equal(shortShare.googlePlaceId, undefined);
});
