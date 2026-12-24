import React, { useCallback, useEffect, useState } from 'react';
import { Bot } from 'lucide-react';
import { auth } from '../../services/firebase';

const ENDPOINT = '/api/mcp/connection';

/**
 * Lets the MCP server on this computer use the signed-in account. Hidden when the app is
 * hosted elsewhere, because the server only accepts this from the same computer.
 */
export const AiAssistantConnection: React.FC<{ uid: string }> = ({ uid }) => {
  // undefined = unavailable here, null = not connected
  const [connectedUid, setConnectedUid] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const call = useCallback(async (method: 'GET' | 'PUT' | 'DELETE', body?: object) => {
    const res = await fetch(ENDPOINT, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) {
      throw new Error('The connection could not be changed. Check that NomadHQ is still running.');
    }
    setConnectedUid(((await res.json()) as { uid: string | null }).uid);
  }, []);

  useEffect(() => {
    call('GET').catch(() => setConnectedUid(undefined));
  }, [call]);

  if (connectedUid === undefined) return null;
  const connected = connectedUid === uid;

  const change = async () => {
    setBusy(true);
    setError(null);
    try {
      if (connected) await call('DELETE');
      else await call('PUT', { uid, refreshToken: auth?.currentUser?.refreshToken });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-800/40">
      <div className="space-y-1 max-w-xl">
        <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Bot className="h-3.5 w-3.5 text-teal-600" />
          AI assistant (MCP): {connected ? 'connected' : 'not connected'}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {connected
            ? 'AI apps on this computer that use the NomadHQ MCP server can read and change your synced planner. Signing out here does not disconnect them.'
            : 'Let AI apps on this computer read and change your synced planner. This saves a sign-in key in your home folder until you disconnect.'}
        </p>
        {error && (
          <p role="alert" className="text-xs text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void change()}
        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        {connected ? 'Disconnect AI assistant' : 'Connect AI assistant'}
      </button>
    </div>
  );
};
