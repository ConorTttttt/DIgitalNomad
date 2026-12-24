import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENT_SCHEMA_VERSION,
  localStorageAdapter,
  migrateAppState,
} from '../services/storageAdapter';
import {
  attachProviderLinkToPlace,
  findPotentialDuplicates,
  hasValidCoordinates,
} from './linkParser';
import { createInitialAppState } from '../data/seedData';
import type { SavedPlace } from '../types/nomad';

test('migrateAppState preserves explicit empty arrays and custom IDs without restoring demo records', () => {
  const customPayload = {
    version: 0,
    theme: 'dark',
    preferences: {
      name: 'Sam Patel',
      monthlyBudget: 2100,
    },
    savedDestinationIds: [],
    destinationNotes: { 'da-nang': 'Quiet beach cafés near My An' },
    customDestinations: [],
    savedPlaces: [
      {
        id: 'user-place-keep-id',
        name: 'My An Studio',
        category: 'apartment',
        country: 'Vietnam',
        city: 'Da Nang',
        providerLinks: [],
        photoUrls: [],
        notes: 'No coordinates yet',
        priceCurrency: 'GBP',
        pricingFrequency: 'month',
        datePrices: [],
        tags: [],
        source: 'Manual',
        lastVerifiedDate: '2026-01-01',
        priority: 'high',
        status: 'shortlisted',
        collectionIds: [],
        tripIds: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    collections: [],
    lifestylePlans: [],
    trips: [],
    visaLogs: [],
  };

  const migrated = migrateAppState(customPayload);
  assert.equal(migrated.version, CURRENT_SCHEMA_VERSION);
  assert.equal(migrated.theme, 'dark');
  assert.equal(migrated.preferences.name, 'Sam Patel');
  assert.equal(migrated.preferences.monthlyBudget, 2100);
  // Newly expected fields default cleanly without clobbering user data
  assert.equal(migrated.preferences.preferredCurrency, 'GBP');
  assert.deepEqual(migrated.savedDestinationIds, []);
  assert.deepEqual(migrated.collections, []);
  assert.deepEqual(migrated.trips, []);
  assert.deepEqual(migrated.visaLogs, []);
  assert.equal(migrated.savedPlaces.length, 1);
  assert.equal(migrated.savedPlaces[0].id, 'user-place-keep-id');
  assert.equal(migrated.savedPlaces[0].lat, undefined);
  assert.equal(migrated.savedPlaces[0].lng, undefined);
});

test('exportJSON and importJSON round-trip cleanly and reject invalid backups', () => {
  const initial = createInitialAppState();
  const modified = {
    ...initial,
    preferences: { ...initial.preferences, name: 'Jordan Lee' },
    trips: [],
  };

  const exported = localStorageAdapter.exportJSON(modified);
  const restored = localStorageAdapter.importJSON(exported);

  assert.equal(restored.preferences.name, 'Jordan Lee');
  assert.deepEqual(restored.trips, []);
  assert.equal(restored.savedPlaces.length, initial.savedPlaces.length);
  assert.equal(restored.savedPlaces[0].id, initial.savedPlaces[0].id);

  assert.throws(() => localStorageAdapter.importJSON('{"foo":"bar"}'), /missing preferences/i);
  assert.throws(() => localStorageAdapter.importJSON('not json'));
});

test('hasValidCoordinates excludes unpinned places and accepts 0 coordinates', () => {
  assert.equal(hasValidCoordinates({ lat: undefined, lng: undefined }), false);
  assert.equal(hasValidCoordinates({ lat: 18.79, lng: undefined }), false);
  assert.equal(hasValidCoordinates({ lat: Number.NaN, lng: 98.96 }), false);
  assert.equal(hasValidCoordinates({ lat: 0, lng: 0 }), true);
  assert.equal(hasValidCoordinates({ lat: 16.0544, lng: 108.2022 }), true);
});

test('attachProviderLinkToPlace appends new URL without duplicating existing place or URL', () => {
  const existing: SavedPlace = {
    id: 'place-existing-1',
    name: 'My Khe Nomad Loft',
    category: 'apartment',
    country: 'Vietnam',
    city: 'Da Nang',
    providerLinks: [
      {
        id: 'link-1',
        provider: 'Booking.com',
        url: 'https://www.booking.com/hotel/vn/my-khe-nomad-loft.en-gb.html',
      },
    ],
    photoUrls: [],
    notes: 'Original user notes',
    priceCurrency: 'GBP',
    pricingFrequency: 'month',
    datePrices: [],
    tags: ['booking-com'],
    source: 'Booking.com (Quick Save)',
    lastVerifiedDate: '2026-02-01',
    priority: 'medium',
    status: 'interested',
    collectionIds: ['col-1'],
    tripIds: [],
    createdAt: '2026-02-01T10:00:00.000Z',
    updatedAt: '2026-02-01T10:00:00.000Z',
  };

  // Duplicate detection finds existing place by name + city
  const dupes = findPotentialDuplicates(
    { name: 'My Khe Nomad Loft', city: 'Da Nang', url: 'https://www.airbnb.co.uk/rooms/987654' },
    [existing]
  );
  assert.equal(dupes.length, 1);
  assert.equal(dupes[0].id, 'place-existing-1');

  // Attaching a new provider URL preserves ID, notes, and appends cleanly
  const firstAttach = attachProviderLinkToPlace(
    existing,
    {
      provider: 'Airbnb',
      url: 'https://www.airbnb.co.uk/rooms/987654',
      quotedPrice: 620,
      currency: 'GBP',
      frequency: 'month',
    },
    '2026-02-02T12:00:00.000Z'
  );
  assert.equal(firstAttach.added, true);
  assert.equal(firstAttach.updated.id, 'place-existing-1');
  assert.equal(firstAttach.updated.notes, 'Original user notes');
  assert.equal(firstAttach.updated.providerLinks.length, 2);
  assert.equal(firstAttach.updated.providerLinks[1].provider, 'Airbnb');

  // Attaching the exact same URL a second time is a no-op
  const secondAttach = attachProviderLinkToPlace(firstAttach.updated, {
    provider: 'Airbnb',
    url: 'https://www.airbnb.co.uk/rooms/987654',
  });
  assert.equal(secondAttach.added, false);
  assert.equal(secondAttach.updated.providerLinks.length, 2);
});
