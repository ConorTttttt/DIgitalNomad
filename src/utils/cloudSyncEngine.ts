import { VISIT_FREQUENCIES } from './cityMap';
import { readDeviceOnlyRecords } from './deviceOnlyRecords';
import type {
  Destination,
  ExchangeRatesConfig,
  ExpenseItem,
  GooglePlaceReference,
  LifestylePlan,
  NomadAppState,
  PlaceCollection,
  PlaceCoordinatesOrigin,
  SavedPlace,
  Trip,
  UserPreferences,
  ResearchItem,
  VisaStayLog,
} from '../types/nomad';
import { CURRENT_SCHEMA_VERSION } from '../services/storageAdapter';
import { isSafeHttpUrl } from './linkParser';

export type SyncEntityType =
  | 'settings'
  | 'destinationMeta'
  | 'customDestinations'
  | 'savedPlaces'
  | 'collections'
  | 'lifestylePlans'
  | 'trips'
  | 'expenses'
  | 'visaLogs'
  | 'researchItems';

export type ConflictResolutionStrategy = 'keep_local' | 'keep_cloud' | 'keep_both';

export interface CloudRecordMeta {
  id: string;
  deleted: boolean;
  clientUpdatedAt: string;
}

export interface CloudSettingsRecord {
  id: string;
  theme: 'light' | 'dark';
  schemaVersion: number;
  preferences: UserPreferences;
  exchangeRates: ExchangeRatesConfig;
  clientUpdatedAt: string;
}

export interface CloudDestinationMetaRecord extends CloudRecordMeta {
  destinationId: string;
  saved: boolean;
  personalNotes: string;
}

export interface CloudCustomDestinationRecord extends CloudRecordMeta {
  city: string;
  country: string;
  continent: Destination['continent'];
  timeZone: string;
  lat: number;
  lng: number;
  summary: string;
  dataStatus: Destination['dataStatus'];
  payload: Destination;
}

export type CloudSavedPlaceRecord = Omit<SavedPlace, 'createdAt' | 'updatedAt'> &
  CloudRecordMeta;

export type CloudCollectionRecord = Omit<PlaceCollection, 'createdAt' | 'updatedAt'> &
  CloudRecordMeta;

export type CloudLifestylePlanRecord = Omit<LifestylePlan, 'createdAt' | 'updatedAt'> &
  CloudRecordMeta;

export type CloudTripRecord = Omit<Trip, 'expenses' | 'createdAt' | 'updatedAt'> &
  CloudRecordMeta;

export type CloudExpenseRecord = ExpenseItem &
  CloudRecordMeta & {
    tripId: string;
  };

export type CloudVisaLogRecord = VisaStayLog & CloudRecordMeta;
export type CloudResearchItemRecord = ResearchItem & CloudRecordMeta;

export interface CloudSnapshot {
  hasRemoteProfile: boolean;
  settings: CloudSettingsRecord | null;
  destinationMeta: Record<string, CloudDestinationMetaRecord>;
  customDestinations: Record<string, CloudCustomDestinationRecord>;
  savedPlaces: Record<string, CloudSavedPlaceRecord>;
  collections: Record<string, CloudCollectionRecord>;
  lifestylePlans: Record<string, CloudLifestylePlanRecord>;
  trips: Record<string, CloudTripRecord>;
  expenses: Record<string, CloudExpenseRecord>;
  visaLogs: Record<string, CloudVisaLogRecord>;
  researchItems: Record<string, CloudResearchItemRecord>;
}

export interface LocalTombstones {
  destinationMeta: Record<string, string>;
  customDestinations: Record<string, string>;
  savedPlaces: Record<string, string>;
  collections: Record<string, string>;
  lifestylePlans: Record<string, string>;
  trips: Record<string, string>;
  expenses: Record<string, string>;
  visaLogs: Record<string, string>;
  researchItems: Record<string, string>;
}

export interface SyncConflict {
  key: string; // `${entityType}:${id}`
  entityType: SyncEntityType;
  id: string;
  label: string;
  localUpdatedAt: string;
  cloudUpdatedAt: string;
  localSummary: string;
  cloudSummary: string;
  recommended: ConflictResolutionStrategy;
  localRecord: unknown;
  cloudRecord: unknown;
}

export interface DuplicateMatchItem {
  entityType: 'savedPlaces' | 'collections';
  localId: string;
  cloudId: string;
  localLabel: string;
  cloudLabel: string;
  reason: string;
}

export interface CloudMigrationPreview {
  hasRemoteData: boolean;
  localOnlyCounts: Record<SyncEntityType, number>;
  remoteOnlyCounts: Record<SyncEntityType, number>;
  identicalCount: number;
  demoRecordsSkipped: number;
  restrictedFieldsExcludedCount: number;
  duplicates: DuplicateMatchItem[];
  conflicts: SyncConflict[];
  totalToUpload: number;
  totalToDownload: number;
}

export interface SyncChangeSet {
  settings?: CloudSettingsRecord;
  destinationMeta: CloudDestinationMetaRecord[];
  customDestinations: CloudCustomDestinationRecord[];
  savedPlaces: CloudSavedPlaceRecord[];
  collections: CloudCollectionRecord[];
  lifestylePlans: CloudLifestylePlanRecord[];
  trips: CloudTripRecord[];
  expenses: CloudExpenseRecord[];
  visaLogs: CloudVisaLogRecord[];
  researchItems: CloudResearchItemRecord[];
}

export function createEmptyTombstones(): LocalTombstones {
  return {
    destinationMeta: {},
    customDestinations: {},
    savedPlaces: {},
    collections: {},
    lifestylePlans: {},
    trips: {},
    expenses: {},
    visaLogs: {},
    researchItems: {},
  };
}

export function createEmptyCloudSnapshot(): CloudSnapshot {
  return {
    hasRemoteProfile: false,
    settings: null,
    destinationMeta: {},
    customDestinations: {},
    savedPlaces: {},
    collections: {},
    lifestylePlans: {},
    trips: {},
    expenses: {},
    visaLogs: {},
    researchItems: {},
  };
}

export function createEmptyChangeSet(): SyncChangeSet {
  return {
    destinationMeta: [],
    customDestinations: [],
    savedPlaces: [],
    collections: [],
    lifestylePlans: [],
    trips: [],
    expenses: [],
    visaLogs: [],
    researchItems: [],
  };
}

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const ALLOWED_CLOUD_COORD_ORIGINS = new Set<PlaceCoordinatesOrigin>([
  'user_manual',
  'osm_pin',
  'url_extract',
  'takeout_import',
  'mymaps_import',
  'demo_seed',
]);

/**
 * Guarantees every Firestore document ID matches `^[a-zA-Z0-9_\-]+$` (1..128 chars).
 */
export function toValidFirestoreDocId(raw: string, fallbackPrefix = 'rec'): string {
  if (VALID_DOC_ID_RE.test(raw)) return raw;
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}-${Date.now()}`;
}

/**
 * Recursively removes `undefined` properties so Firestore writes never fail on undefined keys.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  // Only plain objects: rebuilding a Firestore sentinel such as serverTimestamp() breaks it.
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function clampString(val: string | undefined, maxLen: number): string | undefined {
  if (val === undefined) return undefined;
  return val.length > maxLen ? val.slice(0, maxLen) : val;
}

function normalizeIsoTimestamp(value?: string): string {
  if (value && value.length >= 10 && value.length <= 40 && !Number.isNaN(Date.parse(value))) {
    return value;
  }
  return new Date().toISOString();
}

/**
 * Detects whether a SavedPlace carries coordinates or metadata sourced from restricted
 * third-party APIs (specifically Google Places API (New)) that must NEVER be persisted
 * to Cloud Firestore.
 */
export function hasRestrictedThirdPartyCoordinates(place: SavedPlace): boolean {
  if (place.coordinatesOrigin === 'google_places_api') return true;
  if (
    !place.coordinatesOrigin &&
    typeof place.source === 'string' &&
    place.source.toLowerCase().includes('google places api')
  ) {
    return true;
  }
  return false;
}

function sanitizeGoogleReference(ref?: GooglePlaceReference): GooglePlaceReference | undefined {
  if (!ref || !ref.placeId) return undefined;
  const allowedVia: GooglePlaceReference['verifiedVia'][] = [
    'places_api_new',
    'google_maps_url',
    'takeout_import',
    'mymaps_import',
    'manual',
  ];
  const out: GooglePlaceReference = {
    placeId: ref.placeId.slice(0, 256),
    linkedAt: normalizeIsoTimestamp(ref.linkedAt),
    verifiedVia: allowedVia.includes(ref.verifiedVia) ? ref.verifiedVia : 'manual',
  };
  if (ref.googleMapsUri && typeof ref.googleMapsUri === 'string') {
    out.googleMapsUri = ref.googleMapsUri.slice(0, 1000);
  }
  return out;
}

/**
 * Pure compliance sanitiser run BEFORE every Firestore SavedPlace write.
 * - Strips restricted third-party API coordinates (`google_places_api`).
 * - Preserves durable ToS-exempt `googlePlaceId`, official `googleMapsUri`, and all
 *   user-owned fields (notes, links, collections, user OSM/manual/Takeout/My Maps pins).
 * - Enforces explicit allowed `coordinatesOrigin` whenever `lat`/`lng` are present.
 * - Clamps field lengths and array sizes to match `firestore.rules`.
 */
export function sanitizePlaceForCloudSync(
  place: SavedPlace,
  deleted = false,
  overrideUpdatedAt?: string
): { record: CloudSavedPlaceRecord; restrictedFieldsExcluded: number } {
  let restrictedFieldsExcluded = 0;
  const hasValidCoords =
    typeof place.lat === 'number' &&
    typeof place.lng === 'number' &&
    Number.isFinite(place.lat) &&
    Number.isFinite(place.lng) &&
    place.lat >= -90 &&
    place.lat <= 90 &&
    place.lng >= -180 &&
    place.lng <= 180;

  const isRestrictedCoords = hasRestrictedThirdPartyCoordinates(place);

  let safeLat: number | undefined;
  let safeLng: number | undefined;
  let safeOrigin: PlaceCoordinatesOrigin | undefined;

  if (isRestrictedCoords) {
    if (hasValidCoords) restrictedFieldsExcluded += 1;
    // Strip restricted Google Places API lat/lng and origin before cloud sync
    safeLat = undefined;
    safeLng = undefined;
    safeOrigin = undefined;
  } else if (hasValidCoords) {
    safeLat = place.lat;
    safeLng = place.lng;
    safeOrigin =
      place.coordinatesOrigin && ALLOWED_CLOUD_COORD_ORIGINS.has(place.coordinatesOrigin)
        ? place.coordinatesOrigin
        : place.isDemonstration
          ? 'demo_seed'
          : 'user_manual';
  }

  // Strip any disallowed unknown/third-party cached keys by explicitly constructing the record
  const rawRecord: CloudSavedPlaceRecord = {
    id: toValidFirestoreDocId(place.id, 'place'),
    name: clampString(place.name || 'Untitled Place', 200) || 'Untitled Place',
    category: place.category,
    customCategoryLabel: clampString(place.customCategoryLabel, 80),
    country: clampString(place.country || '', 120) || '',
    city: clampString(place.city || '', 120) || '',
    destinationId: clampString(place.destinationId, 128),
    neighbourhood: clampString(place.neighbourhood, 120),
    address: clampString(place.address, 400),
    lat: safeLat,
    lng: safeLng,
    coordinatesOrigin: safeOrigin,
    googlePlaceId: clampString(place.googlePlaceId, 256),
    googleReference: sanitizeGoogleReference(place.googleReference),
    website: clampString(place.website, 1000),
    providerLinks: (place.providerLinks || []).slice(0, 30),
    photoUrls: (place.photoUrls || []).slice(0, 20),
    notes: clampString(place.notes || '', 10000) || '',
    price:
      typeof place.price === 'number' && Number.isFinite(place.price) && place.price >= 0
        ? Math.min(place.price, 100000000)
        : undefined,
    priceCurrency: place.priceCurrency || 'GBP',
    pricingFrequency: place.pricingFrequency || 'unknown',
    datePrices: (place.datePrices || []).slice(0, 30),
    openingHours: clampString(place.openingHours, 300),
    tags: (place.tags || []).slice(0, 30),
    personalRating:
      typeof place.personalRating === 'number' &&
      place.personalRating >= 1 &&
      place.personalRating <= 5
        ? place.personalRating
        : undefined,
    visitFrequency: VISIT_FREQUENCIES.some((f) => f.id === place.visitFrequency)
      ? place.visitFrequency
      : undefined,
    source: clampString(place.source || 'User entry', 200) || 'User entry',
    lastVerifiedDate: clampString(place.lastVerifiedDate, 40),
    priority: place.priority || 'medium',
    status: place.status || 'interested',
    collectionIds: (place.collectionIds || []).slice(0, 50),
    tripIds: (place.tripIds || []).slice(0, 50),
    isDemonstration: place.isDemonstration,
    coworkingDetails: place.coworkingDetails,
    gymDetails: place.gymDetails,
    accommodationDetails: place.accommodationDetails,
    deleted,
    clientUpdatedAt: normalizeIsoTimestamp(overrideUpdatedAt || place.updatedAt || place.createdAt),
  };

  return {
    record: stripUndefinedDeep(rawRecord),
    restrictedFieldsExcluded,
  };
}

export function sanitizeCollectionForCloudSync(
  collection: PlaceCollection,
  deleted = false,
  overrideUpdatedAt?: string
): CloudCollectionRecord {
  return stripUndefinedDeep({
    id: toValidFirestoreDocId(collection.id, 'col'),
    name: clampString(collection.name || 'Untitled Collection', 150) || 'Untitled Collection',
    description: clampString(collection.description, 1000),
    destinationId: clampString(collection.destinationId, 128),
    deleted,
    clientUpdatedAt: normalizeIsoTimestamp(
      overrideUpdatedAt || collection.updatedAt || collection.createdAt
    ),
  });
}

export function sanitizeLifestylePlanForCloudSync(
  plan: LifestylePlan,
  deleted = false,
  overrideUpdatedAt?: string
): CloudLifestylePlanRecord {
  return stripUndefinedDeep({
    id: toValidFirestoreDocId(plan.id, 'plan'),
    name: clampString(plan.name || 'Lifestyle Plan', 160) || 'Lifestyle Plan',
    destinationId: clampString(plan.destinationId || 'unknown', 128) || 'unknown',
    city: clampString(plan.city || 'Unknown', 120) || 'Unknown',
    country: clampString(plan.country || 'Unknown', 120) || 'Unknown',
    description: clampString(plan.description, 2000),
    isPreferred: plan.isPreferred,
    items: (plan.items || []).slice(0, 100),
    backupAccommodationPlaceId: clampString(plan.backupAccommodationPlaceId, 128),
    backupCoworkingPlaceId: clampString(plan.backupCoworkingPlaceId, 128),
    isDemonstration: plan.isDemonstration,
    deleted,
    clientUpdatedAt: normalizeIsoTimestamp(overrideUpdatedAt || plan.updatedAt || plan.createdAt),
  });
}

export function sanitizeTripForCloudSync(
  trip: Trip,
  deleted = false,
  overrideUpdatedAt?: string
): CloudTripRecord {
  return stripUndefinedDeep({
    id: toValidFirestoreDocId(trip.id, 'trip'),
    name: clampString(trip.name || 'Untitled Trip', 160) || 'Untitled Trip',
    description: clampString(trip.description, 2000),
    stays: (trip.stays || []).slice(0, 60),
    isDemonstration: trip.isDemonstration,
    deleted,
    clientUpdatedAt: normalizeIsoTimestamp(overrideUpdatedAt || trip.updatedAt || trip.createdAt),
  });
}

export function sanitizeExpenseForCloudSync(
  tripId: string,
  expense: ExpenseItem,
  deleted = false,
  overrideUpdatedAt?: string
): CloudExpenseRecord {
  return stripUndefinedDeep({
    id: toValidFirestoreDocId(expense.id, 'exp'),
    tripId: toValidFirestoreDocId(tripId, 'trip'),
    stayId: clampString(expense.stayId || 'general', 128) || 'general',
    category: clampString(expense.category || 'Other', 80) || 'Other',
    description: clampString(expense.description || 'Expense', 500) || 'Expense',
    amount:
      typeof expense.amount === 'number' && Number.isFinite(expense.amount) && expense.amount >= 0
        ? Math.min(expense.amount, 100000000)
        : 0,
    currency: expense.currency || 'GBP',
    date: clampString(expense.date || new Date().toISOString().slice(0, 10), 40) || '2026-01-01',
    deleted,
    clientUpdatedAt: normalizeIsoTimestamp(overrideUpdatedAt),
  });
}

export function sanitizeVisaLogForCloudSync(
  log: VisaStayLog,
  deleted = false,
  overrideUpdatedAt?: string
): CloudVisaLogRecord {
  return stripUndefinedDeep({
    id: toValidFirestoreDocId(log.id, 'visa'),
    country: clampString(log.country || 'Unknown', 120) || 'Unknown',
    destinationId: clampString(log.destinationId, 128),
    entryDate: clampString(log.entryDate || '2026-01-01', 40) || '2026-01-01',
    exitDate: clampString(log.exitDate || '2026-01-01', 40) || '2026-01-01',
    countingRule: log.countingRule || 'per_entry',
    maxAllowedDays: Math.max(1, Math.min(366, Math.round(log.maxAllowedDays || 30))),
    notes: clampString(log.notes, 2000),
    deleted,
    clientUpdatedAt: normalizeIsoTimestamp(overrideUpdatedAt),
  });
}

export function sanitizeResearchItemForCloudSync(
  item: ResearchItem,
  deleted = false,
  overrideUpdatedAt?: string
): CloudResearchItemRecord {
  return {
    id: toValidFirestoreDocId(item.id, 'research'),
    title: (item.title || 'Untitled').slice(0, 300),
    url: isSafeHttpUrl(item.url || '') ? new URL(item.url.trim()).href.slice(0, 2000) : '',
    notes: (item.notes || '').slice(0, 5000),
    country: (item.country || '').slice(0, 120),
    destinationId: (item.destinationId || '').slice(0, 128),
    addedAt: normalizeIsoTimestamp(item.addedAt),
    deleted,
    clientUpdatedAt: normalizeIsoTimestamp(overrideUpdatedAt),
  };
}

export function sanitizeCustomDestinationForCloudSync(
  dest: Destination,
  deleted = false,
  overrideUpdatedAt?: string
): CloudCustomDestinationRecord {
  return stripUndefinedDeep({
    id: toValidFirestoreDocId(dest.id, 'dest'),
    city: clampString(dest.city || 'Custom City', 120) || 'Custom City',
    country: clampString(dest.country || 'Unknown', 120) || 'Unknown',
    continent: dest.continent || 'Exploratory',
    timeZone: clampString(dest.timeZone || 'UTC', 80) || 'UTC',
    lat: Number.isFinite(dest.lat) ? Math.max(-90, Math.min(90, dest.lat)) : 0,
    lng: Number.isFinite(dest.lng) ? Math.max(-180, Math.min(180, dest.lng)) : 0,
    summary: clampString(dest.summary || '', 4000) || '',
    dataStatus: dest.dataStatus === 'demonstration' ? 'demonstration' : 'awaiting_research',
    payload: stripUndefinedDeep(dest),
    deleted,
    clientUpdatedAt: normalizeIsoTimestamp(overrideUpdatedAt || dest.updatedAt || dest.createdAt),
  });
}

export function sanitizeSettingsForCloudSync(
  state: NomadAppState,
  overrideUpdatedAt?: string
): CloudSettingsRecord {
  const isManualFx =
    state.exchangeRates.exchangeRateSource === 'manual' || state.exchangeRates.mode === 'manual';
  const firestoreExchangeRates: ExchangeRatesConfig = {
    mode: isManualFx ? 'manual' : 'demonstration',
    lastUpdated: clampString(state.exchangeRates.lastUpdated || '2026-03-01', 40) || '2026-03-01',
    ratesFromGBP: stripUndefinedDeep(state.exchangeRates.ratesFromGBP),
  };

  return stripUndefinedDeep({
    id: 'preferences',
    theme: state.theme === 'dark' ? 'dark' : 'light',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    preferences: stripUndefinedDeep(state.preferences),
    exchangeRates: firestoreExchangeRates,
    clientUpdatedAt: normalizeIsoTimestamp(overrideUpdatedAt || state.preferences.updatedAt),
  });
}

/**
 * Converts a local NomadAppState into a complete CloudSnapshot representation
 * (applying compliance sanitisation to every record).
 */
export function buildLocalCloudSnapshot(
  state: NomadAppState,
  tombstones: LocalTombstones = createEmptyTombstones(),
  options: { excludeDemoData?: boolean } = {}
): { snapshot: CloudSnapshot; restrictedFieldsExcludedCount: number; demoRecordsSkipped: number } {
  const snapshot = createEmptyCloudSnapshot();
  let restrictedFieldsExcludedCount = 0;
  let demoRecordsSkipped = 0;
  const excludeDemo = Boolean(options.excludeDemoData);

  snapshot.settings = sanitizeSettingsForCloudSync(state);

  // Destination metadata (saved flags + notes)
  const destIds = new Set<string>([
    ...state.savedDestinationIds,
    ...Object.keys(state.destinationNotes),
    ...Object.keys(tombstones.destinationMeta),
  ]);
  for (const destId of destIds) {
    const safeId = toValidFirestoreDocId(destId, 'dest');
    const saved = state.savedDestinationIds.includes(destId);
    const personalNotes = (state.destinationNotes[destId] || '').slice(0, 10000);
    const tombstoneTime = tombstones.destinationMeta[safeId];
    const deleted = !saved && personalNotes.trim().length === 0 && Boolean(tombstoneTime);
    snapshot.destinationMeta[safeId] = {
      id: safeId,
      destinationId: safeId,
      saved,
      personalNotes,
      deleted,
      clientUpdatedAt: normalizeIsoTimestamp(tombstoneTime || state.preferences.updatedAt),
    };
  }

  for (const dest of state.customDestinations) {
    const rec = sanitizeCustomDestinationForCloudSync(dest, false);
    snapshot.customDestinations[rec.id] = rec;
  }

  for (const place of state.savedPlaces) {
    if (excludeDemo && place.isDemonstration) {
      demoRecordsSkipped += 1;
      continue;
    }
    const { record, restrictedFieldsExcluded } = sanitizePlaceForCloudSync(place, false);
    restrictedFieldsExcludedCount += restrictedFieldsExcluded;
    snapshot.savedPlaces[record.id] = record;
  }

  for (const col of state.collections) {
    if (excludeDemo && col.id.startsWith('col-') && (col.id === 'col-chiang-mai-base' || col.id === 'col-beach-bases')) {
      demoRecordsSkipped += 1;
      continue;
    }
    const rec = sanitizeCollectionForCloudSync(col, false);
    snapshot.collections[rec.id] = rec;
  }

  for (const plan of state.lifestylePlans) {
    if (excludeDemo && plan.isDemonstration) {
      demoRecordsSkipped += 1;
      continue;
    }
    const rec = sanitizeLifestylePlanForCloudSync(plan, false);
    snapshot.lifestylePlans[rec.id] = rec;
  }

  for (const trip of state.trips) {
    if (excludeDemo && trip.isDemonstration) {
      demoRecordsSkipped += 1;
      continue;
    }
    const tripRec = sanitizeTripForCloudSync(trip, false);
    snapshot.trips[tripRec.id] = tripRec;
    for (const exp of trip.expenses || []) {
      const expRec = sanitizeExpenseForCloudSync(tripRec.id, exp, false, trip.updatedAt);
      snapshot.expenses[expRec.id] = expRec;
    }
  }

  for (const log of state.visaLogs) {
    const rec = sanitizeVisaLogForCloudSync(log, false);
    snapshot.visaLogs[rec.id] = rec;
  }

  for (const item of state.researchItems) {
    const rec = sanitizeResearchItemForCloudSync(item);
    snapshot.researchItems[rec.id] = rec;
  }

  return { snapshot, restrictedFieldsExcludedCount, demoRecordsSkipped };
}

function stableContentSignature(obj: unknown): string {
  const stripMeta = (val: unknown): unknown => {
    if (Array.isArray(val)) return val.map(stripMeta);
    if (val && typeof val === 'object') {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(val as Record<string, unknown>).sort()) {
        if (k === 'clientUpdatedAt' || k === 'createdAt' || k === 'updatedAt' || k === 'ownerId') {
          continue;
        }
        const v = (val as Record<string, unknown>)[k];
        if (v !== undefined) out[k] = stripMeta(v);
      }
      return out;
    }
    return val;
  };
  return JSON.stringify(stripMeta(obj));
}

function normText(v?: string): string {
  return (v || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function summarizeRecord(entityType: SyncEntityType, rec: Record<string, unknown>): string {
  switch (entityType) {
    case 'savedPlaces': {
      const bits = [rec.name, rec.city, rec.status, rec.price ? `${rec.priceCurrency || ''} ${rec.price}` : '']
        .filter(Boolean)
        .join(' · ');
      const notes = typeof rec.notes === 'string' && rec.notes ? ` — "${rec.notes.slice(0, 60)}"` : '';
      return `${bits}${notes}`;
    }
    case 'collections':
      return `${rec.name || 'Collection'}${rec.description ? ` — ${String(rec.description).slice(0, 60)}` : ''}`;
    case 'trips':
      return `${rec.name || 'Trip'} (${Array.isArray(rec.stays) ? rec.stays.length : 0} stays)`;
    case 'expenses':
      return `${rec.description || 'Expense'} · ${rec.currency || ''} ${rec.amount ?? 0} (${rec.date || ''})`;
    case 'lifestylePlans':
      return `${rec.name || 'Plan'} · ${rec.city || ''} (${Array.isArray(rec.items) ? rec.items.length : 0} items)`;
    case 'destinationMeta':
      return `${rec.saved ? 'Saved destination' : 'Unsaved'}${rec.personalNotes ? ` · Note: "${String(rec.personalNotes).slice(0, 60)}"` : ''}`;
    case 'customDestinations':
      return `${rec.city || ''}, ${rec.country || ''}`;
    case 'visaLogs':
      return `${rec.country || ''} (${rec.entryDate || ''} → ${rec.exitDate || ''})`;
    case 'researchItems':
      return `${rec.title || ''}${rec.country ? ` · ${rec.country}` : ''}`;
    case 'settings': {
      const prefs = (rec.preferences as Partial<UserPreferences>) || {};
      return `${prefs.name || 'Profile'} · ${prefs.employerTimeZone || ''} · ${prefs.preferredCurrency || ''} ${prefs.monthlyBudget || ''}`;
    }
  }
}

function labelForRecord(entityType: SyncEntityType, id: string, rec: Record<string, unknown>): string {
  if (entityType === 'settings') return 'Profile & Preferences';
  if (entityType === 'destinationMeta') return `Destination: ${String(rec.destinationId || id)}`;
  if (entityType === 'visaLogs') return `Visa log: ${String(rec.country || id)}`;
  if (entityType === 'researchItems') return `Research: ${String(rec.title || id)}`;
  if (entityType === 'expenses') return `Expense: ${String(rec.description || id)}`;
  if (entityType === 'customDestinations') return `Destination: ${String(rec.city || id)}`;
  return String(rec.name || id);
}

/**
 * Builds a complete, honest preview before enabling cloud sync or migrating local data.
 * Detects local-only uploads, remote-only downloads, cross-ID duplicates, and field conflicts
 * without mutating any local or remote state.
 */
export function buildCloudMigrationPreview(
  localState: NomadAppState,
  remoteSnapshot: CloudSnapshot,
  options: { excludeDemoData?: boolean; tombstones?: LocalTombstones } = {}
): CloudMigrationPreview {
  const { snapshot: localSnapshot, restrictedFieldsExcludedCount, demoRecordsSkipped } =
    buildLocalCloudSnapshot(localState, options.tombstones, {
      excludeDemoData: options.excludeDemoData,
    });

  const localOnlyCounts: Record<SyncEntityType, number> = {
    settings: 0,
    destinationMeta: 0,
    customDestinations: 0,
    savedPlaces: 0,
    collections: 0,
    lifestylePlans: 0,
    trips: 0,
    expenses: 0,
    visaLogs: 0,
    researchItems: 0,
  };
  const remoteOnlyCounts: Record<SyncEntityType, number> = {
    settings: 0,
    destinationMeta: 0,
    customDestinations: 0,
    savedPlaces: 0,
    collections: 0,
    lifestylePlans: 0,
    trips: 0,
    expenses: 0,
    visaLogs: 0,
    researchItems: 0,
  };

  let identicalCount = 0;
  const conflicts: SyncConflict[] = [];
  const duplicates: DuplicateMatchItem[] = [];

  // 1. Settings comparison
  if (localSnapshot.settings && !remoteSnapshot.settings) {
    localOnlyCounts.settings = 1;
  } else if (!localSnapshot.settings && remoteSnapshot.settings) {
    remoteOnlyCounts.settings = 1;
  } else if (localSnapshot.settings && remoteSnapshot.settings) {
    if (stableContentSignature(localSnapshot.settings) === stableContentSignature(remoteSnapshot.settings)) {
      identicalCount += 1;
    } else {
      const localTs = Date.parse(localSnapshot.settings.clientUpdatedAt) || 0;
      const cloudTs = Date.parse(remoteSnapshot.settings.clientUpdatedAt) || 0;
      conflicts.push({
        key: 'settings:preferences',
        entityType: 'settings',
        id: 'preferences',
        label: 'Profile & Preferences',
        localUpdatedAt: localSnapshot.settings.clientUpdatedAt,
        cloudUpdatedAt: remoteSnapshot.settings.clientUpdatedAt,
        localSummary: summarizeRecord('settings', localSnapshot.settings as unknown as Record<string, unknown>),
        cloudSummary: summarizeRecord('settings', remoteSnapshot.settings as unknown as Record<string, unknown>),
        recommended: localTs >= cloudTs ? 'keep_local' : 'keep_cloud',
        localRecord: localSnapshot.settings,
        cloudRecord: remoteSnapshot.settings,
      });
    }
  }

  // 2. Duplicate detection across different IDs for savedPlaces & collections
  const remoteActivePlaces = Object.values(remoteSnapshot.savedPlaces).filter((p) => !p.deleted);
  const localDuplicatePlaceIds = new Set<string>();
  for (const localPlace of Object.values(localSnapshot.savedPlaces)) {
    if (localPlace.deleted || remoteSnapshot.savedPlaces[localPlace.id]) continue;
    const match = remoteActivePlaces.find((rp) => {
      if (localPlace.googlePlaceId && rp.googlePlaceId && localPlace.googlePlaceId === rp.googlePlaceId) {
        return true;
      }
      return (
        normText(localPlace.name) !== '' &&
        normText(localPlace.name) === normText(rp.name) &&
        normText(localPlace.city) === normText(rp.city)
      );
    });
    if (match) {
      localDuplicatePlaceIds.add(localPlace.id);
      duplicates.push({
        entityType: 'savedPlaces',
        localId: localPlace.id,
        cloudId: match.id,
        localLabel: `${localPlace.name} (${localPlace.city})`,
        cloudLabel: `${match.name} (${match.city})`,
        reason:
          localPlace.googlePlaceId && match.googlePlaceId === localPlace.googlePlaceId
            ? 'Matching Google Place ID'
            : 'Matching place name and city',
      });
    }
  }

  const remoteActiveCollections = Object.values(remoteSnapshot.collections).filter((c) => !c.deleted);
  const localDuplicateColIds = new Set<string>();
  for (const localCol of Object.values(localSnapshot.collections)) {
    if (localCol.deleted || remoteSnapshot.collections[localCol.id]) continue;
    const match = remoteActiveCollections.find((rc) => normText(rc.name) === normText(localCol.name));
    if (match) {
      localDuplicateColIds.add(localCol.id);
      duplicates.push({
        entityType: 'collections',
        localId: localCol.id,
        cloudId: match.id,
        localLabel: localCol.name,
        cloudLabel: match.name,
        reason: 'Matching collection name',
      });
    }
  }

  // 3. Compare record maps
  const mapEntities: Exclude<SyncEntityType, 'settings'>[] = [
    'destinationMeta',
    'customDestinations',
    'savedPlaces',
    'collections',
    'lifestylePlans',
    'trips',
    'expenses',
    'visaLogs',
    'researchItems',
  ];

  for (const entityType of mapEntities) {
    const localMap = localSnapshot[entityType] as Record<string, CloudRecordMeta>;
    const remoteMap = remoteSnapshot[entityType] as Record<string, CloudRecordMeta>;
    const allIds = new Set<string>([...Object.keys(localMap), ...Object.keys(remoteMap)]);

    for (const id of allIds) {
      const localRec = localMap[id];
      const remoteRec = remoteMap[id];

      if (localRec && !remoteRec) {
        if (localRec.deleted) continue;
        if (entityType === 'savedPlaces' && localDuplicatePlaceIds.has(id)) continue;
        if (entityType === 'collections' && localDuplicateColIds.has(id)) continue;
        localOnlyCounts[entityType] += 1;
      } else if (!localRec && remoteRec) {
        if (remoteRec.deleted) continue;
        remoteOnlyCounts[entityType] += 1;
      } else if (localRec && remoteRec) {
        if (localRec.deleted && remoteRec.deleted) {
          identicalCount += 1;
          continue;
        }
        if (stableContentSignature(localRec) === stableContentSignature(remoteRec)) {
          identicalCount += 1;
        } else {
          const localTs = Date.parse(localRec.clientUpdatedAt) || 0;
          const cloudTs = Date.parse(remoteRec.clientUpdatedAt) || 0;
          conflicts.push({
            key: `${entityType}:${id}`,
            entityType,
            id,
            label: labelForRecord(
              entityType,
              id,
              (localRec.deleted ? remoteRec : localRec) as unknown as Record<string, unknown>
            ),
            localUpdatedAt: localRec.clientUpdatedAt,
            cloudUpdatedAt: remoteRec.clientUpdatedAt,
            localSummary: localRec.deleted
              ? 'Deleted locally'
              : summarizeRecord(entityType, localRec as unknown as Record<string, unknown>),
            cloudSummary: remoteRec.deleted
              ? 'Deleted in cloud'
              : summarizeRecord(entityType, remoteRec as unknown as Record<string, unknown>),
            recommended: localTs >= cloudTs ? 'keep_local' : 'keep_cloud',
            localRecord: localRec,
            cloudRecord: remoteRec,
          });
        }
      }
    }
  }

  const totalToUpload = Object.values(localOnlyCounts).reduce((a, b) => a + b, 0);
  const totalToDownload = Object.values(remoteOnlyCounts).reduce((a, b) => a + b, 0);

  return {
    hasRemoteData:
      remoteSnapshot.hasRemoteProfile ||
      Boolean(remoteSnapshot.settings) ||
      totalToDownload > 0 ||
      conflicts.length > 0 ||
      identicalCount > 0,
    localOnlyCounts,
    remoteOnlyCounts,
    identicalCount,
    demoRecordsSkipped,
    restrictedFieldsExcludedCount,
    duplicates,
    conflicts,
    totalToUpload,
    totalToDownload,
  };
}

/**
 * Rebuilds a NomadAppState from a CloudSnapshot while preserving schema version
 * and active local preferences fallback.
 */
export function reconstructStateFromCloudSnapshot(
  snapshot: CloudSnapshot,
  fallbackState: NomadAppState
): NomadAppState {
  const settings = snapshot.settings;

  const savedDestinationIds: string[] = [];
  const destinationNotes: Record<string, string> = {};
  for (const meta of Object.values(snapshot.destinationMeta)) {
    if (meta.deleted) continue;
    if (meta.saved) savedDestinationIds.push(meta.destinationId);
    if (meta.personalNotes && meta.personalNotes.trim().length > 0) {
      destinationNotes[meta.destinationId] = meta.personalNotes;
    }
  }

  const customDestinations: Destination[] = Object.values(snapshot.customDestinations)
    .filter((d) => !d.deleted)
    .map((d) => ({
      ...d.payload,
      id: d.id,
      updatedAt: d.clientUpdatedAt,
    }));

  const savedPlaces: SavedPlace[] = Object.values(snapshot.savedPlaces)
    .filter((p) => !p.deleted)
    .map((p) => {
      const { deleted: _deleted, clientUpdatedAt, ...rest } = p;
      return {
        ...rest,
        createdAt: clientUpdatedAt,
        updatedAt: clientUpdatedAt,
      };
    })
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

  const collections: PlaceCollection[] = Object.values(snapshot.collections)
    .filter((c) => !c.deleted)
    .map((c) => {
      const { deleted: _deleted, clientUpdatedAt, ...rest } = c;
      return {
        ...rest,
        createdAt: clientUpdatedAt,
        updatedAt: clientUpdatedAt,
      };
    });

  const lifestylePlans: LifestylePlan[] = Object.values(snapshot.lifestylePlans)
    .filter((p) => !p.deleted)
    .map((p) => {
      const { deleted: _deleted, clientUpdatedAt, ...rest } = p;
      return {
        ...rest,
        createdAt: clientUpdatedAt,
        updatedAt: clientUpdatedAt,
      };
    });

  // Group non-deleted expenses by tripId
  const expensesByTrip = new Map<string, ExpenseItem[]>();
  for (const exp of Object.values(snapshot.expenses)) {
    if (exp.deleted) continue;
    const list = expensesByTrip.get(exp.tripId) || [];
    list.push({
      id: exp.id,
      stayId: exp.stayId,
      category: exp.category,
      description: exp.description,
      amount: exp.amount,
      currency: exp.currency,
      date: exp.date,
    });
    expensesByTrip.set(exp.tripId, list);
  }

  const trips: Trip[] = Object.values(snapshot.trips)
    .filter((t) => !t.deleted)
    .map((t) => {
      const { deleted: _deleted, clientUpdatedAt, ...rest } = t;
      const expenses = (expensesByTrip.get(t.id) || []).sort((a, b) =>
        (b.date || '').localeCompare(a.date || '')
      );
      return {
        ...rest,
        expenses,
        createdAt: clientUpdatedAt,
        updatedAt: clientUpdatedAt,
      };
    });

  const visaLogs: VisaStayLog[] = Object.values(snapshot.visaLogs)
    .filter((v) => !v.deleted)
    .map((v) => {
      const { deleted: _deleted, clientUpdatedAt: _ts, ...rest } = v;
      return rest;
    });

  const researchItems: ResearchItem[] = Object.values(snapshot.researchItems)
    .filter((r) => !r.deleted)
    .map(({ deleted: _deleted, clientUpdatedAt: _ts, ...rest }) => rest)
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt));

  return {
    version: CURRENT_SCHEMA_VERSION,
    theme: settings?.theme || fallbackState.theme,
    preferences: settings?.preferences
      ? { ...fallbackState.preferences, ...settings.preferences }
      : fallbackState.preferences,
    exchangeRates: settings?.exchangeRates
      ? settings.exchangeRates.mode === 'manual'
        ? {
            ...fallbackState.exchangeRates,
            ...settings.exchangeRates,
            mode: 'manual',
            exchangeRateSource: 'manual',
            exchangeRatesUpdatedAt:
              fallbackState.exchangeRates.exchangeRateSource === 'manual'
                ? (fallbackState.exchangeRates.exchangeRatesUpdatedAt ?? settings.clientUpdatedAt)
                : settings.clientUpdatedAt,
            ratesFromGBP: {
              ...fallbackState.exchangeRates.ratesFromGBP,
              ...(settings.exchangeRates.ratesFromGBP || {}),
            },
          }
        : fallbackState.exchangeRates.exchangeRateSource === 'live'
          ? fallbackState.exchangeRates
          : {
              ...fallbackState.exchangeRates,
              ...settings.exchangeRates,
              mode: 'demonstration',
              exchangeRateSource: 'demo',
              exchangeRatesUpdatedAt: null,
              ratesFromGBP: {
                ...fallbackState.exchangeRates.ratesFromGBP,
                ...(settings.exchangeRates.ratesFromGBP || {}),
              },
            }
      : fallbackState.exchangeRates,
    savedDestinationIds,
    destinationNotes,
    customDestinations,
    savedPlaces,
    collections,
    lifestylePlans,
    trips,
    visaLogs,
    researchItems,
    // The cloud never holds these, so without this a sync would erase them
    ...readDeviceOnlyRecords(fallbackState),
  };
}

/**
 * Merges local and remote snapshots cleanly using explicit conflict resolutions and
 * duplicate de-duplication, returning:
 * - `mergedState`: the authoritative local NomadAppState
 * - `changesToPush`: ONLY the records that need to be written to Cloud Firestore
 * - `mergedSnapshot`: the unified CloudSnapshot
 */
export function applyMigrationAndMerge(
  localState: NomadAppState,
  remoteSnapshot: CloudSnapshot,
  options: {
    excludeDemoData?: boolean;
    tombstones?: LocalTombstones;
    resolutions?: Record<string, ConflictResolutionStrategy>;
    skipDetectedDuplicates?: boolean;
  } = {}
): {
  mergedState: NomadAppState;
  changesToPush: SyncChangeSet;
  mergedSnapshot: CloudSnapshot;
} {
  const preview = buildCloudMigrationPreview(localState, remoteSnapshot, {
    excludeDemoData: options.excludeDemoData,
    tombstones: options.tombstones,
  });
  const { snapshot: localSnapshot } = buildLocalCloudSnapshot(localState, options.tombstones, {
    excludeDemoData: options.excludeDemoData,
  });

  const resolutions = options.resolutions || {};
  const skipDupes = options.skipDetectedDuplicates !== false;

  const duplicateLocalPlaceMap = new Map<string, string>();
  const duplicateLocalColMap = new Map<string, string>();
  if (skipDupes) {
    for (const d of preview.duplicates) {
      if (d.entityType === 'savedPlaces') duplicateLocalPlaceMap.set(d.localId, d.cloudId);
      if (d.entityType === 'collections') duplicateLocalColMap.set(d.localId, d.cloudId);
    }
  }

  const mergedSnapshot = createEmptyCloudSnapshot();
  mergedSnapshot.hasRemoteProfile = true;
  const changesToPush = createEmptyChangeSet();

  // 1. Settings
  const settingsKey = 'settings:preferences';
  if (localSnapshot.settings && !remoteSnapshot.settings) {
    mergedSnapshot.settings = localSnapshot.settings;
    changesToPush.settings = localSnapshot.settings;
  } else if (!localSnapshot.settings && remoteSnapshot.settings) {
    mergedSnapshot.settings = remoteSnapshot.settings;
  } else if (localSnapshot.settings && remoteSnapshot.settings) {
    if (stableContentSignature(localSnapshot.settings) === stableContentSignature(remoteSnapshot.settings)) {
      mergedSnapshot.settings = remoteSnapshot.settings;
    } else {
      const strategy =
        resolutions[settingsKey] ||
        preview.conflicts.find((c) => c.key === settingsKey)?.recommended ||
        'keep_local';
      if (strategy === 'keep_cloud') {
        mergedSnapshot.settings = remoteSnapshot.settings;
      } else {
        mergedSnapshot.settings = localSnapshot.settings;
        changesToPush.settings = localSnapshot.settings;
      }
    }
  }

  // Helper to remap collection IDs if a local collection matched a cloud duplicate
  const remapCollectionIds = (ids: string[]) =>
    Array.from(new Set(ids.map((cid) => duplicateLocalColMap.get(cid) || cid)));

  // 2. Merge each record-level collection
  const mergeMap = <T extends CloudRecordMeta>(
    entityType: Exclude<SyncEntityType, 'settings'>,
    localMap: Record<string, T>,
    remoteMap: Record<string, T>,
    targetMap: Record<string, T>,
    pushTarget: T[],
    onDuplicateLocal?: (localRec: T, cloudTargetId: string) => void
  ) => {
    const deferredDuplicates: { localRec: T; cloudTargetId: string }[] = [];
    const allIds = new Set<string>([...Object.keys(localMap), ...Object.keys(remoteMap)]);
    for (const id of allIds) {
      const localRec = localMap[id];
      const remoteRec = remoteMap[id];

      if (localRec && !remoteRec) {
        if (localRec.deleted) continue;
        if (entityType === 'savedPlaces' && duplicateLocalPlaceMap.has(id)) {
          deferredDuplicates.push({ localRec, cloudTargetId: duplicateLocalPlaceMap.get(id)! });
          continue;
        }
        if (entityType === 'collections' && duplicateLocalColMap.has(id)) {
          continue;
        }
        targetMap[id] = localRec;
        pushTarget.push(localRec);
      } else if (!localRec && remoteRec) {
        targetMap[id] = remoteRec;
      } else if (localRec && remoteRec) {
        if (stableContentSignature(localRec) === stableContentSignature(remoteRec)) {
          targetMap[id] = remoteRec;
          continue;
        }
        const key = `${entityType}:${id}`;
        const conflict = preview.conflicts.find((c) => c.key === key);
        const strategy = resolutions[key] || conflict?.recommended || 'keep_local';

        if (strategy === 'keep_cloud') {
          targetMap[id] = remoteRec;
        } else if (strategy === 'keep_local') {
          targetMap[id] = localRec;
          pushTarget.push(localRec);
        } else {
          // keep_both: preserve cloud record under original ID + save local variant under a copy ID
          targetMap[id] = remoteRec;
          if (!localRec.deleted) {
            const copyId = toValidFirestoreDocId(`${id}-local-${Date.now().toString(36)}`);
            const copyRec = {
              ...localRec,
              id: copyId,
              ...('name' in localRec && typeof (localRec as { name?: unknown }).name === 'string'
                ? { name: `${(localRec as unknown as { name: string }).name} (Local Copy)`.slice(0, 160) }
                : {}),
              clientUpdatedAt: new Date().toISOString(),
            } as T;
            targetMap[copyId] = copyRec;
            pushTarget.push(copyRec);
          }
        }
      }
    }

    for (const { localRec, cloudTargetId } of deferredDuplicates) {
      onDuplicateLocal?.(localRec, cloudTargetId);
    }
  };

  mergeMap(
    'destinationMeta',
    localSnapshot.destinationMeta,
    remoteSnapshot.destinationMeta,
    mergedSnapshot.destinationMeta,
    changesToPush.destinationMeta
  );
  mergeMap(
    'customDestinations',
    localSnapshot.customDestinations,
    remoteSnapshot.customDestinations,
    mergedSnapshot.customDestinations,
    changesToPush.customDestinations
  );
  mergeMap(
    'collections',
    localSnapshot.collections,
    remoteSnapshot.collections,
    mergedSnapshot.collections,
    changesToPush.collections
  );

  // Merge saved places (if a local duplicate matched a cloud place, non-destructively merge
  // any extra provider links, notes, or collections onto the cloud place rather than duplicating!)
  const remappedLocalPlaces: Record<string, CloudSavedPlaceRecord> = {};
  for (const [id, p] of Object.entries(localSnapshot.savedPlaces)) {
    remappedLocalPlaces[id] = {
      ...p,
      collectionIds: remapCollectionIds(p.collectionIds || []),
    };
  }
  mergeMap(
    'savedPlaces',
    remappedLocalPlaces,
    remoteSnapshot.savedPlaces,
    mergedSnapshot.savedPlaces,
    changesToPush.savedPlaces,
    (localPlace, cloudTargetId) => {
      const existingCloud = mergedSnapshot.savedPlaces[cloudTargetId] || remoteSnapshot.savedPlaces[cloudTargetId];
      if (!existingCloud) return;
      const existingUrls = new Set((existingCloud.providerLinks || []).map((l) => l.url));
      const newLinks = (localPlace.providerLinks || []).filter((l) => !existingUrls.has(l.url));
      const mergedCols = Array.from(
        new Set([...(existingCloud.collectionIds || []), ...(localPlace.collectionIds || [])])
      ).slice(0, 50);
      const mergedNotes =
        localPlace.notes && !existingCloud.notes.includes(localPlace.notes)
          ? `${existingCloud.notes}\n\n[Merged local note]: ${localPlace.notes}`.trim().slice(0, 10000)
          : existingCloud.notes;
      if (newLinks.length > 0 || mergedCols.length !== (existingCloud.collectionIds || []).length || mergedNotes !== existingCloud.notes) {
        const updatedCloud: CloudSavedPlaceRecord = {
          ...existingCloud,
          providerLinks: [...(existingCloud.providerLinks || []), ...newLinks].slice(0, 30),
          collectionIds: mergedCols,
          notes: mergedNotes,
          clientUpdatedAt: new Date().toISOString(),
        };
        mergedSnapshot.savedPlaces[cloudTargetId] = updatedCloud;
        const idx = changesToPush.savedPlaces.findIndex((x) => x.id === cloudTargetId);
        if (idx >= 0) changesToPush.savedPlaces[idx] = updatedCloud;
        else changesToPush.savedPlaces.push(updatedCloud);
      }
    }
  );

  mergeMap(
    'lifestylePlans',
    localSnapshot.lifestylePlans,
    remoteSnapshot.lifestylePlans,
    mergedSnapshot.lifestylePlans,
    changesToPush.lifestylePlans
  );
  mergeMap(
    'trips',
    localSnapshot.trips,
    remoteSnapshot.trips,
    mergedSnapshot.trips,
    changesToPush.trips
  );
  mergeMap(
    'expenses',
    localSnapshot.expenses,
    remoteSnapshot.expenses,
    mergedSnapshot.expenses,
    changesToPush.expenses
  );
  mergeMap(
    'visaLogs',
    localSnapshot.visaLogs,
    remoteSnapshot.visaLogs,
    mergedSnapshot.visaLogs,
    changesToPush.visaLogs
  );
  mergeMap(
    'researchItems',
    localSnapshot.researchItems,
    remoteSnapshot.researchItems,
    mergedSnapshot.researchItems,
    changesToPush.researchItems
  );

  const mergedState = reconstructStateFromCloudSnapshot(mergedSnapshot, localState);

  return { mergedState, changesToPush, mergedSnapshot };
}

/**
 * Reconciles a live remote snapshot update from another device against local state,
 * preserving unsynced offline dirty edits and raising explicit conflicts whenever the
 * same record was modified concurrently on both devices.
 */
export function reconcileLiveRemoteUpdate(
  localState: NomadAppState,
  remoteSnapshot: CloudSnapshot,
  dirtyKeys: Set<string>,
  tombstones: LocalTombstones
): {
  nextState: NomadAppState;
  conflicts: SyncConflict[];
} {
  const { snapshot: localSnapshot } = buildLocalCloudSnapshot(localState, tombstones);
  const reconciled = createEmptyCloudSnapshot();
  reconciled.hasRemoteProfile = true;
  const conflicts: SyncConflict[] = [];

  // Settings
  const settingsKey = 'settings:preferences';
  if (remoteSnapshot.settings && localSnapshot.settings) {
    if (
      dirtyKeys.has(settingsKey) &&
      stableContentSignature(localSnapshot.settings) !== stableContentSignature(remoteSnapshot.settings)
    ) {
      reconciled.settings = localSnapshot.settings;
      conflicts.push({
        key: settingsKey,
        entityType: 'settings',
        id: 'preferences',
        label: 'Profile & Preferences',
        localUpdatedAt: localSnapshot.settings.clientUpdatedAt,
        cloudUpdatedAt: remoteSnapshot.settings.clientUpdatedAt,
        localSummary: summarizeRecord('settings', localSnapshot.settings as unknown as Record<string, unknown>),
        cloudSummary: summarizeRecord('settings', remoteSnapshot.settings as unknown as Record<string, unknown>),
        recommended:
          (Date.parse(localSnapshot.settings.clientUpdatedAt) || 0) >=
          (Date.parse(remoteSnapshot.settings.clientUpdatedAt) || 0)
            ? 'keep_local'
            : 'keep_cloud',
        localRecord: localSnapshot.settings,
        cloudRecord: remoteSnapshot.settings,
      });
    } else {
      reconciled.settings = remoteSnapshot.settings;
    }
  } else {
    reconciled.settings = remoteSnapshot.settings || localSnapshot.settings;
  }

  const reconcileMap = <T extends CloudRecordMeta>(
    entityType: Exclude<SyncEntityType, 'settings'>,
    localMap: Record<string, T>,
    remoteMap: Record<string, T>,
    targetMap: Record<string, T>
  ) => {
    const allIds = new Set<string>([...Object.keys(localMap), ...Object.keys(remoteMap)]);
    for (const id of allIds) {
      const key = `${entityType}:${id}`;
      const localRec = localMap[id];
      const remoteRec = remoteMap[id];
      const isDirty = dirtyKeys.has(key);

      if (localRec && !remoteRec) {
        // Keep local-only unsynced records if dirty; otherwise remote deletion/absence wins
        if (isDirty) targetMap[id] = localRec;
      } else if (!localRec && remoteRec) {
        targetMap[id] = remoteRec;
      } else if (localRec && remoteRec) {
        if (!isDirty) {
          targetMap[id] = remoteRec;
        } else if (stableContentSignature(localRec) === stableContentSignature(remoteRec)) {
          targetMap[id] = remoteRec;
        } else {
          // Concurrent edit on the same record while local had unsynced changes -> flag conflict!
          targetMap[id] = localRec;
          const localTs = Date.parse(localRec.clientUpdatedAt) || 0;
          const cloudTs = Date.parse(remoteRec.clientUpdatedAt) || 0;
          conflicts.push({
            key,
            entityType,
            id,
            label: labelForRecord(
              entityType,
              id,
              (localRec.deleted ? remoteRec : localRec) as unknown as Record<string, unknown>
            ),
            localUpdatedAt: localRec.clientUpdatedAt,
            cloudUpdatedAt: remoteRec.clientUpdatedAt,
            localSummary: localRec.deleted
              ? 'Deleted locally'
              : summarizeRecord(entityType, localRec as unknown as Record<string, unknown>),
            cloudSummary: remoteRec.deleted
              ? 'Deleted in cloud'
              : summarizeRecord(entityType, remoteRec as unknown as Record<string, unknown>),
            recommended: localTs >= cloudTs ? 'keep_local' : 'keep_cloud',
            localRecord: localRec,
            cloudRecord: remoteRec,
          });
        }
      }
    }
  };

  reconcileMap('destinationMeta', localSnapshot.destinationMeta, remoteSnapshot.destinationMeta, reconciled.destinationMeta);
  reconcileMap('customDestinations', localSnapshot.customDestinations, remoteSnapshot.customDestinations, reconciled.customDestinations);
  reconcileMap('savedPlaces', localSnapshot.savedPlaces, remoteSnapshot.savedPlaces, reconciled.savedPlaces);
  reconcileMap('collections', localSnapshot.collections, remoteSnapshot.collections, reconciled.collections);
  reconcileMap('lifestylePlans', localSnapshot.lifestylePlans, remoteSnapshot.lifestylePlans, reconciled.lifestylePlans);
  reconcileMap('trips', localSnapshot.trips, remoteSnapshot.trips, reconciled.trips);
  reconcileMap('expenses', localSnapshot.expenses, remoteSnapshot.expenses, reconciled.expenses);
  reconcileMap('visaLogs', localSnapshot.visaLogs, remoteSnapshot.visaLogs, reconciled.visaLogs);
  reconcileMap('researchItems', localSnapshot.researchItems, remoteSnapshot.researchItems, reconciled.researchItems);

  const nextState = reconstructStateFromCloudSnapshot(reconciled, localState);
  return { nextState, conflicts };
}
