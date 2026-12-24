import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { NomadAppState } from '../types/nomad';
import { jsonEqual, mergeState } from '../utils/mergeState';
import { localStorageAdapter, SYNC_BASE_KEY } from '../services/storageAdapter';

const PRE_SYNC_BACKUP_KEY = 'nomadhq_pre_sync_backup';
const POLL_MS = 3000;

/** The last version this browser and the shared file agreed on. */
interface SyncBase {
  revision: string;
  state: NomadAppState;
}

export type SyncStatus = 'off' | 'synced' | 'error';

function readBase(): SyncBase | null {
  try {
    return JSON.parse(window.localStorage.getItem(SYNC_BASE_KEY) || 'null');
  } catch {
    return null;
  }
}

/**
 * Keeps browser state in step with the file the MCP server edits. Without a local
 * NomadHQ server the app simply carries on with browser storage.
 */
export function useServerSync(
  state: NomadAppState,
  setState: Dispatch<SetStateAction<NomadAppState>>
): SyncStatus {
  const [status, setStatus] = useState<SyncStatus>('off');
  const stateRef = useRef(state);
  stateRef.current = state;
  // Kept per tab, so a tab holding older data never mistakes it for a new edit.
  const baseRef = useRef<SyncBase | null | undefined>(undefined);
  if (baseRef.current === undefined) baseRef.current = readBase();
  const busy = useRef(false);

  const syncRef = useRef<() => Promise<void>>(async () => {});
  syncRef.current = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const base = baseRef.current;
      const res = await fetch(`/api/state?since=${encodeURIComponent(base?.revision ?? '')}`);
      if (!res.headers.get('content-type')?.includes('application/json') || res.status === 403) {
        setStatus('off');
        return;
      }
      if (!res.ok) throw new Error(`Sync failed (${res.status})`);
      const body = (await res.json()) as { unchanged?: boolean; stored?: SyncBase | null };
      const remote = body.unchanged ? base! : (body.stored ?? null);

      const local = stateRef.current;
      let merged = local;
      if (remote && base) {
        merged = mergeState(base.state, local, remote.state);
      } else if (remote) {
        // First sync from this browser: the shared file wins, but keep what was here.
        window.localStorage.setItem(PRE_SYNC_BACKUP_KEY, JSON.stringify(local));
        merged = remote.state;
      }

      let revision = remote?.revision;
      if (!remote || !jsonEqual(merged, remote.state)) {
        const put = await fetch('/api/state', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state: merged, baseRevision: remote?.revision ?? null }),
        });
        if (put.status === 409) return; // Someone else saved first; the next poll merges it.
        if (!put.ok) throw new Error(`Sync failed (${put.status})`);
        revision = ((await put.json()) as { revision: string }).revision;
      }

      if (revision !== base?.revision) {
        baseRef.current = { revision: revision!, state: merged };
        // Includes anything the user changed while the request was in flight.
        const next = mergeState(local, stateRef.current, merged);
        localStorageAdapter.save(next);
        window.localStorage.setItem(SYNC_BASE_KEY, JSON.stringify(baseRef.current));
        setState((current) => mergeState(local, current, merged));
      }
      setStatus('synced');
    } catch (err) {
      console.warn('NomadHQ sync:', err);
      setStatus((s) => (s === 'off' ? 'off' : 'error'));
    } finally {
      busy.current = false;
    }
  };

  useEffect(() => {
    const run = () => {
      if (!document.hidden) void syncRef.current();
    };
    run();
    const timer = window.setInterval(run, POLL_MS);
    document.addEventListener('visibilitychange', run);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
    };
  }, []);

  // Send edits shortly after they are made, and keep the saved base paired with the saved state.
  useEffect(() => {
    try {
      if (baseRef.current) window.localStorage.setItem(SYNC_BASE_KEY, JSON.stringify(baseRef.current));
    } catch (err) {
      console.warn('NomadHQ sync:', err);
    }
    const timer = window.setTimeout(() => void syncRef.current(), 400);
    return () => window.clearTimeout(timer);
  }, [state]);

  return status;
}
