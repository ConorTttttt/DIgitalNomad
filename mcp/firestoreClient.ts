import firebaseConfig from '../firebase-applet-config.json';
import { readCredentials, saveCredentials } from '../server/mcpCredentials';

/** Minimal Firestore REST client that signs in as the user, so `firestore.rules` apply. */

export type Fields = Record<string, unknown>;
export interface StoredDoc {
  fields: Fields;
  updateTime: string;
}
export interface DocWrite {
  path: string; // "<subcollection>/<id>"
  /** Fields to set; `undefined` removes a field. */
  fields: Fields;
  /** The version being replaced, or null to create. */
  updateTime: string | null;
}

/** Another device changed a record after it was read. */
export class StaleDataError extends Error {}

const { FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST } = process.env;
// Must match the app's choice in src/services/firebase.ts
const databaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId?.trim() || '(default)';
const database = `projects/${firebaseConfig.projectId}/databases/${databaseId}/documents`;
const firestoreUrl = `${FIRESTORE_EMULATOR_HOST ? `http://${FIRESTORE_EMULATOR_HOST}` : 'https://firestore.googleapis.com'}/v1/${database}`;
const tokenUrl = `${FIREBASE_AUTH_EMULATOR_HOST ? `http://${FIREBASE_AUTH_EMULATOR_HOST}/` : 'https://'}securetoken.googleapis.com/v1/token?key=${firebaseConfig.apiKey}`;

type Value = Record<string, unknown>;

export function encodeValue(value: unknown): Value {
  if (value === null) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  return { mapValue: { fields: encodeFields(value as Fields) } };
}

const encodeFields = (fields: Fields): Record<string, Value> =>
  Object.fromEntries(
    Object.entries(fields)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, encodeValue(v)])
  );

export function decodeValue(value: Value): unknown {
  if ('integerValue' in value) return Number(value.integerValue);
  if ('arrayValue' in value) {
    return ((value.arrayValue as { values?: Value[] }).values ?? []).map(decodeValue);
  }
  if ('mapValue' in value) return decodeFields((value.mapValue as { fields?: Record<string, Value> }).fields);
  return Object.values(value)[0];
}

const decodeFields = (fields: Record<string, Value> = {}): Fields =>
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decodeValue(v)]));

let session: { uid: string; idToken: string; expiresAt: number } | null = null;

async function signIn(): Promise<{ uid: string; idToken: string }> {
  const credentials = readCredentials();
  if (!credentials) {
    session = null;
    throw new Error(
      'NomadHQ is not connected. Run "npm run dev", open http://localhost:3000, go to Profile, turn on Cloud Sync and choose "Connect AI assistant".'
    );
  }
  if (session?.uid === credentials.uid && session.expiresAt > Date.now()) return session;

  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: credentials.refreshToken }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, string> & { error?: { message?: string } };
  if (!res.ok) {
    throw new Error(
      `NomadHQ sign-in failed (${body.error?.message ?? res.status}). If this continues, disconnect and reconnect the AI assistant under Profile.`
    );
  }
  if (body.refresh_token && body.refresh_token !== credentials.refreshToken) {
    saveCredentials({ ...credentials, refreshToken: body.refresh_token });
  }
  const next = {
    uid: credentials.uid,
    idToken: body.id_token,
    expiresAt: Date.now() + (Number(body.expires_in) - 60) * 1000,
  };
  session = next;
  return next;
}

async function request(url: string, idToken: string, body?: unknown): Promise<unknown> {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.ok) return res.json();
  const error = ((await res.json().catch(() => ({}))) as { error?: { status?: string } }).error;
  const status = error?.status ?? String(res.status);
  if (['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'ABORTED'].includes(status)) {
    throw new StaleDataError('Your planner changed at the same time. Please try again.');
  }
  if (status === 'NOT_FOUND') return null;
  if (status === 'PERMISSION_DENIED') {
    throw new Error('Firestore refused this: a value is not allowed by the security rules, the latest firestore.rules have not been published, or the sign-in is no longer valid.');
  }
  if (status === 'RESOURCE_EXHAUSTED') throw new Error('The free daily Firestore quota has been reached. Try again tomorrow.');
  throw new Error(`Firestore request failed (${status}).`);
}

export async function currentUid(): Promise<string> {
  return (await signIn()).uid;
}

export async function hasProfile(): Promise<boolean> {
  const { uid, idToken } = await signIn();
  return (await request(`${firestoreUrl}/users/${uid}`, idToken)) !== null;
}

/** Every record in one of the user's subcollections, keyed by document id. */
export async function readCollection(name: string): Promise<Map<string, StoredDoc>> {
  const { uid, idToken } = await signIn();
  const rows = (await request(`${firestoreUrl}/users/${uid}:runQuery`, idToken, {
    structuredQuery: {
      from: [{ collectionId: name }],
      where: {
        fieldFilter: { field: { fieldPath: 'ownerId' }, op: 'EQUAL', value: { stringValue: uid } },
      },
    },
  })) as { document?: { name: string; fields: Record<string, Value>; updateTime: string } }[];
  return new Map(
    rows.flatMap(({ document: d }) =>
      d ? [[d.name.split('/').at(-1)!, { fields: decodeFields(d.fields), updateTime: d.updateTime }]] : []
    )
  );
}

/** Applies all writes together, or none if any record changed since it was read. */
export async function commitWrites(writes: DocWrite[]): Promise<void> {
  const { uid, idToken } = await signIn();
  await request(`${firestoreUrl}:commit`, idToken, {
    writes: writes.map(({ path, fields, updateTime }) => {
      const create = updateTime === null;
      const serverTime = (fieldPath: string) => ({ fieldPath, setToServerValue: 'REQUEST_TIME' });
      return {
        update: {
          name: `${database}/users/${uid}/${path}`,
          fields: encodeFields(create ? { ...fields, ownerId: uid } : fields),
        },
        ...(create ? {} : { updateMask: { fieldPaths: Object.keys(fields) } }),
        updateTransforms: [serverTime('updatedAt'), ...(create ? [serverTime('createdAt')] : [])],
        currentDocument: create ? { exists: false } : { updateTime },
      };
    }),
  });
}
