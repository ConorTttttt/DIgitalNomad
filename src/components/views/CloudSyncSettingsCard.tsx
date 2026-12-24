import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  LogIn,
  LogOut,
  PauseCircle,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { useNomad, type CloudSyncStatus } from '../../context/NomadContext';
import { AiAssistantConnection } from './AiAssistantConnection';
import { SemanticLabel } from '../shared/StatusText';
import type { ConflictResolutionStrategy } from '../../utils/cloudSyncEngine';

function getStatusBadge(
  status: CloudSyncStatus
): { label: string; tone: 'teal' | 'green' | 'amber' | 'red' | 'grey' } {
  switch (status) {
    case 'synced':
      return { label: 'Cloud Synced', tone: 'green' };
    case 'syncing':
      return { label: 'Synchronising…', tone: 'teal' };
    case 'offline_queued':
      return { label: 'Offline · Changes Queued', tone: 'amber' };
    case 'conflict':
      return { label: 'Conflict Needs Review', tone: 'amber' };
    case 'migration_required':
      return { label: 'Preview Required', tone: 'teal' };
    case 'signed_in_paused':
      return { label: 'Signed In · Sync Paused', tone: 'grey' };
    case 'error':
      return { label: 'Sync Error', tone: 'red' };
    case 'local_only':
    default:
      return { label: 'Local-Only (Account-Free)', tone: 'teal' };
  }
}

function formatSyncTimestamp(iso: string | null): string {
  if (!iso) return 'Not yet synced';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const SYNC_SCOPE_ITEMS = [
  'Saved places & user pins',
  'Saved destinations & notes',
  'Collections',
  'Lifestyle plans',
  'Trips & individual expenses',
  'Visa stay logs',
  'Research inbox',
  'Profile, theme & exchange rates',
];

export const CloudSyncSettingsCard: React.FC = () => {
  const { cloudSync } = useNomad();
  const {
    configured,
    authReady,
    user,
    status,
    syncEnabled,
    isOnline,
    lastSyncedAt,
    pendingCount,
    error,
    conflicts,
    migrationLoading,
    signInWithGoogle,
    signOutCloud,
    openMigrationPreview,
    pauseCloudSync,
    syncNow,
    resolveConflict,
    clearError,
  } = cloudSync;

  const badge = getStatusBadge(status);

  return (
    <section
      aria-labelledby="cloud-sync-heading"
      className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div className="flex-1 min-w-[240px]">
          <h2
            id="cloud-sync-heading"
            className="text-base font-bold text-slate-900 dark:text-white flex items-start gap-2"
          >
            {syncEnabled ? (
              <Cloud className="h-4 w-4 text-teal-600 shrink-0 mt-1" />
            ) : (
              <CloudOff className="h-4 w-4 text-slate-500 shrink-0 mt-1" />
            )}
            <span>Optional Cross-Device Cloud Synchronisation</span>
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Sync your workspace across phone, tablet, and desktop using Google sign-in and Cloud
            Firestore on the free Firebase Spark plan. Anonymous local-only mode remains available
            at all times.
          </p>
        </div>
        <div className="shrink-0">
          <SemanticLabel tone={badge.tone}>{badge.label}</SemanticLabel>
        </div>
      </div>

      {/* Offline / Pending Banner */}
      {!isOnline && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-200">
          <WifiOff className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            You are offline. All edits continue saving locally in this browser
            {syncEnabled
              ? ` and ${pendingCount} queued ${
                  pendingCount === 1 ? 'change' : 'changes'
                } will synchronise automatically when you reconnect.`
              : '.'}
          </span>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800 dark:border-red-900/70 dark:bg-red-950/30 dark:text-red-200"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={clearError}
            className="shrink-0 font-semibold underline hover:opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Account & Status Summary */}
      {!configured ? (
        <p className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
          Firebase configuration was not found in this build. NomadHQ is running in full local-first
          mode.
        </p>
      ) : !user ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-800/40">
          <div className="space-y-1 max-w-xl">
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              Currently in Local-Only Mode (No Account Required)
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sign in with Google whenever you want optional cross-device sync. Before anything is
              uploaded, you will see an interactive Migration Preview to prevent duplicates or
              overwrites.
            </p>
          </div>
          <button
            type="button"
            disabled={!authReady || migrationLoading}
            onClick={() => void signInWithGoogle()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F1E36] px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            <LogIn className="h-3.5 w-3.5" />
            {migrationLoading ? 'Checking cloud…' : 'Sign in with Google'}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Signed-in account
              </p>
              <p className="mt-1 text-xs font-bold text-slate-900 dark:text-white truncate">
                {user.displayName || user.email || 'Google Account'}
              </p>
              {user.email && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {user.email}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Last successful sync
              </p>
              <p className="mt-1 text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                {formatSyncTimestamp(lastSyncedAt)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {syncEnabled ? 'Real-time listeners active' : 'Sync paused on this device'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Offline queue & conflicts
              </p>
              <p className="mt-1 text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                {pendingCount} queued · {conflicts.length} conflicts
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isOnline ? 'Connection online' : 'Offline — saving locally'}
              </p>
            </div>
          </div>

          {/* Action Row */}
          <div className="flex flex-wrap items-center gap-2">
            {!syncEnabled ? (
              <button
                type="button"
                disabled={migrationLoading}
                onClick={() => void openMigrationPreview()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1E36] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                <Cloud className="h-3.5 w-3.5" />
                {migrationLoading ? 'Loading preview…' : 'Preview & Enable Cloud Sync'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={status === 'syncing'}
                  onClick={() => void syncNow()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1E36] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${status === 'syncing' ? 'animate-spin' : ''}`} />
                  Sync Now
                </button>
                <button
                  type="button"
                  disabled={migrationLoading}
                  onClick={() => void openMigrationPreview()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Review Merge Preview
                </button>
                <button
                  type="button"
                  onClick={pauseCloudSync}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <PauseCircle className="h-3.5 w-3.5" />
                  Pause Sync (Local-Only)
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void signOutCloud()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out (Keep Local Data)
            </button>
          </div>

          {syncEnabled && <AiAssistantConnection uid={user.uid} />}
        </div>
      )}

      {/* Live Conflict Resolution Panel */}
      {conflicts.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3 dark:border-amber-900/70 dark:bg-amber-950/20">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Resolve {conflicts.length} Cross-Device{' '}
            {conflicts.length === 1 ? 'Conflict' : 'Conflicts'}
          </div>
          <p className="text-[11px] text-amber-800 dark:text-amber-300">
            These records were edited on this device and another device before syncing. Pick which
            version to keep — nothing is discarded automatically.
          </p>
          <div className="space-y-2.5">
            {conflicts.map((conflict) => (
              <div
                key={conflict.key}
                className="rounded-lg border border-amber-200/80 bg-white p-3 space-y-2 dark:border-slate-700 dark:bg-slate-900"
              >
                <p className="text-xs font-bold text-slate-900 dark:text-white">{conflict.label}</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[11px]">
                  <div className="rounded bg-slate-50 p-2 dark:bg-slate-800">
                    <span className="font-semibold">This device:</span> {conflict.localSummary}
                  </div>
                  <div className="rounded bg-slate-50 p-2 dark:bg-slate-800">
                    <span className="font-semibold">Other device (cloud):</span>{' '}
                    {conflict.cloudSummary}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'keep_local', label: 'Keep this device' },
                      { id: 'keep_cloud', label: 'Keep cloud version' },
                      ...(conflict.entityType !== 'settings' &&
                      conflict.entityType !== 'destinationMeta'
                        ? [{ id: 'keep_both' as const, label: 'Keep both (save copy)' }]
                        : []),
                    ] as { id: ConflictResolutionStrategy; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => void resolveConflict(conflict.key, opt.id)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Scope & Compliance Footer */}
      <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 text-xs dark:border-slate-800 lg:grid-cols-2">
        <div>
          <p className="font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            Synced at record level when enabled
          </p>
          <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2 text-[11px] text-slate-500 dark:text-slate-400">
            {SYNC_SCOPE_ITEMS.map((item) => (
              <li key={item} className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3 w-3 text-teal-600 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-[11px] text-slate-600 space-y-1 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
          <p className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Data boundaries & Spark free-tier safeguards
          </p>
          <p>
            Restricted third-party API data (such as Google Places API coordinates or cached
            addresses) is excluded from Cloud Firestore both in client sanitisers and Firestore
            security rules. JSON backup and restore remain fully available offline.
          </p>
        </div>
      </div>
    </section>
  );
};
