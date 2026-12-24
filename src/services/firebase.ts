import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

const rawFirestoreDatabaseId = (
  firebaseConfig as { firestoreDatabaseId?: string }
).firestoreDatabaseId?.trim();

export const firestoreDatabaseId = rawFirestoreDatabaseId || '(default)';

export const isFirebaseConfigured = Boolean(
  firebaseConfig &&
    firebaseConfig.apiKey &&
    firebaseConfig.projectId
);

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

if (isFirebaseConfigured) {
  appInstance = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  authInstance = getAuth(appInstance);
  try {
    dbInstance = rawFirestoreDatabaseId
      ? initializeFirestore(
          appInstance,
          {
            localCache: persistentLocalCache({
              tabManager: persistentMultipleTabManager(),
            }),
          },
          rawFirestoreDatabaseId
        )
      : initializeFirestore(appInstance, {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        });
  } catch {
    // Fallback if persistent cache is already initialised or restricted by browser privacy mode
    dbInstance = rawFirestoreDatabaseId
      ? getFirestore(appInstance, rawFirestoreDatabaseId)
      : getFirestore(appInstance);
  }
}

export const firebaseApp = appInstance;
export const auth = authInstance;
export const db = dbInstance;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
] as const;

export const googleCalendarProvider = new GoogleAuthProvider();
for (const scope of GOOGLE_CALENDAR_SCOPES) {
  googleCalendarProvider.addScope(scope);
}
googleCalendarProvider.setCustomParameters({ prompt: 'select_account' });

// Keep Google Calendar OAuth access token strictly in memory (never in localStorage, sessionStorage, or Firestore)
let cachedCalendarAccessToken: string | null = null;
let cachedCalendarAccountEmail: string | null = null;

type CalendarTokenListener = (state: { accessToken: string | null; email: string | null }) => void;
const calendarTokenListeners = new Set<CalendarTokenListener>();

function notifyCalendarTokenListeners(): void {
  const snapshot = {
    accessToken: cachedCalendarAccessToken,
    email: cachedCalendarAccountEmail,
  };
  for (const listener of calendarTokenListeners) {
    listener(snapshot);
  }
}

export function getCalendarAccessToken(): string | null {
  return cachedCalendarAccessToken;
}

export function getCalendarAccountEmail(): string | null {
  return cachedCalendarAccountEmail;
}

export function clearCalendarAccessToken(): void {
  if (cachedCalendarAccessToken === null && cachedCalendarAccountEmail === null) return;
  cachedCalendarAccessToken = null;
  cachedCalendarAccountEmail = null;
  notifyCalendarTokenListeners();
}

export function subscribeCalendarToken(listener: CalendarTokenListener): () => void {
  calendarTokenListeners.add(listener);
  return () => {
    calendarTokenListeners.delete(listener);
  };
}

if (authInstance) {
  onAuthStateChanged(authInstance, (user) => {
    if (!user) {
      clearCalendarAccessToken();
    }
  });
}

/**
 * Signs in (or re-authorises) via Firebase GoogleAuthProvider with the
 * `calendar.events` scope and caches the short-lived OAuth access token in memory.
 */
export async function connectGoogleCalendar(): Promise<{
  accessToken: string;
  email: string | null;
  displayName: string | null;
}> {
  if (!auth || !isFirebaseConfigured) {
    throw new Error('Firebase Authentication is not configured in this environment.');
  }
  const result = await signInWithPopup(auth, googleCalendarProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;
  if (!accessToken) {
    throw new Error(
      'Google sign-in completed without granting Calendar access. Please allow Google Calendar permission and try again.'
    );
  }
  cachedCalendarAccessToken = accessToken;
  cachedCalendarAccountEmail = result.user.email || null;
  notifyCalendarTokenListeners();
  return {
    accessToken,
    email: result.user.email || null,
    displayName: result.user.displayName || null,
  };
}

export function formatFirestoreErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return 'Free Spark plan daily Firestore quota reached. Your edits remain safely saved on this device and will sync once quota resets.';
  }
  if (lower.includes('permission-denied') || lower.includes('permission_denied') || lower.includes('missing or insufficient permissions')) {
    return 'Cloud sync permission denied. Publish the latest firestore.rules in the Firebase console, check your Google account email is verified, then sign in again. Your edits are saved on this device.';
  }
  if (lower.includes('unavailable') || lower.includes('offline') || lower.includes('network')) {
    return 'You appear to be offline. Changes are saved locally and queued for automatic synchronisation on reconnection.';
  }
  if (lower.includes('popup-closed-by-user')) {
    return 'Google sign-in popup was closed before completing sign-in.';
  }
  if (lower.includes('popup-blocked')) {
    return 'Your browser blocked the Google sign-in popup. Please allow popups for NomadHQ and try again.';
  }
  return raw;
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const currentUser = auth?.currentUser;
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export type ConnectionCheckStatus = 'unchecked' | 'reachable' | 'offline' | 'unconfigured';

let connectionCheckPromise: Promise<ConnectionCheckStatus> | null = null;

/**
 * Verifies live reachability of the provisioned Firestore database on boot
 * without blocking anonymous local-first usage.
 */
export function testConnection(): Promise<ConnectionCheckStatus> {
  if (!db) return Promise.resolve('unconfigured');
  if (connectionCheckPromise) return connectionCheckPromise;

  connectionCheckPromise = (async () => {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
      return 'reachable';
    } catch (error) {
      if (error instanceof Error && error.message.toLowerCase().includes('the client is offline')) {
        console.error(
          'Please check your Firebase configuration — Firestore reported the client is offline.'
        );
        return 'offline';
      }
      // Permission-denied on /test/connection proves live server reachability under default-deny rules
      return 'reachable';
    }
  })();

  return connectionCheckPromise;
}

if (typeof window !== 'undefined' && isFirebaseConfigured) {
  void testConnection();
}
