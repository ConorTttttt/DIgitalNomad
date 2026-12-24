import type { Destination, NomadAppState } from '../types/nomad';
import { createInitialAppState } from '../data/seedData';
import { readDeviceOnlyRecords } from '../utils/deviceOnlyRecords';

const STORAGE_KEY = 'nomadhq_local_state_v1';

export interface NomadStorageAdapter {
  mode: 'local-first';
  load(): NomadAppState;
  save(state: NomadAppState): void;
  clear(): NomadAppState;
  exportJSON(state: NomadAppState): string;
  importJSON(raw: string): NomadAppState;
}

export const CURRENT_SCHEMA_VERSION = 1;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Pure, backwards-compatible state migration helper.
 * Accepts v0/v1 NomadAppState payloads (or exported backup wrappers `{ data }`),
 * merges newly introduced preference/exchange-rate defaults safely, and strictly
 * preserves existing record IDs and explicit empty arrays (`[]`) without ever
 * silently overwriting user data with demo seed records.
 */
export function migrateAppState(raw: unknown): NomadAppState {
  if (!isPlainObject(raw)) {
    throw new Error('Invalid NomadHQ data payload.');
  }

  const unwrapped = isPlainObject(raw.data) ? raw.data : raw;
  const parsed = unwrapped as Partial<NomadAppState>;
  const fallback = createInitialAppState();

  const validTheme =
    parsed.theme === 'dark' || parsed.theme === 'light' ? parsed.theme : fallback.theme;

  const migratedPlaces = Array.isArray(parsed.savedPlaces)
    ? parsed.savedPlaces.map((place) => {
        if (!isPlainObject(place)) return place;
        const p = place as unknown as NomadAppState['savedPlaces'][number];
        // Backwards-compatible provenance check: preserve every existing record intact,
        // while flagging any legacy place whose coordinates originated from Google Places API (New)
        // so non-Google map tiles (Leaflet/OpenStreetMap) never plot Google Places coordinates.
        if (
          !p.coordinatesOrigin &&
          typeof p.source === 'string' &&
          p.source.toLowerCase().includes('google places api')
        ) {
          return {
            ...p,
            coordinatesOrigin: 'google_places_api' as const,
            googleReference:
              p.googleReference ||
              (p.googlePlaceId
                ? {
                    placeId: p.googlePlaceId,
                    linkedAt: p.updatedAt || p.createdAt || new Date().toISOString(),
                    verifiedVia: 'places_api_new' as const,
                  }
                : undefined),
          };
        }
        return p;
      })
    : fallback.savedPlaces;

  return {
    ...fallback,
    ...parsed,
    version: CURRENT_SCHEMA_VERSION,
    theme: validTheme,
    preferences: {
      ...fallback.preferences,
      ...(isPlainObject(parsed.preferences) ? parsed.preferences : {}),
    },
    exchangeRates: (() => {
      const rawFx = isPlainObject(parsed.exchangeRates)
        ? (parsed.exchangeRates as Partial<NomadAppState['exchangeRates']>)
        : {};
      const inferredSource =
        rawFx.exchangeRateSource === 'demo' ||
        rawFx.exchangeRateSource === 'live' ||
        rawFx.exchangeRateSource === 'manual'
          ? rawFx.exchangeRateSource
          : rawFx.mode === 'manual'
            ? 'manual'
            : rawFx.mode === 'live'
              ? 'live'
              : 'demo';
      const normalizedMode: NomadAppState['exchangeRates']['mode'] =
        inferredSource === 'manual'
          ? 'manual'
          : inferredSource === 'live'
            ? 'live'
            : 'demonstration';
      return {
        ...fallback.exchangeRates,
        ...rawFx,
        mode: normalizedMode,
        exchangeRateSource: inferredSource,
        exchangeRatesUpdatedAt:
          typeof rawFx.exchangeRatesUpdatedAt === 'string'
            ? rawFx.exchangeRatesUpdatedAt
            : null,
        ratesFromGBP: {
          ...fallback.exchangeRates.ratesFromGBP,
          ...(isPlainObject(rawFx.ratesFromGBP) ? rawFx.ratesFromGBP : {}),
        },
      };
    })(),
    savedDestinationIds: Array.isArray(parsed.savedDestinationIds)
      ? parsed.savedDestinationIds
      : fallback.savedDestinationIds,
    destinationNotes: isPlainObject(parsed.destinationNotes)
      ? (parsed.destinationNotes as Record<string, string>)
      : fallback.destinationNotes,
    customDestinations: Array.isArray(parsed.customDestinations)
      ? parsed.customDestinations
      : [],
    savedPlaces: migratedPlaces,
    collections: Array.isArray(parsed.collections) ? parsed.collections : fallback.collections,
    lifestylePlans: Array.isArray(parsed.lifestylePlans)
      ? parsed.lifestylePlans
      : fallback.lifestylePlans,
    trips: Array.isArray(parsed.trips) ? parsed.trips : fallback.trips,
    visaLogs: Array.isArray(parsed.visaLogs) ? parsed.visaLogs : fallback.visaLogs,
    researchItems: Array.isArray(parsed.researchItems) ? parsed.researchItems : [],
    ...readDeviceOnlyRecords(parsed),
  };
}

/**
 * Local-first persistence adapter backed by localStorage.
 * Designed behind a clean interface so cloud sync (Firebase/native storage)
 * can be added later without changing UI components.
 */
export const localStorageAdapter: NomadStorageAdapter = {
  mode: 'local-first',

  load(): NomadAppState {
    if (typeof window === 'undefined') {
      return createInitialAppState();
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seeded = createInitialAppState();
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
        return seeded;
      }
      const parsed: unknown = JSON.parse(raw);
      return migrateAppState(parsed);
    } catch {
      return createInitialAppState();
    }
  },

  save(state: NomadAppState): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error('Failed to persist NomadHQ state locally:', err);
    }
  },

  clear(): NomadAppState {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    const fresh: NomadAppState = {
      ...createInitialAppState(),
      savedDestinationIds: [],
      destinationNotes: {},
      customDestinations: [],
      savedPlaces: [],
      collections: [],
      lifestylePlans: [],
      trips: [],
      visaLogs: [],
      researchItems: [],
      ...readDeviceOnlyRecords({}),
      preferences: {
        ...createInitialAppState().preferences,
        name: 'Nomad User',
        onboardingCompleted: true,
      },
    };
    this.save(fresh);
    return fresh;
  },

  exportJSON(state: NomadAppState): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'NomadHQ',
        schemaVersion: state.version,
        data: state,
      },
      null,
      2
    );
  },

  importJSON(raw: string): NomadAppState {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      throw new Error('Invalid NomadHQ backup file format.');
    }
    const candidate = isPlainObject(parsed.data) ? parsed.data : parsed;
    if (!isPlainObject(candidate.preferences)) {
      throw new Error('Invalid NomadHQ backup file format: missing preferences.');
    }
    // A backup made before these lists existed must not erase them
    const migrated = migrateAppState({ ...readDeviceOnlyRecords(this.load()), ...candidate });
    this.save(migrated);
    return migrated;
  },
};

/**
 * Parses CSV or JSON destination research files for admin/power-user destination import.
 */
export function parseDestinationResearchImport(content: string, format: 'json' | 'csv'): Destination[] {
  const now = new Date().toISOString();
  if (format === 'json') {
    const parsed = JSON.parse(content);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    return arr
      .filter((item) => item && item.city && item.country)
      .map((item) => ({
        id: item.id || `${String(item.city).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`,
        city: String(item.city),
        country: String(item.country),
        continent: item.continent === 'South America' || item.continent === 'Exploratory' ? item.continent : 'Asia',
        timeZone: String(item.timeZone || 'UTC'),
        lat: Number(item.lat) || 0,
        lng: Number(item.lng) || 0,
        accentGradient: 'from-slate-900 via-teal-950 to-slate-800',
        summary: String(item.summary || 'User-imported destination research.'),
        localCurrency: item.localCurrency || 'USD',
        languages: Array.isArray(item.languages) ? item.languages : ['Unknown'],
        internetReliability: item.internetReliability || 'unknown',
        electricityReliability: item.electricityReliability || 'unknown',
        mobileNetworkQuality: item.mobileNetworkQuality || 'unknown',
        coworkingAvailability: item.coworkingAvailability || 'unknown',
        backupWorkspaceNotes: item.backupWorkspaceNotes || 'Awaiting local research.',
        touristSafety: item.touristSafety || 'unknown',
        safetyWarnings: Array.isArray(item.safetyWarnings) ? item.safetyWarnings : [],
        safetyNotes: item.safetyNotes || 'Awaiting verification.',
        healthcareNotes: item.healthcareNotes || 'Awaiting verification.',
        publicTransport: item.publicTransport || 'unknown',
        nomadCommunity: item.nomadCommunity || 'unknown',
        hasBeaches: Boolean(item.hasBeaches),
        hasMountains: Boolean(item.hasMountains),
        lifestyleTags: Array.isArray(item.lifestyleTags) ? item.lifestyleTags : [],
        monthlyClimate: Array.isArray(item.monthlyClimate) && item.monthlyClimate.length === 12
          ? item.monthlyClimate
          : Array.from({ length: 12 }, (_, idx) => ({
              month: idx + 1,
              status: 'unknown' as const,
              reason: 'Awaiting research.',
              hazards: [],
            })),
        immigration: item.immigration || {
          passportScope: 'Verify official embassy rules',
          countingRule: 'unknown',
          touristVisaNotes: 'Not yet researched.',
          extensionRules: 'Unknown.',
          permissionToEnter: 'Verify before travel.',
          remoteWorkingPermission: 'not_researched',
          localEmploymentAllowed: 'unknown',
          taxResidencyNote: 'Unknown.',
          employerApprovalNote: 'Confirm employer policy.',
          digitalNomadVisaAvailable: 'unknown',
          confidence: 'awaiting_research',
        },
        neighbourhoods: [],
        accommodationSummary: item.accommodationSummary || 'Awaiting research.',
        lifestyleSummary: item.lifestyleSummary || 'Awaiting research.',
        sources: Array.isArray(item.sources) ? item.sources : [],
        dataStatus: 'awaiting_research',
        createdAt: now,
        updatedAt: now,
      }));
  }

  // CSV format: city,country,continent,timeZone,lat,lng,summary
  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const col = (row: string[], key: string) => {
    const idx = headers.indexOf(key);
    return idx >= 0 ? (row[idx] || '').replace(/^"|"$/g, '').trim() : '';
  };

  return lines.slice(1).map((line, i) => {
    const row = line.split(',');
    const city = col(row, 'city') || `Imported City ${i + 1}`;
    const country = col(row, 'country') || 'Unknown';
    const continentRaw = col(row, 'continent');
    const continent =
      continentRaw === 'South America' || continentRaw === 'Exploratory' ? continentRaw : 'Asia';
    return {
      id: `${city.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}-${i}`,
      city,
      country,
      continent,
      timeZone: col(row, 'timezone') || 'UTC',
      lat: Number(col(row, 'lat')) || 0,
      lng: Number(col(row, 'lng')) || 0,
      accentGradient: 'from-slate-900 via-teal-950 to-slate-800',
      summary: col(row, 'summary') || 'Imported from CSV destination research.',
      localCurrency: 'USD',
      languages: ['Unknown'],
      internetReliability: 'unknown',
      electricityReliability: 'unknown',
      mobileNetworkQuality: 'unknown',
      coworkingAvailability: 'unknown',
      backupWorkspaceNotes: 'Awaiting research.',
      touristSafety: 'unknown',
      safetyWarnings: [],
      safetyNotes: 'Awaiting verification.',
      healthcareNotes: 'Awaiting verification.',
      publicTransport: 'unknown',
      nomadCommunity: 'unknown',
      hasBeaches: false,
      hasMountains: false,
      lifestyleTags: [],
      monthlyClimate: Array.from({ length: 12 }, (_, idx) => ({
        month: idx + 1,
        status: 'unknown' as const,
        reason: 'Awaiting research.',
        hazards: [],
      })),
      immigration: {
        passportScope: 'Verify official rules',
        countingRule: 'unknown',
        touristVisaNotes: 'Not yet researched.',
        extensionRules: 'Unknown.',
        permissionToEnter: 'Verify before travel.',
        remoteWorkingPermission: 'not_researched',
        localEmploymentAllowed: 'unknown',
        taxResidencyNote: 'Unknown.',
        employerApprovalNote: 'Confirm employer policy.',
        digitalNomadVisaAvailable: 'unknown',
        confidence: 'awaiting_research',
      },
      neighbourhoods: [],
      accommodationSummary: 'Awaiting research.',
      lifestyleSummary: 'Awaiting research.',
      sources: [],
      dataStatus: 'awaiting_research',
      createdAt: now,
      updatedAt: now,
    };
  });
}
