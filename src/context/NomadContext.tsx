import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  Destination,
  DestinationStay,
  DeviceOnlyRecords,
  ExchangeRatesConfig,
  ExpenseItem,
  LifestylePlan,
  NomadAppState,
  PlaceCollection,
  SavedPlace,
  Trip,
  UserPreferences,
  ResearchItem,
  VisaStayLog,
} from '../types/nomad';
import { createInitialAppState } from '../data/seedData';
import {
  applyLiveRatesToConfig,
  fetchLiveExchangeRates,
  getExchangeRateSource,
  shouldAutoRefreshExchangeRates,
} from '../services/exchangeRatesService';
import { clearCachedGoogleCalendarEvents } from '../services/googleCalendarService';
import { clearClimateCache } from '../services/climateService';
import { localStorageAdapter } from '../services/storageAdapter';
import { clearWeatherCache } from '../services/weatherService';
import { resolveDestinations } from '../utils/resolveDestinations';
import {
  formatFirestoreErrorMessage,
  isFirebaseConfigured,
} from '../services/firebase';
import {
  commitRecordChanges,
  fetchCloudSnapshot,
  signInWithGoogleAccount,
  signOutFromGoogleAccount,
  subscribeToAuthState,
  subscribeToUserCloudData,
  type CloudAuthUser,
} from '../services/firestoreSyncService';
import {
  applyMigrationAndMerge,
  buildCloudMigrationPreview,
  createEmptyChangeSet,
  createEmptyCloudSnapshot,
  createEmptyTombstones,
  reconcileLiveRemoteUpdate,
  sanitizeCollectionForCloudSync,
  sanitizeCustomDestinationForCloudSync,
  sanitizeExpenseForCloudSync,
  sanitizeLifestylePlanForCloudSync,
  sanitizePlaceForCloudSync,
  sanitizeSettingsForCloudSync,
  sanitizeTripForCloudSync,
  sanitizeResearchItemForCloudSync,
  sanitizeVisaLogForCloudSync,
  toValidFirestoreDocId,
  type CloudMigrationPreview,
  type CloudSnapshot,
  type ConflictResolutionStrategy,
  type LocalTombstones,
  type SyncChangeSet,
  type SyncConflict,
} from '../utils/cloudSyncEngine';

const SYNC_META_STORAGE_KEY = 'nomadhq_cloud_sync_meta_v1';

export type CloudSyncStatus =
  | 'local_only'
  | 'signed_in_paused'
  | 'migration_required'
  | 'syncing'
  | 'synced'
  | 'offline_queued'
  | 'conflict'
  | 'error';

interface PersistedSyncMeta {
  enabledByUid: Record<string, boolean>;
  lastSyncedAt: string | null;
  tombstones: LocalTombstones;
  dirtyKeys: string[];
  pendingChanges: SyncChangeSet;
}

function createDefaultSyncMeta(): PersistedSyncMeta {
  return {
    enabledByUid: {},
    lastSyncedAt: null,
    tombstones: createEmptyTombstones(),
    dirtyKeys: [],
    pendingChanges: createEmptyChangeSet(),
  };
}

function loadSyncMeta(): PersistedSyncMeta {
  if (typeof window === 'undefined') return createDefaultSyncMeta();
  try {
    const raw = window.localStorage.getItem(SYNC_META_STORAGE_KEY);
    if (!raw) return createDefaultSyncMeta();
    const parsed = JSON.parse(raw) as Partial<PersistedSyncMeta>;
    return {
      enabledByUid: parsed.enabledByUid || {},
      lastSyncedAt: parsed.lastSyncedAt || null,
      tombstones: { ...createEmptyTombstones(), ...(parsed.tombstones || {}) },
      dirtyKeys: Array.isArray(parsed.dirtyKeys) ? parsed.dirtyKeys : [],
      pendingChanges: { ...createEmptyChangeSet(), ...(parsed.pendingChanges || {}) },
    };
  } catch {
    return createDefaultSyncMeta();
  }
}

function saveSyncMeta(meta: PersistedSyncMeta): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SYNC_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore quota errors on metadata persistence
  }
}

const EMPTY_CLOUD_MESSAGE =
  'Your account has no data in this cloud database, so Cloud Sync was paused. Nothing on this device was changed. Turn sync on again to upload it.';

function countPendingChanges(changes: SyncChangeSet): number {
  return (
    (changes.settings ? 1 : 0) +
    changes.destinationMeta.length +
    changes.customDestinations.length +
    changes.savedPlaces.length +
    changes.collections.length +
    changes.lifestylePlans.length +
    changes.trips.length +
    changes.expenses.length +
    changes.visaLogs.length +
    changes.researchItems.length
  );
}

function mergeChangeSets(base: SyncChangeSet, addition: SyncChangeSet): SyncChangeSet {
  const upsertById = <T extends { id: string }>(existing: T[], incoming: T[]): T[] => {
    const map = new Map<string, T>();
    for (const item of existing) map.set(item.id, item);
    for (const item of incoming) map.set(item.id, item);
    return Array.from(map.values());
  };
  return {
    settings: addition.settings || base.settings,
    destinationMeta: upsertById(base.destinationMeta, addition.destinationMeta),
    customDestinations: upsertById(base.customDestinations, addition.customDestinations),
    savedPlaces: upsertById(base.savedPlaces, addition.savedPlaces),
    collections: upsertById(base.collections, addition.collections),
    lifestylePlans: upsertById(base.lifestylePlans, addition.lifestylePlans),
    trips: upsertById(base.trips, addition.trips),
    expenses: upsertById(base.expenses, addition.expenses),
    visaLogs: upsertById(base.visaLogs, addition.visaLogs),
    researchItems: upsertById(base.researchItems, addition.researchItems),
  };
}

export interface CloudSyncContextValue {
  configured: boolean;
  authReady: boolean;
  user: CloudAuthUser | null;
  status: CloudSyncStatus;
  syncEnabled: boolean;
  isOnline: boolean;
  lastSyncedAt: string | null;
  pendingCount: number;
  error: string | null;
  conflicts: SyncConflict[];
  migrationModalOpen: boolean;
  migrationPreview: CloudMigrationPreview | null;
  migrationLoading: boolean;
  excludeDemoOnMigration: boolean;
  setExcludeDemoOnMigration: (exclude: boolean) => void;
  signInWithGoogle: () => Promise<void>;
  signOutCloud: () => Promise<void>;
  openMigrationPreview: () => Promise<void>;
  closeMigrationPreview: () => void;
  confirmMigrationAndEnableSync: (
    resolutions: Record<string, ConflictResolutionStrategy>,
    skipDuplicates: boolean
  ) => Promise<void>;
  pauseCloudSync: () => void;
  syncNow: () => Promise<void>;
  resolveConflict: (conflictKey: string, strategy: ConflictResolutionStrategy) => Promise<void>;
  clearError: () => void;
}

interface NomadContextValue {
  state: NomadAppState;
  allDestinations: Destination[];
  cloudSync: CloudSyncContextValue;
  updatePreferences: (patch: Partial<UserPreferences>) => void;
  toggleTheme: () => void;
  toggleSaveDestination: (destinationId: string) => void;
  /** Saves several at once, leaving any already saved. */
  saveDestinations: (destinationIds: string[]) => void;
  /** Edits records kept on this device and in backups, outside Cloud Sync. */
  updateDeviceRecords: (edit: (records: DeviceOnlyRecords) => Partial<DeviceOnlyRecords>) => void;
  setDestinationNote: (destinationId: string, note: string) => void;
  importCustomDestinations: (newDests: Destination[]) => void;
  deleteCustomDestination: (destinationId: string) => void;
  upsertSavedPlace: (place: SavedPlace) => void;
  deleteSavedPlace: (placeId: string) => void;
  upsertCollection: (collection: PlaceCollection) => void;
  deleteCollection: (collectionId: string) => void;
  upsertLifestylePlan: (plan: LifestylePlan) => void;
  deleteLifestylePlan: (planId: string) => void;
  setPreferredLifestylePlan: (planId: string, destinationId: string) => void;
  upsertTrip: (trip: Trip) => void;
  deleteTrip: (tripId: string) => void;
  updateStayInTrip: (tripId: string, stayId: string, patch: Partial<DestinationStay>) => void;
  addExpenseToTrip: (tripId: string, expense: ExpenseItem) => void;
  deleteExpenseFromTrip: (tripId: string, expenseId: string) => void;
  upsertVisaLog: (log: VisaStayLog) => void;
  deleteVisaLog: (logId: string) => void;
  upsertResearchItem: (item: ResearchItem) => void;
  deleteResearchItem: (itemId: string) => void;
  updateExchangeRates: (config: ExchangeRatesConfig) => void;
  refreshExchangeRates: () => Promise<{ ok: boolean; error?: string }>;
  exchangeRatesLoading: boolean;
  exchangeRatesError: string | null;
  resetToDemoData: () => void;
  clearAllLocalData: () => void;
  importBackupJSON: (raw: string) => void;
  exportBackupJSON: () => string;
}

const NomadContext = createContext<NomadContextValue | null>(null);

export const NomadProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<NomadAppState>(() => {
    const loaded = localStorageAdapter.load();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' && !loaded.preferences.onboardingCompleted) {
        loaded.preferences = { ...loaded.preferences, onboardingCompleted: true };
      }
    }
    return loaded;
  });

  const stateRef = useRef<NomadAppState>(state);
  stateRef.current = state;

  // Cloud sync state (optional — defaults strictly to local-only mode)
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [user, setUser] = useState<CloudAuthUser | null>(null);
  const [syncMeta, setSyncMeta] = useState<PersistedSyncMeta>(() => loadSyncMeta());
  const syncMetaRef = useRef<PersistedSyncMeta>(syncMeta);
  syncMetaRef.current = syncMeta;

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [status, setStatus] = useState<CloudSyncStatus>('local_only');
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);

  // Live exchange rate fetch status
  const [exchangeRatesLoading, setExchangeRatesLoading] = useState(false);
  const [exchangeRatesError, setExchangeRatesError] = useState<string | null>(null);

  // Migration preview modal state
  const [migrationModalOpen, setMigrationModalOpen] = useState(false);
  const [migrationLoading, setMigrationLoading] = useState(false);
  const [excludeDemoOnMigration, setExcludeDemoOnMigration] = useState(true);
  const [remotePreviewSnapshot, setRemotePreviewSnapshot] = useState<CloudSnapshot | null>(null);

  const knownDocKeysRef = useRef<Set<string>>(new Set());
  const latestRemoteSnapshotRef = useRef<CloudSnapshot>(createEmptyCloudSnapshot());
  const unsubscribeLiveRef = useRef<(() => void) | null>(null);

  const syncEnabled = Boolean(user && syncMeta.enabledByUid[user.uid]);

  const updateSyncMeta = useCallback(
    (updater: (prev: PersistedSyncMeta) => PersistedSyncMeta) => {
      // Applied immediately: React may defer a state updater, and callers read the outbox next.
      const next = updater(syncMetaRef.current);
      syncMetaRef.current = next;
      saveSyncMeta(next);
      setSyncMeta(next);
    },
    []
  );

  // Persist every local state transition to the local-first storage adapter
  useEffect(() => {
    localStorageAdapter.save(state);
  }, [state]);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.theme]);

  // Listen to browser online/offline transitions
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // 24-hour background auto-cache for live exchange rates (never overwrites manual edits)
  useEffect(() => {
    if (!shouldAutoRefreshExchangeRates(stateRef.current.exchangeRates)) {
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    let cancelled = false;
    setExchangeRatesLoading(true);

    void fetchLiveExchangeRates({
      base: 'GBP',
      fallbackRates: stateRef.current.exchangeRates.ratesFromGBP,
    })
      .then((result) => {
        if (cancelled) return;
        if (result.ok) {
          setState((prev) => {
            const nextFx = applyLiveRatesToConfig(prev.exchangeRates, result, { force: false });
            if (nextFx === prev.exchangeRates) return prev;
            return { ...prev, exchangeRates: nextFx };
          });
          setExchangeRatesError(null);
        }
      })
      .finally(() => {
        if (!cancelled) setExchangeRatesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }
    const unsub = subscribeToAuthState((nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        if (unsubscribeLiveRef.current) {
          unsubscribeLiveRef.current();
          unsubscribeLiveRef.current = null;
        }
        setStatus('local_only');
        setConflicts([]);
        setMigrationModalOpen(false);
      } else if (!syncMetaRef.current.enabledByUid[nextUser.uid]) {
        setStatus('signed_in_paused');
      }
    });
    return unsub;
  }, []);

  // Recompute migration preview whenever local state, remote preview snapshot, or demo toggle changes
  const migrationPreview = useMemo<CloudMigrationPreview | null>(() => {
    if (!remotePreviewSnapshot) return null;
    return buildCloudMigrationPreview(state, remotePreviewSnapshot, {
      excludeDemoData: excludeDemoOnMigration,
      tombstones: syncMeta.tombstones,
    });
  }, [state, remotePreviewSnapshot, excludeDemoOnMigration, syncMeta.tombstones]);

  // Helper: attach live Firestore listeners for an authenticated, enabled user
  const startLiveSubscription = useCallback(
    (uid: string, seedSnapshot: CloudSnapshot, seedKnownKeys: Set<string>) => {
      if (unsubscribeLiveRef.current) {
        unsubscribeLiveRef.current();
        unsubscribeLiveRef.current = null;
      }
      latestRemoteSnapshotRef.current = seedSnapshot;
      knownDocKeysRef.current = new Set(seedKnownKeys);

      unsubscribeLiveRef.current = subscribeToUserCloudData(uid, seedSnapshot, seedKnownKeys, {
        onSnapshotUpdate: (remoteSnap, meta) => {
          latestRemoteSnapshotRef.current = remoteSnap;
          knownDocKeysRef.current = meta.knownDocKeys;

          const currentMeta = syncMetaRef.current;
          const dirtySet = new Set(currentMeta.dirtyKeys);
          const { nextState, conflicts: detectedConflicts } = reconcileLiveRemoteUpdate(
            stateRef.current,
            remoteSnap,
            dirtySet,
            currentMeta.tombstones
          );

          setState(nextState);
          setConflicts(detectedConflicts);

          if (detectedConflicts.length > 0) {
            setStatus('conflict');
          } else if (meta.hasPendingWrites || countPendingChanges(currentMeta.pendingChanges) > 0 || !navigator.onLine) {
            setStatus('offline_queued');
          } else {
            const nowIso = new Date().toISOString();
            updateSyncMeta((prev) => ({ ...prev, lastSyncedAt: nowIso }));
            setStatus('synced');
            setError(null);
          }
        },
        onError: (err) => {
          setError(formatFirestoreErrorMessage(err));
          setStatus('error');
        },
      });
    },
    [updateSyncMeta]
  );

  // Push record-level changes to Cloud Firestore (or queue locally when offline)
  const pushQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pushChangesToCloud = useCallback(
    (addition: SyncChangeSet, touchedKeys: string[]) => {
      if (!user || !syncMetaRef.current.enabledByUid[user.uid]) return;

      // Mark keys dirty and merge into local outbox immediately
      updateSyncMeta((prev) => ({
        ...prev,
        dirtyKeys: Array.from(new Set([...prev.dirtyKeys, ...touchedKeys])),
        pendingChanges: mergeChangeSets(prev.pendingChanges, addition),
      }));

      const flushOutbox = async () => {
        const outbox = syncMetaRef.current.pendingChanges;
        if (countPendingChanges(outbox) === 0 || !syncMetaRef.current.enabledByUid[user.uid]) return;
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setStatus('offline_queued');
          return;
        }

        setStatus('syncing');
        try {
          knownDocKeysRef.current = await commitRecordChanges(
            user.uid,
            user.displayName,
            outbox,
            knownDocKeysRef.current
          );
          updateSyncMeta((prev) => ({
            ...prev,
            lastSyncedAt: new Date().toISOString(),
            // Edits made during the upload stay queued for the next flush
            ...(prev.pendingChanges === outbox && {
              dirtyKeys: [],
              pendingChanges: createEmptyChangeSet(),
            }),
          }));
          setError(null);
          setStatus((prev) => (prev === 'conflict' ? 'conflict' : 'synced'));
        } catch (err) {
          const msg = formatFirestoreErrorMessage(err);
          if (
            msg.toLowerCase().includes('offline') ||
            (typeof navigator !== 'undefined' && !navigator.onLine)
          ) {
            setStatus('offline_queued');
          } else {
            setError(msg);
            setStatus('error');
          }
        }
      };

      // One upload at a time, so an edit never races the creation of the same record
      pushQueueRef.current = pushQueueRef.current.then(flushOutbox);
    },
    [user, updateSyncMeta]
  );

  // Explicit user-triggered live exchange rate refresh
  const refreshExchangeRates = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    setExchangeRatesLoading(true);
    setExchangeRatesError(null);
    try {
      const result = await fetchLiveExchangeRates({
        base: 'GBP',
        fallbackRates: stateRef.current.exchangeRates.ratesFromGBP,
      });

      if (result.ok) {
        // Built outside the updater, which can run after the upload below is queued
        const nextState: NomadAppState = {
          ...stateRef.current,
          exchangeRates: applyLiveRatesToConfig(stateRef.current.exchangeRates, result, { force: true }),
        };
        setState(nextState);
        const changes = createEmptyChangeSet();
        changes.settings = sanitizeSettingsForCloudSync(nextState, result.fetchedAt);
        void pushChangesToCloud(changes, ['settings:preferences']);
        return { ok: true };
      }

      const message =
        result.error || 'Unable to refresh live exchange rates. Retaining saved rates.';
      setExchangeRatesError(message);
      return { ok: false, error: message };
    } finally {
      setExchangeRatesLoading(false);
    }
  }, [pushChangesToCloud]);

  const pauseCloudSync = useCallback(() => {
    if (unsubscribeLiveRef.current) {
      unsubscribeLiveRef.current();
      unsubscribeLiveRef.current = null;
    }
    if (user) {
      updateSyncMeta((prev) => ({
        ...prev,
        enabledByUid: { ...prev.enabledByUid, [user.uid]: false },
      }));
      setStatus('signed_in_paused');
    } else {
      setStatus('local_only');
    }
    setMigrationModalOpen(false);
    setConflicts([]);
  }, [user, updateSyncMeta]);

  // Resume live sync automatically on reload if this user already opted in on this device
  useEffect(() => {
    if (!authReady || !user || !syncEnabled) return;
    let cancelled = false;

    const resumeSync = async () => {
      setStatus('syncing');
      try {
        const { snapshot, knownDocKeys } = await fetchCloudSnapshot(user.uid);
        if (cancelled) return;
        if (!snapshot.hasRemoteProfile) {
          // An empty cloud means a new or wrong database, not that everything was deleted
          pauseCloudSync();
          setError(EMPTY_CLOUD_MESSAGE);
          return;
        }
        knownDocKeysRef.current = knownDocKeys;
        latestRemoteSnapshotRef.current = snapshot;

        // Flush any queued offline changes or reconcile first
        const currentMeta = syncMetaRef.current;
        const dirtySet = new Set(currentMeta.dirtyKeys);
        const { nextState, conflicts: detectedConflicts } = reconcileLiveRemoteUpdate(
          stateRef.current,
          snapshot,
          dirtySet,
          currentMeta.tombstones
        );
        setState(nextState);
        setConflicts(detectedConflicts);

        if (
          detectedConflicts.length === 0 &&
          countPendingChanges(currentMeta.pendingChanges) > 0 &&
          navigator.onLine
        ) {
          const updatedKnown = await commitRecordChanges(
            user.uid,
            user.displayName,
            currentMeta.pendingChanges,
            knownDocKeys
          );
          knownDocKeysRef.current = updatedKnown;
          updateSyncMeta((prev) => ({
            ...prev,
            dirtyKeys: [],
            pendingChanges: createEmptyChangeSet(),
            lastSyncedAt: new Date().toISOString(),
          }));
        }

        if (!cancelled) {
          startLiveSubscription(user.uid, snapshot, knownDocKeysRef.current);
          setStatus(
            detectedConflicts.length > 0
              ? 'conflict'
              : navigator.onLine
                ? 'synced'
                : 'offline_queued'
          );
          setError(null);
        }
      } catch (err) {
        if (cancelled) return;
        const msg = formatFirestoreErrorMessage(err);
        if (!navigator.onLine || msg.toLowerCase().includes('offline')) {
          setStatus('offline_queued');
        } else {
          setError(msg);
          setStatus('error');
        }
      }
    };

    void resumeSync();

    return () => {
      cancelled = true;
      if (unsubscribeLiveRef.current) {
        unsubscribeLiveRef.current();
        unsubscribeLiveRef.current = null;
      }
    };
  }, [authReady, user, syncEnabled, startLiveSubscription, updateSyncMeta, pauseCloudSync]);

  // Automatically flush queued offline edits when reconnecting
  useEffect(() => {
    if (!isOnline || !user || !syncEnabled) return;
    const pending = syncMetaRef.current.pendingChanges;
    if (countPendingChanges(pending) === 0) return;

    const flushOnReconnect = async () => {
      setStatus('syncing');
      try {
        const { snapshot, knownDocKeys } = await fetchCloudSnapshot(user.uid);
        if (!snapshot.hasRemoteProfile) {
          // An empty cloud means a new or wrong database, not that everything was deleted
          pauseCloudSync();
          setError(EMPTY_CLOUD_MESSAGE);
          return;
        }
        knownDocKeysRef.current = knownDocKeys;
        latestRemoteSnapshotRef.current = snapshot;

        const dirtySet = new Set(syncMetaRef.current.dirtyKeys);
        const { nextState, conflicts: detectedConflicts } = reconcileLiveRemoteUpdate(
          stateRef.current,
          snapshot,
          dirtySet,
          syncMetaRef.current.tombstones
        );
        setState(nextState);

        if (detectedConflicts.length > 0) {
          setConflicts(detectedConflicts);
          setStatus('conflict');
          return;
        }

        const nextKnown = await commitRecordChanges(
          user.uid,
          user.displayName,
          syncMetaRef.current.pendingChanges,
          knownDocKeys
        );
        knownDocKeysRef.current = nextKnown;
        updateSyncMeta((prev) => ({
          ...prev,
          dirtyKeys: [],
          pendingChanges: createEmptyChangeSet(),
          lastSyncedAt: new Date().toISOString(),
        }));
        setStatus('synced');
        setError(null);
      } catch (err) {
        setError(formatFirestoreErrorMessage(err));
        setStatus('error');
      }
    };

    void flushOnReconnect();
  }, [isOnline, user, syncEnabled, updateSyncMeta, pauseCloudSync]);

  // Open Migration Preview by fetching latest remote cloud snapshot safely
  const openMigrationPreview = useCallback(async (targetUser?: CloudAuthUser) => {
    const activeUser = targetUser || user;
    if (!activeUser) return;
    setMigrationLoading(true);
    setError(null);
    try {
      const { snapshot, knownDocKeys } = await fetchCloudSnapshot(activeUser.uid);
      knownDocKeysRef.current = knownDocKeys;
      latestRemoteSnapshotRef.current = snapshot;
      setRemotePreviewSnapshot(snapshot);
      // Default to excluding UK demo seed data when uploading so demo data does not pollute personal cloud storage
      setExcludeDemoOnMigration(true);
      setMigrationModalOpen(true);
      setStatus('migration_required');
    } catch (err) {
      setError(formatFirestoreErrorMessage(err));
      setStatus('error');
    } finally {
      setMigrationLoading(false);
    }
  }, [user]);

  const signInWithGoogle = useCallback(async () => {
    setError(null);
    setMigrationLoading(true);
    try {
      const signedInUser = await signInWithGoogleAccount();
      setUser(signedInUser);
      if (!syncMetaRef.current.enabledByUid[signedInUser.uid]) {
        await openMigrationPreview(signedInUser);
      }
    } catch (err) {
      setError(formatFirestoreErrorMessage(err));
      setStatus(user ? 'error' : 'local_only');
    } finally {
      setMigrationLoading(false);
    }
  }, [openMigrationPreview, user]);

  const signOutCloud = useCallback(async () => {
    if (unsubscribeLiveRef.current) {
      unsubscribeLiveRef.current();
      unsubscribeLiveRef.current = null;
    }
    if (user) {
      updateSyncMeta((prev) => ({
        ...prev,
        enabledByUid: { ...prev.enabledByUid, [user.uid]: false },
        dirtyKeys: [],
        pendingChanges: createEmptyChangeSet(),
      }));
    }
    try {
      await signOutFromGoogleAccount();
    } catch (err) {
      setError(formatFirestoreErrorMessage(err));
    }
    setUser(null);
    setMigrationModalOpen(false);
    setConflicts([]);
    setStatus('local_only');
  }, [user, updateSyncMeta]);

  const confirmMigrationAndEnableSync = useCallback(
    async (resolutions: Record<string, ConflictResolutionStrategy>, skipDuplicates: boolean) => {
      if (!user || !remotePreviewSnapshot) return;
      setMigrationLoading(true);
      setStatus('syncing');
      setError(null);

      try {
        const { mergedState, changesToPush, mergedSnapshot } = applyMigrationAndMerge(
          stateRef.current,
          remotePreviewSnapshot,
          {
            excludeDemoData: excludeDemoOnMigration,
            tombstones: syncMetaRef.current.tombstones,
            resolutions,
            skipDetectedDuplicates: skipDuplicates,
          }
        );

        const nextKnown = await commitRecordChanges(
          user.uid,
          user.displayName,
          changesToPush,
          knownDocKeysRef.current
        );
        knownDocKeysRef.current = nextKnown;
        latestRemoteSnapshotRef.current = mergedSnapshot;

        setState(mergedState);
        const nowIso = new Date().toISOString();
        updateSyncMeta((prev) => ({
          ...prev,
          enabledByUid: { ...prev.enabledByUid, [user.uid]: true },
          lastSyncedAt: nowIso,
          dirtyKeys: [],
          pendingChanges: createEmptyChangeSet(),
        }));
        setConflicts([]);
        setMigrationModalOpen(false);
        startLiveSubscription(user.uid, mergedSnapshot, nextKnown);
        setStatus('synced');
      } catch (err) {
        setError(formatFirestoreErrorMessage(err));
        setStatus('error');
      } finally {
        setMigrationLoading(false);
      }
    },
    [user, remotePreviewSnapshot, excludeDemoOnMigration, updateSyncMeta, startLiveSubscription]
  );

  const syncNow = useCallback(async () => {
    if (!user || !syncEnabled) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setStatus('offline_queued');
      setError('You are currently offline. Queued edits will sync automatically on reconnection.');
      return;
    }
    setStatus('syncing');
    setError(null);
    try {
      const { snapshot, knownDocKeys } = await fetchCloudSnapshot(user.uid);
      knownDocKeysRef.current = knownDocKeys;
      latestRemoteSnapshotRef.current = snapshot;

      const currentMeta = syncMetaRef.current;
      const dirtySet = new Set(currentMeta.dirtyKeys);
      const { nextState, conflicts: detectedConflicts } = reconcileLiveRemoteUpdate(
        stateRef.current,
        snapshot,
        dirtySet,
        currentMeta.tombstones
      );

      setState(nextState);
      if (detectedConflicts.length > 0) {
        setConflicts(detectedConflicts);
        setStatus('conflict');
        return;
      }

      const nextKnown = await commitRecordChanges(
        user.uid,
        user.displayName,
        currentMeta.pendingChanges,
        knownDocKeys
      );
      knownDocKeysRef.current = nextKnown;
      updateSyncMeta((prev) => ({
        ...prev,
        lastSyncedAt: new Date().toISOString(),
        dirtyKeys: [],
        pendingChanges: createEmptyChangeSet(),
      }));
      setStatus('synced');
    } catch (err) {
      setError(formatFirestoreErrorMessage(err));
      setStatus('error');
    }
  }, [user, syncEnabled, updateSyncMeta]);

  const resolveConflict = useCallback(
    async (conflictKey: string, strategy: ConflictResolutionStrategy) => {
      if (!user) return;
      const targetConflict = conflicts.find((c) => c.key === conflictKey);
      if (!targetConflict) return;

      setStatus('syncing');
      try {
        const { mergedState, changesToPush, mergedSnapshot } = applyMigrationAndMerge(
          stateRef.current,
          latestRemoteSnapshotRef.current,
          {
            excludeDemoData: false,
            tombstones: syncMetaRef.current.tombstones,
            resolutions: { [conflictKey]: strategy },
            skipDetectedDuplicates: false,
          }
        );

        const nextKnown = await commitRecordChanges(
          user.uid,
          user.displayName,
          changesToPush,
          knownDocKeysRef.current
        );
        knownDocKeysRef.current = nextKnown;
        latestRemoteSnapshotRef.current = mergedSnapshot;

        setState(mergedState);
        const remaining = conflicts.filter((c) => c.key !== conflictKey);
        setConflicts(remaining);
        updateSyncMeta((prev) => ({
          ...prev,
          dirtyKeys: prev.dirtyKeys.filter((k) => k !== conflictKey),
          pendingChanges: createEmptyChangeSet(),
          lastSyncedAt: new Date().toISOString(),
        }));
        setStatus(remaining.length > 0 ? 'conflict' : 'synced');
        setError(null);
      } catch (err) {
        setError(formatFirestoreErrorMessage(err));
        setStatus('error');
      }
    },
    [user, conflicts, updateSyncMeta]
  );

  const { customDestinations, destinationNotes } = state;
  const allDestinations = useMemo(
    () => resolveDestinations({ customDestinations, destinationNotes }),
    [customDestinations, destinationNotes]
  );

  const cloudSync = useMemo<CloudSyncContextValue>(
    () => ({
      configured: isFirebaseConfigured,
      authReady,
      user,
      status,
      syncEnabled,
      isOnline,
      lastSyncedAt: syncMeta.lastSyncedAt,
      pendingCount: countPendingChanges(syncMeta.pendingChanges),
      error,
      conflicts,
      migrationModalOpen,
      migrationPreview,
      migrationLoading,
      excludeDemoOnMigration,
      setExcludeDemoOnMigration,
      signInWithGoogle,
      signOutCloud,
      openMigrationPreview: () => openMigrationPreview(),
      closeMigrationPreview: () => {
        setMigrationModalOpen(false);
        if (user && !syncEnabled) setStatus('signed_in_paused');
      },
      confirmMigrationAndEnableSync,
      pauseCloudSync,
      syncNow,
      resolveConflict,
      clearError: () => setError(null),
    }),
    [
      authReady,
      user,
      status,
      syncEnabled,
      isOnline,
      syncMeta.lastSyncedAt,
      syncMeta.pendingChanges,
      error,
      conflicts,
      migrationModalOpen,
      migrationPreview,
      migrationLoading,
      excludeDemoOnMigration,
      signInWithGoogle,
      signOutCloud,
      openMigrationPreview,
      confirmMigrationAndEnableSync,
      pauseCloudSync,
      syncNow,
      resolveConflict,
    ]
  );

  const value = useMemo<NomadContextValue>(
    () => ({
      state,
      allDestinations,
      cloudSync,
      updatePreferences: (patch) => {
        const now = new Date().toISOString();
        const nextState: NomadAppState = {
          ...stateRef.current,
          preferences: {
            ...stateRef.current.preferences,
            ...patch,
            updatedAt: now,
          },
        };
        setState(nextState);
        const changes = createEmptyChangeSet();
        changes.settings = sanitizeSettingsForCloudSync(nextState, now);
        void pushChangesToCloud(changes, ['settings:preferences']);
      },
      toggleTheme: () => {
        const now = new Date().toISOString();
        const nextState: NomadAppState = {
          ...stateRef.current,
          theme: stateRef.current.theme === 'dark' ? 'light' : 'dark',
        };
        setState(nextState);
        const changes = createEmptyChangeSet();
        changes.settings = sanitizeSettingsForCloudSync(nextState, now);
        void pushChangesToCloud(changes, ['settings:preferences']);
      },
      updateDeviceRecords: (edit) => setState((prev) => ({ ...prev, ...edit(prev) })),
      saveDestinations: (destinationIds) => {
        const now = new Date().toISOString();
        const prev = stateRef.current;
        const added = [...new Set(destinationIds)].filter((id) => !prev.savedDestinationIds.includes(id));
        if (added.length === 0) return;
        setState((s) => ({ ...s, savedDestinationIds: [...new Set([...s.savedDestinationIds, ...added])] }));
        const changes = createEmptyChangeSet();
        for (const id of added) {
          const safeId = toValidFirestoreDocId(id, 'dest');
          changes.destinationMeta.push({
            id: safeId,
            destinationId: safeId,
            saved: true,
            personalNotes: (prev.destinationNotes[id] || '').slice(0, 10000),
            deleted: false,
            clientUpdatedAt: now,
          });
        }
        void pushChangesToCloud(changes, changes.destinationMeta.map((m) => `destinationMeta:${m.id}`));
      },
      toggleSaveDestination: (destinationId) => {
        const now = new Date().toISOString();
        const prev = stateRef.current;
        const exists = prev.savedDestinationIds.includes(destinationId);
        const nextSaved = !exists;
        const nextSavedIds = exists
          ? prev.savedDestinationIds.filter((id) => id !== destinationId)
          : [...prev.savedDestinationIds, destinationId];
        setState({ ...prev, savedDestinationIds: nextSavedIds });

        const safeId = toValidFirestoreDocId(destinationId, 'dest');
        const notes = prev.destinationNotes[destinationId] || '';
        const changes = createEmptyChangeSet();
        changes.destinationMeta.push({
          id: safeId,
          destinationId: safeId,
          saved: nextSaved,
          personalNotes: notes.slice(0, 10000),
          deleted: !nextSaved && notes.trim().length === 0,
          clientUpdatedAt: now,
        });
        void pushChangesToCloud(changes, [`destinationMeta:${safeId}`]);
      },
      setDestinationNote: (destinationId, note) => {
        const now = new Date().toISOString();
        const prev = stateRef.current;
        setState({
          ...prev,
          destinationNotes: {
            ...prev.destinationNotes,
            [destinationId]: note,
          },
        });

        const safeId = toValidFirestoreDocId(destinationId, 'dest');
        const saved = prev.savedDestinationIds.includes(destinationId);
        const changes = createEmptyChangeSet();
        changes.destinationMeta.push({
          id: safeId,
          destinationId: safeId,
          saved,
          personalNotes: note.slice(0, 10000),
          deleted: !saved && note.trim().length === 0,
          clientUpdatedAt: now,
        });
        void pushChangesToCloud(changes, [`destinationMeta:${safeId}`]);
      },
      importCustomDestinations: (newDests) => {
        const now = new Date().toISOString();
        setState((prev) => ({
          ...prev,
          // A record with an existing ID is an edit, so it replaces the old one
          customDestinations: [
            ...prev.customDestinations.filter((d) => !newDests.some((n) => n.id === d.id)),
            ...newDests,
          ],
        }));
        const changes = createEmptyChangeSet();
        const keys: string[] = [];
        for (const d of newDests) {
          const rec = sanitizeCustomDestinationForCloudSync(d, false, now);
          changes.customDestinations.push(rec);
          keys.push(`customDestinations:${rec.id}`);
        }
        void pushChangesToCloud(changes, keys);
      },
      deleteCustomDestination: (destinationId) => {
        const now = new Date().toISOString();
        const prev = stateRef.current;
        const existing = prev.customDestinations.find((d) => d.id === destinationId);
        if (!existing) return;
        const { [destinationId]: _note, ...destinationNotes } = prev.destinationNotes;
        const hadMeta = prev.savedDestinationIds.includes(destinationId) || _note !== undefined;
        setState({
          ...prev,
          customDestinations: prev.customDestinations.filter((d) => d.id !== destinationId),
          savedDestinationIds: prev.savedDestinationIds.filter((id) => id !== destinationId),
          destinationNotes,
        });
        const rec = sanitizeCustomDestinationForCloudSync(existing, true, now);
        updateSyncMeta((meta) => ({
          ...meta,
          tombstones: {
            ...meta.tombstones,
            customDestinations: { ...meta.tombstones.customDestinations, [rec.id]: now },
            ...(hadMeta && {
              destinationMeta: { ...meta.tombstones.destinationMeta, [rec.id]: now },
            }),
          },
        }));
        const changes = createEmptyChangeSet();
        changes.customDestinations.push(rec);
        const keys = [`customDestinations:${rec.id}`];
        if (hadMeta) {
          changes.destinationMeta.push({
            id: rec.id,
            destinationId: rec.id,
            saved: false,
            personalNotes: '',
            deleted: true,
            clientUpdatedAt: now,
          });
          keys.push(`destinationMeta:${rec.id}`);
        }
        void pushChangesToCloud(changes, keys);
      },
      upsertSavedPlace: (place) => {
        const now = new Date().toISOString();
        const updated = { ...place, updatedAt: now };
        setState((prev) => {
          const idx = prev.savedPlaces.findIndex((p) => p.id === updated.id);
          const next = [...prev.savedPlaces];
          if (idx >= 0) next[idx] = updated;
          else next.unshift(updated);
          return { ...prev, savedPlaces: next };
        });
        const { record } = sanitizePlaceForCloudSync(updated, false, now);
        const changes = createEmptyChangeSet();
        changes.savedPlaces.push(record);
        void pushChangesToCloud(changes, [`savedPlaces:${record.id}`]);
      },
      deleteSavedPlace: (placeId) => {
        const now = new Date().toISOString();
        const existingPlace = stateRef.current.savedPlaces.find((p) => p.id === placeId);
        setState((prev) => ({
          ...prev,
          savedPlaces: prev.savedPlaces.filter((p) => p.id !== placeId),
        }));
        const safeId = toValidFirestoreDocId(placeId, 'place');
        updateSyncMeta((prev) => ({
          ...prev,
          tombstones: {
            ...prev.tombstones,
            savedPlaces: { ...prev.tombstones.savedPlaces, [safeId]: now },
          },
        }));
        if (existingPlace) {
          const { record } = sanitizePlaceForCloudSync(existingPlace, true, now);
          const changes = createEmptyChangeSet();
          changes.savedPlaces.push(record);
          void pushChangesToCloud(changes, [`savedPlaces:${record.id}`]);
        }
      },
      upsertCollection: (collection) => {
        const now = new Date().toISOString();
        const updated = { ...collection, updatedAt: now };
        setState((prev) => {
          const idx = prev.collections.findIndex((c) => c.id === updated.id);
          const next = [...prev.collections];
          if (idx >= 0) next[idx] = updated;
          else next.push(updated);
          return { ...prev, collections: next };
        });
        const rec = sanitizeCollectionForCloudSync(updated, false, now);
        const changes = createEmptyChangeSet();
        changes.collections.push(rec);
        void pushChangesToCloud(changes, [`collections:${rec.id}`]);
      },
      deleteCollection: (collectionId) => {
        const now = new Date().toISOString();
        const existingCol = stateRef.current.collections.find((c) => c.id === collectionId);
        const affectedPlaces = stateRef.current.savedPlaces
          .filter((p) => p.collectionIds.includes(collectionId))
          .map((p) => ({
            ...p,
            collectionIds: p.collectionIds.filter((id) => id !== collectionId),
            updatedAt: now,
          }));

        setState((prev) => ({
          ...prev,
          collections: prev.collections.filter((c) => c.id !== collectionId),
          savedPlaces: prev.savedPlaces.map((p) =>
            p.collectionIds.includes(collectionId)
              ? { ...p, collectionIds: p.collectionIds.filter((id) => id !== collectionId), updatedAt: now }
              : p
          ),
        }));

        const safeId = toValidFirestoreDocId(collectionId, 'col');
        updateSyncMeta((prev) => ({
          ...prev,
          tombstones: {
            ...prev.tombstones,
            collections: { ...prev.tombstones.collections, [safeId]: now },
          },
        }));

        const changes = createEmptyChangeSet();
        const keys: string[] = [];
        if (existingCol) {
          const rec = sanitizeCollectionForCloudSync(existingCol, true, now);
          changes.collections.push(rec);
          keys.push(`collections:${rec.id}`);
        }
        for (const p of affectedPlaces) {
          const { record } = sanitizePlaceForCloudSync(p, false, now);
          changes.savedPlaces.push(record);
          keys.push(`savedPlaces:${record.id}`);
        }
        if (keys.length > 0) void pushChangesToCloud(changes, keys);
      },
      upsertLifestylePlan: (plan) => {
        const now = new Date().toISOString();
        const updated = { ...plan, updatedAt: now };
        setState((prev) => {
          const idx = prev.lifestylePlans.findIndex((p) => p.id === updated.id);
          const next = [...prev.lifestylePlans];
          if (idx >= 0) next[idx] = updated;
          else next.unshift(updated);
          return { ...prev, lifestylePlans: next };
        });
        const rec = sanitizeLifestylePlanForCloudSync(updated, false, now);
        const changes = createEmptyChangeSet();
        changes.lifestylePlans.push(rec);
        void pushChangesToCloud(changes, [`lifestylePlans:${rec.id}`]);
      },
      deleteLifestylePlan: (planId) => {
        const now = new Date().toISOString();
        const existingPlan = stateRef.current.lifestylePlans.find((p) => p.id === planId);
        setState((prev) => ({
          ...prev,
          lifestylePlans: prev.lifestylePlans.filter((p) => p.id !== planId),
        }));
        const safeId = toValidFirestoreDocId(planId, 'plan');
        updateSyncMeta((prev) => ({
          ...prev,
          tombstones: {
            ...prev.tombstones,
            lifestylePlans: { ...prev.tombstones.lifestylePlans, [safeId]: now },
          },
        }));
        if (existingPlan) {
          const rec = sanitizeLifestylePlanForCloudSync(existingPlan, true, now);
          const changes = createEmptyChangeSet();
          changes.lifestylePlans.push(rec);
          void pushChangesToCloud(changes, [`lifestylePlans:${rec.id}`]);
        }
      },
      setPreferredLifestylePlan: (planId, destinationId) => {
        const now = new Date().toISOString();
        const updatedPlans: LifestylePlan[] = [];
        setState((prev) => ({
          ...prev,
          lifestylePlans: prev.lifestylePlans.map((p) => {
            if (p.destinationId !== destinationId) return p;
            const next = { ...p, isPreferred: p.id === planId, updatedAt: now };
            updatedPlans.push(next);
            return next;
          }),
        }));
        const changes = createEmptyChangeSet();
        const keys: string[] = [];
        for (const p of updatedPlans) {
          const rec = sanitizeLifestylePlanForCloudSync(p, false, now);
          changes.lifestylePlans.push(rec);
          keys.push(`lifestylePlans:${rec.id}`);
        }
        if (keys.length > 0) void pushChangesToCloud(changes, keys);
      },
      upsertTrip: (trip) => {
        const now = new Date().toISOString();
        const updated = { ...trip, updatedAt: now };
        setState((prev) => {
          const idx = prev.trips.findIndex((t) => t.id === updated.id);
          const next = [...prev.trips];
          if (idx >= 0) next[idx] = updated;
          else next.unshift(updated);
          return { ...prev, trips: next };
        });
        const tripRec = sanitizeTripForCloudSync(updated, false, now);
        const changes = createEmptyChangeSet();
        changes.trips.push(tripRec);
        const keys = [`trips:${tripRec.id}`];
        for (const exp of updated.expenses || []) {
          const expRec = sanitizeExpenseForCloudSync(tripRec.id, exp, false, now);
          changes.expenses.push(expRec);
          keys.push(`expenses:${expRec.id}`);
        }
        void pushChangesToCloud(changes, keys);
      },
      deleteTrip: (tripId) => {
        const now = new Date().toISOString();
        const existingTrip = stateRef.current.trips.find((t) => t.id === tripId);
        setState((prev) => ({
          ...prev,
          trips: prev.trips.filter((t) => t.id !== tripId),
          packingLists: prev.packingLists.filter((l) => l.id !== tripId),
        }));
        const safeId = toValidFirestoreDocId(tripId, 'trip');
        updateSyncMeta((prev) => ({
          ...prev,
          tombstones: {
            ...prev.tombstones,
            trips: { ...prev.tombstones.trips, [safeId]: now },
          },
        }));
        if (existingTrip) {
          const changes = createEmptyChangeSet();
          const tripRec = sanitizeTripForCloudSync(existingTrip, true, now);
          changes.trips.push(tripRec);
          const keys = [`trips:${tripRec.id}`];
          for (const exp of existingTrip.expenses || []) {
            const expRec = sanitizeExpenseForCloudSync(tripRec.id, exp, true, now);
            changes.expenses.push(expRec);
            keys.push(`expenses:${expRec.id}`);
          }
          void pushChangesToCloud(changes, keys);
        }
      },
      updateStayInTrip: (tripId, stayId, patch) => {
        const now = new Date().toISOString();
        let updatedTrip: Trip | null = null;
        setState((prev) => ({
          ...prev,
          trips: prev.trips.map((trip) => {
            if (trip.id !== tripId) return trip;
            updatedTrip = {
              ...trip,
              updatedAt: now,
              stays: trip.stays.map((s) => (s.id === stayId ? { ...s, ...patch } : s)),
            };
            return updatedTrip;
          }),
        }));
        if (updatedTrip) {
          const tripRec = sanitizeTripForCloudSync(updatedTrip, false, now);
          const changes = createEmptyChangeSet();
          changes.trips.push(tripRec);
          void pushChangesToCloud(changes, [`trips:${tripRec.id}`]);
        }
      },
      addExpenseToTrip: (tripId, expense) => {
        const now = new Date().toISOString();
        const existingTrip = stateRef.current.trips.find((t) => t.id === tripId);
        setState((prev) => ({
          ...prev,
          trips: prev.trips.map((trip) =>
            trip.id === tripId
              ? { ...trip, expenses: [expense, ...trip.expenses], updatedAt: now }
              : trip
          ),
        }));
        const changes = createEmptyChangeSet();
        const keys: string[] = [];
        // Ensure parent trip is included if not yet known on cloud
        const safeTripId = toValidFirestoreDocId(tripId, 'trip');
        if (existingTrip && !knownDocKeysRef.current.has(`trips:${safeTripId}`)) {
          const tripRec = sanitizeTripForCloudSync(existingTrip, false, now);
          changes.trips.push(tripRec);
          keys.push(`trips:${tripRec.id}`);
        }
        const expRec = sanitizeExpenseForCloudSync(tripId, expense, false, now);
        changes.expenses.push(expRec);
        keys.push(`expenses:${expRec.id}`);
        void pushChangesToCloud(changes, keys);
      },
      deleteExpenseFromTrip: (tripId, expenseId) => {
        const now = new Date().toISOString();
        const existingTrip = stateRef.current.trips.find((t) => t.id === tripId);
        const existingExp = existingTrip?.expenses.find((e) => e.id === expenseId);
        setState((prev) => ({
          ...prev,
          trips: prev.trips.map((trip) =>
            trip.id === tripId
              ? {
                  ...trip,
                  expenses: trip.expenses.filter((e) => e.id !== expenseId),
                  updatedAt: now,
                }
              : trip
          ),
        }));
        const safeExpId = toValidFirestoreDocId(expenseId, 'exp');
        updateSyncMeta((prev) => ({
          ...prev,
          tombstones: {
            ...prev.tombstones,
            expenses: { ...prev.tombstones.expenses, [safeExpId]: now },
          },
        }));
        if (existingExp) {
          const expRec = sanitizeExpenseForCloudSync(tripId, existingExp, true, now);
          const changes = createEmptyChangeSet();
          changes.expenses.push(expRec);
          void pushChangesToCloud(changes, [`expenses:${expRec.id}`]);
        }
      },
      upsertVisaLog: (log) => {
        const now = new Date().toISOString();
        setState((prev) => {
          const idx = prev.visaLogs.findIndex((l) => l.id === log.id);
          const next = [...prev.visaLogs];
          if (idx >= 0) next[idx] = log;
          else next.unshift(log);
          return { ...prev, visaLogs: next };
        });
        const rec = sanitizeVisaLogForCloudSync(log, false, now);
        const changes = createEmptyChangeSet();
        changes.visaLogs.push(rec);
        void pushChangesToCloud(changes, [`visaLogs:${rec.id}`]);
      },
      deleteVisaLog: (logId) => {
        const now = new Date().toISOString();
        const existingLog = stateRef.current.visaLogs.find((l) => l.id === logId);
        setState((prev) => ({
          ...prev,
          visaLogs: prev.visaLogs.filter((l) => l.id !== logId),
        }));
        const safeId = toValidFirestoreDocId(logId, 'visa');
        updateSyncMeta((prev) => ({
          ...prev,
          tombstones: {
            ...prev.tombstones,
            visaLogs: { ...prev.tombstones.visaLogs, [safeId]: now },
          },
        }));
        if (existingLog) {
          const rec = sanitizeVisaLogForCloudSync(existingLog, true, now);
          const changes = createEmptyChangeSet();
          changes.visaLogs.push(rec);
          void pushChangesToCloud(changes, [`visaLogs:${rec.id}`]);
        }
      },
      upsertResearchItem: (item) => {
        const now = new Date().toISOString();
        setState((prev) => {
          const idx = prev.researchItems.findIndex((r) => r.id === item.id);
          const next = [...prev.researchItems];
          if (idx >= 0) next[idx] = item;
          else next.unshift(item);
          return { ...prev, researchItems: next };
        });
        const rec = sanitizeResearchItemForCloudSync(item, false, now);
        const changes = createEmptyChangeSet();
        changes.researchItems.push(rec);
        void pushChangesToCloud(changes, [`researchItems:${rec.id}`]);
      },
      deleteResearchItem: (itemId) => {
        const now = new Date().toISOString();
        const existingItem = stateRef.current.researchItems.find((r) => r.id === itemId);
        setState((prev) => ({
          ...prev,
          researchItems: prev.researchItems.filter((r) => r.id !== itemId),
        }));
        const safeId = toValidFirestoreDocId(itemId, 'research');
        updateSyncMeta((prev) => ({
          ...prev,
          tombstones: {
            ...prev.tombstones,
            researchItems: { ...prev.tombstones.researchItems, [safeId]: now },
          },
        }));
        if (existingItem) {
          const rec = sanitizeResearchItemForCloudSync(existingItem, true, now);
          const changes = createEmptyChangeSet();
          changes.researchItems.push(rec);
          void pushChangesToCloud(changes, [`researchItems:${rec.id}`]);
        }
      },
      updateExchangeRates: (config) => {
        const now = new Date().toISOString();
        const source = getExchangeRateSource(config);
        const normalizedConfig: ExchangeRatesConfig = {
          ...config,
          mode: source === 'manual' ? 'manual' : source === 'live' ? 'live' : 'demonstration',
          exchangeRateSource: source,
          exchangeRatesUpdatedAt:
            source === 'demo' ? null : (config.exchangeRatesUpdatedAt ?? now),
          lastUpdated: config.lastUpdated || now.slice(0, 10),
        };
        const nextState: NomadAppState = {
          ...stateRef.current,
          exchangeRates: normalizedConfig,
        };
        setState(nextState);
        setExchangeRatesError(null);
        const changes = createEmptyChangeSet();
        changes.settings = sanitizeSettingsForCloudSync(nextState, now);
        void pushChangesToCloud(changes, ['settings:preferences']);
      },
      refreshExchangeRates,
      exchangeRatesLoading,
      exchangeRatesError,
      resetToDemoData: () => {
        // Safety guard: pause cloud sync before local demo reset so cloud records are never overwritten
        if (syncEnabled) pauseCloudSync();
        const seeded = createInitialAppState();
        seeded.preferences.onboardingCompleted = true;
        localStorageAdapter.save(seeded);
        setState(seeded);
        setExchangeRatesError(null);
      },
      clearAllLocalData: () => {
        // Safety guard: pause cloud sync before local wipe so cloud records remain protected
        if (syncEnabled) pauseCloudSync();
        const cleared = localStorageAdapter.clear();
        clearCachedGoogleCalendarEvents();
        clearWeatherCache();
        clearClimateCache();
        setState(cleared);
        setExchangeRatesError(null);
      },
      importBackupJSON: (raw) => {
        const merged = localStorageAdapter.importJSON(raw);
        setState(merged);
        setExchangeRatesError(null);
        // If cloud sync is active, open Migration Preview rather than silently overwriting cloud records
        if (user && syncEnabled) {
          pauseCloudSync();
          void openMigrationPreview(user);
        }
      },
      exportBackupJSON: () => localStorageAdapter.exportJSON(state),
    }),
    [
      state,
      allDestinations,
      cloudSync,
      pushChangesToCloud,
      updateSyncMeta,
      syncEnabled,
      pauseCloudSync,
      user,
      openMigrationPreview,
      refreshExchangeRates,
      exchangeRatesLoading,
      exchangeRatesError,
    ]
  );

  return <NomadContext.Provider value={value}>{children}</NomadContext.Provider>;
};

export function useNomad(): NomadContextValue {
  const ctx = useContext(NomadContext);
  if (!ctx) throw new Error('useNomad must be used inside NomadProvider');
  return ctx;
}
