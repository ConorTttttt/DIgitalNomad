import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { serverTimestamp } from 'firebase/firestore';
import { createInitialAppState } from '../data/seedData';
import { migrateAppState } from '../services/storageAdapter';
import type { ExpenseItem, NomadAppState, SavedPlace } from '../types/nomad';
import {
  applyMigrationAndMerge,
  buildCloudMigrationPreview,
  buildLocalCloudSnapshot,
  createEmptyCloudSnapshot,
  createEmptyTombstones,
  reconcileLiveRemoteUpdate,
  sanitizePlaceForCloudSync,
  stripUndefinedDeep,
  toValidFirestoreDocId,
  type CloudSnapshot,
} from './cloudSyncEngine';

function makePlace(overrides: Partial<SavedPlace>): SavedPlace {
  const now = '2026-06-01T10:00:00.000Z';
  return {
    id: 'place-test-1',
    name: 'Test Workspace',
    category: 'coworking',
    country: 'Thailand',
    city: 'Chiang Mai',
    providerLinks: [],
    photoUrls: [],
    notes: 'Quiet desks and good coffee.',
    priceCurrency: 'GBP',
    pricingFrequency: 'month',
    datePrices: [],
    tags: ['coworking'],
    source: 'User entry',
    priority: 'high',
    status: 'shortlisted',
    collectionIds: [],
    tripIds: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeEmptyUserState(name = 'Nomad Tester'): NomadAppState {
  const base = createInitialAppState();
  return {
    ...base,
    preferences: {
      ...base.preferences,
      name,
      onboardingCompleted: true,
      updatedAt: '2026-06-01T08:00:00.000Z',
    },
    savedDestinationIds: [],
    destinationNotes: {},
    customDestinations: [],
    savedPlaces: [],
    collections: [],
    lifestylePlans: [],
    trips: [],
    visaLogs: [],
    researchItems: [],
  };
}

describe('Cloud Sync Compliance Sanitiser (Restricted Third-Party API Exclusion)', () => {
  it('strips coordinates from google_places_api records while preserving durable Place ID and user notes', () => {
    const place = makePlace({
      id: 'place-gp-1',
      name: 'Google Searched Cafe',
      lat: 18.7955,
      lng: 98.9672,
      coordinatesOrigin: 'google_places_api',
      googlePlaceId: 'ChIJN1t_tDeuEmsRUsoyG83frY4',
      googleReference: {
        placeId: 'ChIJN1t_tDeuEmsRUsoyG83frY4',
        googleMapsUri: 'https://maps.google.com/?cid=12345',
        linkedAt: '2026-06-01T10:00:00.000Z',
        verifiedVia: 'places_api_new',
      },
      notes: 'My personal note about Wi-Fi speed',
      source: 'Google Places Search',
    });

    const { record, restrictedFieldsExcluded } = sanitizePlaceForCloudSync(place);
    assert.equal(restrictedFieldsExcluded, 1);
    assert.equal('lat' in record, false);
    assert.equal('lng' in record, false);
    assert.equal('coordinatesOrigin' in record, false);
    assert.equal(record.googlePlaceId, 'ChIJN1t_tDeuEmsRUsoyG83frY4');
    assert.equal(record.googleReference?.googleMapsUri, 'https://maps.google.com/?cid=12345');
    assert.equal(record.notes, 'My personal note about Wi-Fi speed');
  });

  it('strips legacy Google Places API (New) coordinates even when coordinatesOrigin was missing', () => {
    const legacy = makePlace({
      id: 'place-legacy-gp',
      lat: 16.0544,
      lng: 108.2022,
      coordinatesOrigin: undefined,
      source: 'Google Places API (New)',
      googlePlaceId: 'ChIJLegacy123',
    });

    const { record, restrictedFieldsExcluded } = sanitizePlaceForCloudSync(legacy);
    assert.equal(restrictedFieldsExcluded, 1);
    assert.equal('lat' in record, false);
    assert.equal('lng' in record, false);
  });

  it('preserves user-owned OpenStreetMap / manual / Takeout pins with an explicit allowed coordinatesOrigin', () => {
    const osmPlace = makePlace({
      id: 'place-osm-1',
      lat: 38.7169,
      lng: -9.1399,
      coordinatesOrigin: 'osm_pin',
      source: 'Manual pin',
    });

    const { record, restrictedFieldsExcluded } = sanitizePlaceForCloudSync(osmPlace);
    assert.equal(restrictedFieldsExcluded, 0);
    assert.equal(record.lat, 38.7169);
    assert.equal(record.lng, -9.1399);
    assert.equal(record.coordinatesOrigin, 'osm_pin');
  });

  it('sanitises invalid document IDs to match Firestore rules regex', () => {
    assert.match(toValidFirestoreDocId('place$with bad/chars!'), /^[a-zA-Z0-9_-]{1,128}$/);
  });
});

describe('Cloud Migration Preview & Duplicate Prevention', () => {
  it('excludes UK demonstration seed records when excludeDemoData is enabled', () => {
    const demoState = createInitialAppState();
    const userPlace = makePlace({
      id: 'place-user-real-1',
      name: 'My Real Lisbon Flat',
      city: 'Lisbon',
      country: 'Portugal',
      isDemonstration: false,
    });
    demoState.savedPlaces = [userPlace, ...demoState.savedPlaces];

    const preview = buildCloudMigrationPreview(demoState, createEmptyCloudSnapshot(), {
      excludeDemoData: true,
    });

    assert.equal(preview.localOnlyCounts.savedPlaces, 1);
    assert.ok(preview.demoRecordsSkipped > 0);
  });

  it('detects cross-ID duplicates by Google Place ID and merges links/notes non-destructively', () => {
    const cloudState = makeEmptyUserState('Alex');
    cloudState.savedPlaces = [
      makePlace({
        id: 'place-cloud-1',
        name: 'Yellow Coworking',
        city: 'Chiang Mai',
        googlePlaceId: 'ChIJYellow123',
        notes: 'Cloud note: fast fibre',
        providerLinks: [
          { id: 'lnk-1', provider: 'Direct Website', url: 'https://yellow.example' },
        ],
      }),
    ];
    const { snapshot: remoteSnapshot } = buildLocalCloudSnapshot(cloudState);
    remoteSnapshot.hasRemoteProfile = true;

    const localState = makeEmptyUserState('Alex');
    localState.savedPlaces = [
      makePlace({
        id: 'place-local-different-id',
        name: 'Yellow Coworking Nimman',
        city: 'Chiang Mai',
        googlePlaceId: 'ChIJYellow123',
        notes: 'Local note: quiet call booths upstairs',
        providerLinks: [
          { id: 'lnk-2', provider: 'Google Maps', url: 'https://maps.google.com/?q=Yellow' },
        ],
      }),
    ];

    const preview = buildCloudMigrationPreview(localState, remoteSnapshot, {
      excludeDemoData: false,
    });
    assert.equal(preview.duplicates.length, 1);
    assert.equal(preview.duplicates[0].reason, 'Matching Google Place ID');
    assert.equal(preview.localOnlyCounts.savedPlaces, 0);

    const { mergedState } = applyMigrationAndMerge(localState, remoteSnapshot, {
      excludeDemoData: false,
      skipDetectedDuplicates: true,
    });

    // Zero duplicate places created; both links and both notes preserved!
    assert.equal(mergedState.savedPlaces.length, 1);
    assert.equal(mergedState.savedPlaces[0].id, 'place-cloud-1');
    assert.equal(mergedState.savedPlaces[0].providerLinks.length, 2);
    assert.ok(mergedState.savedPlaces[0].notes.includes('fast fibre'));
    assert.ok(mergedState.savedPlaces[0].notes.includes('quiet call booths upstairs'));
  });
});

describe('Two-Device End-to-End Synchronisation, Offline Editing & Conflict Resolution', () => {
  it('converges Device A and Device B cleanly across offline edits, tombstones, expenses, and keep_both conflicts', () => {
    // 1. Device A starts with a real place, a second place, a collection, a trip + expense, and a destination note
    const deviceA = makeEmptyUserState('Alex');
    const place1 = makePlace({
      id: 'place-shared-1',
      name: 'Nimman Studio',
      city: 'Chiang Mai',
      notes: 'Initial note from Device A',
      lat: 18.7968,
      lng: 98.9675,
      coordinatesOrigin: 'osm_pin',
      updatedAt: '2026-06-01T10:00:00.000Z',
    });
    const place2 = makePlace({
      id: 'place-to-delete-2',
      name: 'Old Cafe',
      city: 'Chiang Mai',
      updatedAt: '2026-06-01T10:00:00.000Z',
    });
    deviceA.savedPlaces = [place1, place2];
    deviceA.savedDestinationIds = ['chiang-mai'];
    deviceA.destinationNotes = { 'chiang-mai': 'Best in Nov-Jan.' };
    deviceA.trips = [
      {
        id: 'trip-asia-2026',
        name: 'Asia Winter 2026',
        stays: [
          {
            id: 'stay-1',
            destinationId: 'chiang-mai',
            country: 'Thailand',
            city: 'Chiang Mai',
            arrivalDate: '2026-11-01',
            departureDate: '2026-12-01',
            visaStatus: 'visa_free_confirmed',
            transportBooked: false,
            notes: '',
            checklist: [],
          },
        ],
        expenses: [
          {
            id: 'exp-initial-1',
            stayId: 'stay-1',
            category: 'Accommodation',
            description: 'Deposit',
            amount: 200,
            currency: 'GBP',
            date: '2026-11-01',
          },
        ],
        createdAt: '2026-06-01T10:00:00.000Z',
        updatedAt: '2026-06-01T10:00:00.000Z',
      },
    ];

    // Device A enables cloud sync (initial upload to empty cloud)
    const { mergedSnapshot: cloudAfterA } = applyMigrationAndMerge(
      deviceA,
      createEmptyCloudSnapshot(),
      { excludeDemoData: true }
    );

    // 2. Device B signs in empty -> pulls Device A's full state
    const deviceBInitial = makeEmptyUserState('Alex');
    const { mergedState: deviceB } = applyMigrationAndMerge(deviceBInitial, cloudAfterA, {
      excludeDemoData: true,
    });
    assert.equal(deviceB.savedPlaces.length, 2);
    assert.equal(deviceB.trips[0].expenses.length, 1);
    assert.equal(deviceB.destinationNotes['chiang-mai'], 'Best in Nov-Jan.');

    // 3. Device A goes OFFLINE: edits place-shared-1 notes & adds offline expense exp-offline-2
    const offlineExpense: ExpenseItem = {
      id: 'exp-offline-2',
      stayId: 'stay-1',
      category: 'Coworking',
      description: 'Monthly desk pass (logged offline)',
      amount: 95,
      currency: 'GBP',
      date: '2026-11-02',
    };
    const deviceAOffline: NomadAppState = {
      ...deviceA,
      savedPlaces: deviceA.savedPlaces.map((p) =>
        p.id === 'place-shared-1'
          ? {
              ...p,
              notes: 'Device A offline note: fibre speed tested at 250Mbps',
              updatedAt: '2026-06-02T09:00:00.000Z',
            }
          : p
      ),
      trips: deviceA.trips.map((t) => ({
        ...t,
        expenses: [offlineExpense, ...t.expenses],
        updatedAt: '2026-06-02T09:05:00.000Z',
      })),
    };
    const deviceADirtyKeys = new Set(['savedPlaces:place-shared-1', 'expenses:exp-offline-2']);

    // 4. Meanwhile Device B (ONLINE) edits place-shared-1 differently, deletes place-to-delete-2 (tombstone),
    //    and adds a Lisbon destination note -> updates Cloud Snapshot
    const cloudAfterB: CloudSnapshot = {
      ...cloudAfterA,
      savedPlaces: {
        ...cloudAfterA.savedPlaces,
        'place-shared-1': {
          ...cloudAfterA.savedPlaces['place-shared-1'],
          notes: 'Device B online note: balcony gets morning sun',
          clientUpdatedAt: '2026-06-02T09:30:00.000Z',
        },
        'place-to-delete-2': {
          ...cloudAfterA.savedPlaces['place-to-delete-2'],
          deleted: true,
          clientUpdatedAt: '2026-06-02T09:35:00.000Z',
        },
      },
      destinationMeta: {
        ...cloudAfterA.destinationMeta,
        lisbon: {
          id: 'lisbon',
          destinationId: 'lisbon',
          saved: true,
          personalNotes: 'Great autumn weather.',
          deleted: false,
          clientUpdatedAt: '2026-06-02T09:40:00.000Z',
        },
      },
    };

    // 5. Device A reconnects and reconciles against Cloud
    const { nextState: deviceAReconciled, conflicts } = reconcileLiveRemoteUpdate(
      deviceAOffline,
      cloudAfterB,
      deviceADirtyKeys,
      createEmptyTombstones()
    );

    // Concurrent edit on place-shared-1 is surfaced as an explicit conflict (not silently overwritten!)
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].key, 'savedPlaces:place-shared-1');
    // Device B's deletion tombstone removed place-to-delete-2 without resurrecting it
    assert.equal(
      deviceAReconciled.savedPlaces.some((p) => p.id === 'place-to-delete-2'),
      false
    );
    // Device B's Lisbon destination note arrived cleanly
    assert.equal(deviceAReconciled.destinationNotes['lisbon'], 'Great autumn weather.');
    assert.ok(deviceAReconciled.savedDestinationIds.includes('lisbon'));
    // Device A's offline expense survived reconciliation!
    assert.equal(deviceAReconciled.trips[0].expenses.length, 2);
    assert.ok(deviceAReconciled.trips[0].expenses.some((e) => e.id === 'exp-offline-2'));

    // 6. Device A resolves conflict with 'keep_both' -> zero data loss, pushes to Cloud
    const { mergedState: deviceAFinal, mergedSnapshot: finalCloud } = applyMigrationAndMerge(
      deviceAReconciled,
      cloudAfterB,
      {
        excludeDemoData: false,
        resolutions: { 'savedPlaces:place-shared-1': 'keep_both' },
        skipDetectedDuplicates: false,
      }
    );

    // Cloud now has BOTH versions of place-shared-1 AND Device A's offline expense
    assert.equal(deviceAFinal.savedPlaces.length, 2);
    assert.ok(
      deviceAFinal.savedPlaces.some((p) => p.notes.includes('balcony gets morning sun'))
    );
    assert.ok(
      deviceAFinal.savedPlaces.some((p) => p.notes.includes('250Mbps'))
    );

    // 7. Device B receives finalCloud -> exact convergence with Device A!
    const { nextState: deviceBFinal, conflicts: bConflicts } = reconcileLiveRemoteUpdate(
      deviceB,
      finalCloud,
      new Set(),
      createEmptyTombstones()
    );
    assert.equal(bConflicts.length, 0);
    assert.equal(deviceBFinal.savedPlaces.length, 2);
    assert.equal(deviceBFinal.trips[0].expenses.length, 2);
    assert.ok(deviceBFinal.trips[0].expenses.some((e) => e.id === 'exp-offline-2'));

    // 8. Verify JSON backup export/restore preserves the synced state identically
    const restored = migrateAppState({
      exportedAt: new Date().toISOString(),
      app: 'NomadHQ',
      schemaVersion: deviceBFinal.version,
      data: deviceBFinal,
    });
    assert.equal(restored.savedPlaces.length, 2);
    assert.equal(restored.trips[0].expenses.length, 2);
    assert.equal(restored.destinationNotes['lisbon'], 'Great autumn weather.');
  });
});

describe('stripUndefinedDeep', () => {
  it('drops undefined values but leaves Firestore sentinels intact', () => {
    const updatedAt = serverTimestamp();
    const result = stripUndefinedDeep({ a: { b: undefined, c: 1 }, updatedAt });
    assert.deepEqual(result.a, { c: 1 });
    assert.equal(result.updatedAt, updatedAt);
  });
});

describe('City map visit frequency', () => {
  it('syncs a valid choice and drops an unknown one', () => {
    const sync = (visitFrequency: unknown) =>
      sanitizePlaceForCloudSync(makePlace({ visitFrequency } as Partial<SavedPlace>)).record;
    assert.equal(sync('weekly').visitFrequency, 'weekly');
    assert.equal('visitFrequency' in sync('hourly'), false);
    assert.equal('visitFrequency' in sync(undefined), false);
  });
});
