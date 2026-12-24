import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NomadAppState } from '../src/types/nomad.ts';
import { mergeState } from '../src/utils/mergeState.ts';

/** The planner file shared by the web app's server and the MCP server. */
export interface StoredState {
  revision: string;
  updatedAt: string;
  state: NomadAppState;
}

interface HistoryEntry {
  at: string;
  summary: string;
  before: NomadAppState;
  after: NomadAppState;
}

const MAX_HISTORY = 20;
const LOCK_STALE_MS = 10_000;
const LOCK_WAIT_MS = 3_000;

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = () => path.resolve(process.env.NOMADHQ_DATA_DIR || path.join(projectRoot, 'data'));
const stateFile = () => path.join(dataDir(), 'nomadhq.json');
const historyDir = () => path.join(dataDir(), 'history');

export function isAppState(value: unknown): value is NomadAppState {
  const s = value as Partial<NomadAppState> | null;
  return (
    typeof s === 'object' &&
    s !== null &&
    typeof s.preferences === 'object' &&
    s.preferences !== null &&
    typeof s.destinationNotes === 'object' &&
    s.destinationNotes !== null &&
    typeof s.exchangeRates?.ratesFromGBP === 'object' &&
    [s.trips, s.savedPlaces, s.lifestylePlans, s.customDestinations, s.visaLogs, s.collections, s.savedDestinationIds].every(
      Array.isArray
    )
  );
}

function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${randomUUID()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export function readStored(): StoredState | null {
  let raw: string;
  try {
    raw = fs.readFileSync(stateFile(), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
  const stored = JSON.parse(raw) as StoredState;
  if (!stored.revision || !isAppState(stored.state)) {
    throw new Error(`${stateFile()} is not a valid NomadHQ data file.`);
  }
  return stored;
}

/** Serialises writers across the web server and MCP processes. */
async function withLock<T>(fn: () => T): Promise<T> {
  fs.mkdirSync(dataDir(), { recursive: true, mode: 0o700 });
  const lock = path.join(dataDir(), '.lock');
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      fs.closeSync(fs.openSync(lock, 'wx'));
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > LOCK_STALE_MS) fs.rmSync(lock, { force: true });
      else if (Date.now() > deadline) throw new Error('The NomadHQ data file is busy. Try again.');
      else await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
  try {
    return fn();
  } finally {
    fs.rmSync(lock, { force: true });
  }
}

function writeState(state: NomadAppState): StoredState {
  const stored = { revision: randomUUID(), updatedAt: new Date().toISOString(), state };
  writeJson(stateFile(), stored);
  return stored;
}

/** Saves only if the file is still at `baseRevision`; returns null when it has moved on. */
export function saveIfCurrent(state: NomadAppState, baseRevision: string | null): Promise<StoredState | null> {
  return withLock(() =>
    (readStored()?.revision ?? null) === baseRevision ? writeState(state) : null
  );
}

function requireStored(): StoredState {
  const stored = readStored();
  if (!stored) {
    throw new Error(
      'No NomadHQ data yet. Run "npm run dev" and open http://localhost:3000 once so the app can share its data.'
    );
  }
  return stored;
}

export const loadState = (): NomadAppState => requireStored().state;

const historyFiles = () =>
  fs.existsSync(historyDir()) ? fs.readdirSync(historyDir()).filter((f) => f.endsWith('.json')).sort() : [];

/** Applies an edit and records it so it can be undone. */
export function editState<T>(summary: string, edit: (draft: NomadAppState) => T): Promise<T> {
  return withLock(() => {
    const before = requireStored().state;
    const after = structuredClone(before);
    const result = edit(after);
    const at = new Date().toISOString();
    const entry: HistoryEntry = { at, summary, before, after };
    writeJson(path.join(historyDir(), `${at.replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}.json`), entry);
    writeState(after);
    for (const old of historyFiles().slice(0, -MAX_HISTORY)) fs.rmSync(path.join(historyDir(), old));
    return result;
  });
}

/** Reverses the most recent recorded edit while keeping anything changed since. */
export function undoLastEdit(): Promise<string | null> {
  return withLock(() => {
    const last = historyFiles().at(-1);
    if (!last) return null;
    const file = path.join(historyDir(), last);
    const entry = JSON.parse(fs.readFileSync(file, 'utf8')) as HistoryEntry;
    writeState(mergeState(entry.after, entry.before, requireStored().state));
    fs.rmSync(file);
    return entry.summary;
  });
}
