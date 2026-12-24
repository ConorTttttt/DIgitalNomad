import type { Destination, NomadAppState } from '../types/nomad';
import { createInitialAppState } from '../data/seedData';

const STORAGE_KEY = 'nomadhq_local_state_v1';
export const SYNC_BASE_KEY = 'nomadhq_sync_base_v1';

export interface NomadStorageAdapter {
  mode: 'local-first';
  load(): NomadAppState;
  save(state: NomadAppState): void;
  clear(): NomadAppState;
  exportJSON(state: NomadAppState): string;
  importJSON(raw: string): NomadAppState;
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
        window.localStorage.removeItem(SYNC_BASE_KEY);
        const seeded = createInitialAppState();
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
        return seeded;
      }
      const parsed = JSON.parse(raw) as Partial<NomadAppState>;
      const fallback = createInitialAppState();
      return {
        ...fallback,
        ...parsed,
        preferences: { ...fallback.preferences, ...(parsed.preferences || {}) },
        exchangeRates: {
          ...fallback.exchangeRates,
          ...(parsed.exchangeRates || {}),
          ratesFromGBP: {
            ...fallback.exchangeRates.ratesFromGBP,
            ...(parsed.exchangeRates?.ratesFromGBP || {}),
          },
        },
        savedDestinationIds: Array.isArray(parsed.savedDestinationIds)
          ? parsed.savedDestinationIds
          : fallback.savedDestinationIds,
        destinationNotes: parsed.destinationNotes || fallback.destinationNotes,
        customDestinations: Array.isArray(parsed.customDestinations)
          ? parsed.customDestinations
          : [],
        savedPlaces: Array.isArray(parsed.savedPlaces) ? parsed.savedPlaces : fallback.savedPlaces,
        collections: Array.isArray(parsed.collections) ? parsed.collections : fallback.collections,
        lifestylePlans: Array.isArray(parsed.lifestylePlans)
          ? parsed.lifestylePlans
          : fallback.lifestylePlans,
        trips: Array.isArray(parsed.trips) ? parsed.trips : fallback.trips,
        visaLogs: Array.isArray(parsed.visaLogs) ? parsed.visaLogs : fallback.visaLogs,
      };
    } catch {
      // Forget the sync base, or the demo fallback would look like edits and replace shared data.
      window.localStorage.removeItem(SYNC_BASE_KEY);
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
    const parsed = JSON.parse(raw);
    const candidate = (parsed?.data || parsed) as Partial<NomadAppState>;
    if (!candidate || typeof candidate !== 'object' || !candidate.preferences) {
      throw new Error('Invalid NomadHQ backup file format.');
    }
    const base = createInitialAppState();
    const merged: NomadAppState = {
      ...base,
      ...candidate,
      preferences: { ...base.preferences, ...candidate.preferences },
    };
    this.save(merged);
    return merged;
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
