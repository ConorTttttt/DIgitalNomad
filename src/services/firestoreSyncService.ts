import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from './firebase';
import {
  createEmptyCloudSnapshot,
  stripUndefinedDeep,
  type CloudCollectionRecord,
  type CloudCustomDestinationRecord,
  type CloudDestinationMetaRecord,
  type CloudExpenseRecord,
  type CloudLifestylePlanRecord,
  type CloudSavedPlaceRecord,
  type CloudSettingsRecord,
  type CloudSnapshot,
  type CloudTripRecord,
  type CloudResearchItemRecord,
  type CloudVisaLogRecord,
  type SyncChangeSet,
  type SyncEntityType,
} from '../utils/cloudSyncEngine';
import { CURRENT_SCHEMA_VERSION } from './storageAdapter';

// Records beyond the limit look deleted to this device, so keep it well above real use.
const SUBCOLLECTION_LIMIT = 5000;
const MAX_BATCH_OPS = 350;

export interface CloudAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
}

export function mapFirebaseUser(user: User | null): CloudAuthUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    emailVerified: user.emailVerified,
  };
}

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'NomadHQ Web';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS Safari / PWA';
  if (/Android/i.test(ua)) return 'Android Browser / PWA';
  if (/Mac/i.test(ua)) return 'macOS Browser';
  if (/Windows/i.test(ua)) return 'Windows Browser';
  if (/Linux/i.test(ua)) return 'Linux Browser';
  return 'NomadHQ Web';
}

export async function signInWithGoogleAccount(): Promise<CloudAuthUser> {
  if (!auth || !isFirebaseConfigured) {
    throw new Error('Firebase Authentication is not configured in this environment.');
  }
  const result = await signInWithPopup(auth, googleProvider);
  const mapped = mapFirebaseUser(result.user);
  if (!mapped) {
    throw new Error('Sign-in succeeded without a user session.');
  }
  return mapped;
}

export async function signOutFromGoogleAccount(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

export function subscribeToAuthState(
  onChange: (user: CloudAuthUser | null) => void
): () => void {
  if (!auth) {
    onChange(null);
    return () => {};
  }
  return onAuthStateChanged(auth, (user) => {
    onChange(mapFirebaseUser(user));
  });
}

function stripServerFields<T extends object>(docData: DocumentData): T {
  const { ownerId: _ownerId, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = docData;
  return rest as unknown as T;
}

/**
 * Reads the user's complete record-level cloud snapshot using owner-filtered,
 * Spark-plan-bounded queries (`where('ownerId', '==', uid)`, `limit(5000)`).
 */
export async function fetchCloudSnapshot(uid: string): Promise<{
  snapshot: CloudSnapshot;
  knownDocKeys: Set<string>;
}> {
  if (!db) {
    throw new Error('Cloud Firestore is not configured.');
  }

  const snapshot = createEmptyCloudSnapshot();
  const knownDocKeys = new Set<string>();

  const profilePath = `users/${uid}`;
  try {
    const profileSnap = await getDoc(doc(db, 'users', uid));
    snapshot.hasRemoteProfile = profileSnap.exists();
    if (profileSnap.exists()) {
      knownDocKeys.add('profile');
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }

  if (!snapshot.hasRemoteProfile) {
    return { snapshot, knownDocKeys };
  }

  const loadSubcollection = async <T extends { id: string }>(
    subcol: SyncEntityType,
    target: Record<string, T> | null,
    onSettings?: (rec: CloudSettingsRecord) => void
  ) => {
    const colPath = `users/${uid}/${subcol}`;
    try {
      const q = query(
        collection(db!, 'users', uid, subcol),
        where('ownerId', '==', uid),
        limit(SUBCOLLECTION_LIMIT)
      );
      const snap = await getDocs(q);
      snap.forEach((docSnap) => {
        const cleaned = stripServerFields<Record<string, unknown>>(docSnap.data());
        knownDocKeys.add(`${subcol}:${docSnap.id}`);
        if (subcol === 'settings' && docSnap.id === 'preferences' && onSettings) {
          onSettings(cleaned as unknown as CloudSettingsRecord);
        } else if (target) {
          target[docSnap.id] = cleaned as unknown as T;
        }
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colPath);
    }
  };

  await Promise.all([
    loadSubcollection('settings', null, (rec) => {
      snapshot.settings = rec;
    }),
    loadSubcollection<CloudDestinationMetaRecord>('destinationMeta', snapshot.destinationMeta),
    loadSubcollection<CloudCustomDestinationRecord>('customDestinations', snapshot.customDestinations),
    loadSubcollection<CloudSavedPlaceRecord>('savedPlaces', snapshot.savedPlaces),
    loadSubcollection<CloudCollectionRecord>('collections', snapshot.collections),
    loadSubcollection<CloudLifestylePlanRecord>('lifestylePlans', snapshot.lifestylePlans),
    loadSubcollection<CloudTripRecord>('trips', snapshot.trips),
    loadSubcollection<CloudExpenseRecord>('expenses', snapshot.expenses),
    loadSubcollection<CloudVisaLogRecord>('visaLogs', snapshot.visaLogs),
    loadSubcollection<CloudResearchItemRecord>('researchItems', snapshot.researchItems),
  ]);

  return { snapshot, knownDocKeys };
}

/** Drops the fields that `firestore.rules` never allow to change after creation. */
export function withoutImmutableFields(
  subcol: SyncEntityType,
  { id: _id, ...fields }: Record<string, unknown>
): Record<string, unknown> {
  if (subcol === 'expenses') delete fields.tripId;
  if (subcol === 'destinationMeta') delete fields.destinationId;
  return fields;
}

interface QueuedWriteOp {
  subcol: SyncEntityType;
  id: string;
  payload: Record<string, unknown>;
}

/**
 * Commits a batch of record-level changes to Firestore, ensuring:
 * 1. `/users/{uid}` root profile exists (created or updated in the first batch so `hasUserProfileAfter` passes).
 * 2. Parent `trips` are always written before or alongside `expenses` so `hasTripAfter` passes.
 * 3. `createdAt` is set on creates and preserved untouched on updates, with `updatedAt: serverTimestamp()`.
 */
export async function commitRecordChanges(
  uid: string,
  displayName: string | null,
  changes: SyncChangeSet,
  knownDocKeys: Set<string>
): Promise<Set<string>> {
  if (!db) {
    throw new Error('Cloud Firestore is not configured.');
  }

  const nextKnown = new Set(knownDocKeys);
  const ops: QueuedWriteOp[] = [];

  if (changes.settings) {
    ops.push({
      subcol: 'settings',
      id: 'preferences',
      payload: changes.settings as unknown as Record<string, unknown>,
    });
  }
  for (const r of changes.destinationMeta) ops.push({ subcol: 'destinationMeta', id: r.id, payload: r as unknown as Record<string, unknown> });
  for (const r of changes.customDestinations) ops.push({ subcol: 'customDestinations', id: r.id, payload: r as unknown as Record<string, unknown> });
  for (const r of changes.collections) ops.push({ subcol: 'collections', id: r.id, payload: r as unknown as Record<string, unknown> });
  for (const r of changes.savedPlaces) ops.push({ subcol: 'savedPlaces', id: r.id, payload: r as unknown as Record<string, unknown> });
  for (const r of changes.lifestylePlans) ops.push({ subcol: 'lifestylePlans', id: r.id, payload: r as unknown as Record<string, unknown> });
  // Trips MUST precede expenses so parent trip exists before/with expense creation
  for (const r of changes.trips) ops.push({ subcol: 'trips', id: r.id, payload: r as unknown as Record<string, unknown> });
  for (const r of changes.expenses) ops.push({ subcol: 'expenses', id: r.id, payload: r as unknown as Record<string, unknown> });
  for (const r of changes.visaLogs) ops.push({ subcol: 'visaLogs', id: r.id, payload: r as unknown as Record<string, unknown> });
  for (const r of changes.researchItems) ops.push({ subcol: 'researchItems', id: r.id, payload: r as unknown as Record<string, unknown> });

  const nowIso = new Date().toISOString();
  const profileRef = doc(db, 'users', uid);

  // Chunk writes into batches <= MAX_BATCH_OPS
  const totalBatches = Math.max(1, Math.ceil(ops.length / MAX_BATCH_OPS));
  for (let b = 0; b < totalBatches; b++) {
    const batch = writeBatch(db);
    const slice = ops.slice(b * MAX_BATCH_OPS, (b + 1) * MAX_BATCH_OPS);

    if (b === 0) {
      if (nextKnown.has('profile')) {
        batch.update(
          profileRef,
          stripUndefinedDeep({
            displayName: displayName ? displayName.slice(0, 120) : undefined,
            schemaVersion: CURRENT_SCHEMA_VERSION,
            syncEnabled: true,
            lastSyncedDevice: getDeviceLabel().slice(0, 120),
            lastSyncedAt: nowIso,
            updatedAt: serverTimestamp(),
          })
        );
      } else {
        batch.set(
          profileRef,
          stripUndefinedDeep({
            ownerId: uid,
            displayName: displayName ? displayName.slice(0, 120) : undefined,
            schemaVersion: CURRENT_SCHEMA_VERSION,
            syncEnabled: true,
            lastSyncedDevice: getDeviceLabel().slice(0, 120),
            lastSyncedAt: nowIso,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    for (const op of slice) {
      const key = `${op.subcol}:${op.id}`;
      const ref = doc(db, 'users', uid, op.subcol, op.id);
      const cleanPayload = stripUndefinedDeep(op.payload);
      if (nextKnown.has(key)) {
        // Update preserves immutable createdAt & ownerId
        const mutableFields = withoutImmutableFields(op.subcol, cleanPayload);
        batch.update(ref, {
          ...mutableFields,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          ...cleanPayload,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    try {
      await batch.commit();
      nextKnown.add('profile');
      for (const op of slice) {
        nextKnown.add(`${op.subcol}:${op.id}`);
      }
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        slice.length === 1 ? `users/${uid}/${slice[0].subcol}/${slice[0].id}` : `users/${uid}`
      );
    }
  }

  return nextKnown;
}

/**
 * Single-record upsert helper with safe create/update fallback (handles concurrent
 * creation on another device without violating immutable `createdAt`).
 */
export async function upsertSingleCloudRecord(
  uid: string,
  subcol: SyncEntityType,
  id: string,
  payload: Record<string, unknown>,
  knownDocKeys: Set<string>
): Promise<boolean> {
  if (!db) return false;
  const key = `${subcol}:${id}`;
  const path = `users/${uid}/${subcol}/${id}`;
  const ref = doc(db, 'users', uid, subcol, id);
  const cleanPayload = stripUndefinedDeep(payload);

  const tryUpdate = async () => {
    const mutableFields = withoutImmutableFields(subcol, cleanPayload);
    await updateDoc(ref, {
      ...mutableFields,
      updatedAt: serverTimestamp(),
    });
  };

  const tryCreate = async () => {
    await setDoc(ref, {
      ...cleanPayload,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  };

  try {
    if (knownDocKeys.has(key)) {
      try {
        await tryUpdate();
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('not-found') || msg.includes('no document to update')) {
          await tryCreate();
        } else {
          throw err;
        }
      }
    } else {
      try {
        await tryCreate();
      } catch (err) {
        // If another device created the same doc ID first, retry as update
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('permission-denied') || msg.includes('already exists')) {
          await tryUpdate();
        } else {
          throw err;
        }
      }
    }
    return true;
  } catch (err) {
    handleFirestoreError(err, knownDocKeys.has(key) ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export interface LiveCloudSubscriptionCallbacks {
  onSnapshotUpdate: (
    snapshot: CloudSnapshot,
    meta: { hasPendingWrites: boolean; fromCache: boolean; knownDocKeys: Set<string> }
  ) => void;
  onError: (error: Error) => void;
}

/**
 * Opens Spark-friendly bounded real-time `onSnapshot` listeners across all 9
 * per-user subcollections so edits from another device propagate automatically
 * and offline edits queue locally via Firestore persistent cache.
 */
export function subscribeToUserCloudData(
  uid: string,
  initialSnapshot: CloudSnapshot,
  initialKnownKeys: Set<string>,
  callbacks: LiveCloudSubscriptionCallbacks
): () => void {
  if (!db) return () => {};

  const currentSnapshot: CloudSnapshot = {
    hasRemoteProfile: true,
    settings: initialSnapshot.settings,
    destinationMeta: { ...initialSnapshot.destinationMeta },
    customDestinations: { ...initialSnapshot.customDestinations },
    savedPlaces: { ...initialSnapshot.savedPlaces },
    collections: { ...initialSnapshot.collections },
    lifestylePlans: { ...initialSnapshot.lifestylePlans },
    trips: { ...initialSnapshot.trips },
    expenses: { ...initialSnapshot.expenses },
    visaLogs: { ...initialSnapshot.visaLogs },
    researchItems: { ...initialSnapshot.researchItems },
  };
  const knownKeys = new Set<string>(initialKnownKeys);
  const pendingBySubcol = new Map<SyncEntityType, boolean>();
  const cacheBySubcol = new Map<SyncEntityType, boolean>();

  let emitTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleEmit = () => {
    if (emitTimer) clearTimeout(emitTimer);
    emitTimer = setTimeout(() => {
      const hasPendingWrites = Array.from(pendingBySubcol.values()).some(Boolean);
      const fromCache = Array.from(cacheBySubcol.values()).some(Boolean);
      callbacks.onSnapshotUpdate(
        {
          hasRemoteProfile: true,
          settings: currentSnapshot.settings,
          destinationMeta: { ...currentSnapshot.destinationMeta },
          customDestinations: { ...currentSnapshot.customDestinations },
          savedPlaces: { ...currentSnapshot.savedPlaces },
          collections: { ...currentSnapshot.collections },
          lifestylePlans: { ...currentSnapshot.lifestylePlans },
          trips: { ...currentSnapshot.trips },
          expenses: { ...currentSnapshot.expenses },
          visaLogs: { ...currentSnapshot.visaLogs },
          researchItems: { ...currentSnapshot.researchItems },
        },
        { hasPendingWrites, fromCache, knownDocKeys: new Set(knownKeys) }
      );
    }, 120);
  };

  const subcollections: SyncEntityType[] = [
    'settings',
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

  const unsubscribers: Unsubscribe[] = [];

  for (const subcol of subcollections) {
    const colPath = `users/${uid}/${subcol}`;
    const q = query(
      collection(db, 'users', uid, subcol),
      where('ownerId', '==', uid),
      limit(SUBCOLLECTION_LIMIT)
    );

    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (querySnap) => {
        pendingBySubcol.set(subcol, querySnap.metadata.hasPendingWrites);
        cacheBySubcol.set(subcol, querySnap.metadata.fromCache);

        if (subcol === 'settings') {
          querySnap.forEach((docSnap) => {
            knownKeys.add(`settings:${docSnap.id}`);
            if (docSnap.id === 'preferences') {
              currentSnapshot.settings = stripServerFields<CloudSettingsRecord>(docSnap.data());
            }
          });
        } else {
          const nextMap: Record<string, unknown> = {};
          querySnap.forEach((docSnap) => {
            knownKeys.add(`${subcol}:${docSnap.id}`);
            nextMap[docSnap.id] = stripServerFields<Record<string, unknown>>(docSnap.data());
          });
          (currentSnapshot as unknown as Record<string, unknown>)[subcol] = nextMap;
        }

        scheduleEmit();
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, colPath);
        } catch (wrapped) {
          callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    unsubscribers.push(unsub);
  }

  return () => {
    if (emitTimer) clearTimeout(emitTimer);
    for (const unsub of unsubscribers) {
      unsub();
    }
  };
}
