import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dataDir, writePrivateJson } from '../server/mcpCredentials';
import { createInitialAppState } from '../src/data/seedData';
import type { NomadAppState } from '../src/types/nomad';
import {
  buildLocalCloudSnapshot,
  createEmptyCloudSnapshot,
  reconstructStateFromCloudSnapshot,
  type CloudSnapshot,
} from '../src/utils/cloudSyncEngine';
import { jsonEqual, mergeState } from '../src/utils/mergeState';
import {
  commitWrites,
  currentUid,
  hasProfile,
  readCollection,
  StaleDataError,
  type DocWrite,
  type Fields,
  type StoredDoc,
} from './firestoreClient';

/** Records these tools can change. Preferences and notes are read-only here. */
const EDITABLE = ['customDestinations', 'savedPlaces', 'trips', 'expenses', 'researchItems'] as const;
const COLLECTIONS = [...EDITABLE, 'settings', 'destinationMeta', 'collections', 'lifestylePlans', 'visaLogs'] as const;
const MAX_HISTORY = 20;
const MAX_ATTEMPTS = 3;

type Docs = Map<string, StoredDoc>; // keyed by "<subcollection>/<id>"

interface HistoryEntry {
  uid: string;
  summary: string;
  changes: { path: string; before: Fields | null; after: Fields }[];
}

async function readDocs(): Promise<Docs> {
  if (!(await hasProfile())) {
    throw new Error('Cloud Sync has not been turned on yet. In NomadHQ, open Profile and choose "Preview & Enable Cloud Sync".');
  }
  const lists = await Promise.all(COLLECTIONS.map(readCollection));
  return new Map(lists.flatMap((docs, i) => [...docs].map(([id, doc]) => [`${COLLECTIONS[i]}/${id}`, doc] as const)));
}

/** Drops server-managed fields, as the web app does when it reads a record. */
function contentOf({ ownerId: _o, createdAt: _c, updatedAt: _u, ...rest }: Fields): Fields {
  return rest;
}

function toState(docs: Docs): NomadAppState {
  const snapshot = createEmptyCloudSnapshot();
  snapshot.hasRemoteProfile = true;
  for (const [key, doc] of docs) {
    const [collection, id] = key.split('/');
    const content = contentOf(doc.fields);
    if (collection !== 'settings') {
      (snapshot[collection as keyof CloudSnapshot] as Record<string, unknown>)[id] = content;
    } else if (id === 'preferences') {
      snapshot.settings = content as unknown as CloudSnapshot['settings'];
    }
  }
  return reconstructStateFromCloudSnapshot(snapshot, createInitialAppState());
}

function toRecords(state: NomadAppState): Map<string, Fields> {
  const { snapshot } = buildLocalCloudSnapshot(state);
  return new Map(
    EDITABLE.flatMap((collection) =>
      Object.entries(snapshot[collection]).map(([id, { clientUpdatedAt: _, ...rec }]) => [
        `${collection}/${id}`,
        rec as Fields,
      ] as const)
    )
  );
}

/** Changed fields only, so an edit never rewrites the rest of a record. */
function changedFields(from: Fields, to: Fields): Fields {
  const keys = new Set([...Object.keys(from), ...Object.keys(to)]);
  return Object.fromEntries([...keys].filter((k) => !jsonEqual(from[k], to[k])).map((k) => [k, to[k]]));
}

const stamp = (fields: Fields): Fields => ({ ...fields, clientUpdatedAt: new Date().toISOString() });

async function retryIfStale<T>(attempt: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await attempt();
    } catch (err) {
      if (!(err instanceof StaleDataError) || tries >= MAX_ATTEMPTS) throw err;
    }
  }
}

const historyDir = () => path.join(dataDir(), 'history');
const historyFiles = () =>
  fs.existsSync(historyDir()) ? fs.readdirSync(historyDir()).filter((f) => f.endsWith('.json')).sort() : [];

export const loadState = async (): Promise<NomadAppState> => toState(await readDocs());

/** Applies an edit to the user's cloud data and records it so it can be undone. */
export function editState<T>(summary: string, edit: (draft: NomadAppState) => T): Promise<T> {
  return retryIfStale(async () => {
    const docs = await readDocs();
    const before = toState(docs);
    const after = structuredClone(before);
    const result = edit(after);
    const [oldRecords, newRecords] = [toRecords(before), toRecords(after)];

    const writes: DocWrite[] = [];
    const changes: HistoryEntry['changes'] = [];
    for (const key of new Set([...oldRecords.keys(), ...newRecords.keys()])) {
      const doc = docs.get(key);
      const oldRecord = oldRecords.get(key);
      // A removed record becomes a tombstone, so other devices remove it too.
      const newRecord = newRecords.get(key) ?? { ...oldRecord, deleted: true };
      const fields = changedFields(oldRecord ?? (doc ? contentOf(doc.fields) : {}), newRecord);
      if (Object.keys(fields).length === 0) continue;
      const stamped = stamp(fields);
      writes.push({ path: key, fields: stamped, updateTime: doc?.updateTime ?? null });
      const previous = doc ? contentOf(doc.fields) : null;
      const next = Object.entries({ ...previous, ...stamped }).filter(([, v]) => v !== undefined);
      changes.push({ path: key, before: previous, after: Object.fromEntries(next) });
    }
    if (writes.length === 0) return result;

    const entry: HistoryEntry = { uid: await currentUid(), summary, changes };
    await commitWrites(writes);
    const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}.json`;
    writePrivateJson(path.join(historyDir(), name), entry);
    for (const old of historyFiles().slice(0, -MAX_HISTORY)) fs.rmSync(path.join(historyDir(), old));
    return result;
  });
}

/** Reverses the latest recorded edit, keeping other fields changed since then. */
export function undoLastEdit(): Promise<string | null> {
  return retryIfStale(async () => {
    const last = historyFiles().at(-1);
    if (!last) return null;
    const file = path.join(historyDir(), last);
    const entry = JSON.parse(fs.readFileSync(file, 'utf8')) as HistoryEntry;
    if (entry.uid !== (await currentUid())) throw new Error('The last change belongs to a different account.');

    const docs = await readDocs();
    const writes: DocWrite[] = [];
    for (const { path: key, before, after } of entry.changes) {
      const doc = docs.get(key);
      if (!doc) continue;
      const current = contentOf(doc.fields);
      if (!before && !jsonEqual(current, after)) {
        throw new Error('That item has been edited since it was created, so it was left alone. Remove it in the app if you no longer want it.');
      }
      const restored = before ? mergeState(after, before, current) : { ...current, deleted: true };
      const fields = changedFields(current, restored);
      if (Object.keys(fields).length) writes.push({ path: key, fields: stamp(fields), updateTime: doc.updateTime });
    }
    if (writes.length) await commitWrites(writes);
    fs.rmSync(file);
    return entry.summary;
  });
}
