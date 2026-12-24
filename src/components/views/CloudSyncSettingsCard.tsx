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
    <section aria-labelledby="cloud-sync-heading" className="we-card p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2DDD5] pb-4 dark:border-[#332F2A]">
        <div className="flex-1 min-w-[240px]">
          <h2
            id="cloud-sync-heading"
            className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] flex items-start gap-2"
          >
            {syncEnabled ? (
              <Cloud className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E] shrink-0 mt-1" strokeWidth={1.5} />
            ) : (
              <CloudOff className="h-4 w-4 text-[#57534E] dark:text-[#A8A29E] shrink-0 mt-1" strokeWidth={1.5} />
            )}
            <span>Optional Cross-Device Cloud Synchronisation</span>
          </h2>
          <p className="mt-1 text-xs text-[#57534E] dark:text-[#A8A29E]">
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
        <div className="flex items-start gap-2.5 rounded-[12px] border border-[#B45309]/25 bg-[#B45309]/10 px-3.5 py-2.5 text-xs text-[#B45309] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/15 dark:text-[#F59E0B]">
          <WifiOff className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.5} />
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
          className="flex items-start justify-between gap-3 rounded-[12px] border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-3.5 py-3 text-xs text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/15 dark:text-[#EF4444]"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.5} />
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
        <p className="rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/70 p-3.5 text-xs text-[#57534E] dark:border-[#332F2A] dark:bg-[#2A2723]/70 dark:text-[#A8A29E]">
          Firebase configuration was not found in this build. NomadHQ is running in full local-first
          mode.
        </p>
      ) : !user ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/60 p-4 dark:border-[#332F2A] dark:bg-[#2A2723]/60">
          <div className="space-y-1 max-w-xl">
            <p className="text-xs font-bold text-[#1C1917] dark:text-[#F5F2EB]">
              Currently in Local-Only Mode (No Account Required)
            </p>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              Sign in with Google whenever you want optional cross-device sync. Before anything is
              uploaded, you will see an interactive Migration Preview to prevent duplicates or
              overwrites.
            </p>
          </div>
          <button
            type="button"
            disabled={!authReady || migrationLoading}
            onClick={() => void signInWithGoogle()}
            className="we-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs disabled:opacity-60"
          >
            <LogIn className="h-3.5 w-3.5" strokeWidth={1.5} />
            {migrationLoading ? 'Checking cloud…' : 'Sign in with Google'}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/60 p-3.5 dark:border-[#332F2A] dark:bg-[#2A2723]/60">
              <p className="text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                Signed-in account
              </p>
              <p className="mt-1 text-xs font-bold text-[#1C1917] dark:text-[#F5F2EB] truncate">
                {user.displayName || user.email || 'Google Account'}
              </p>
              {user.email && (
                <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E] truncate">
                  {user.email}
                </p>
              )}
            </div>

            <div className="rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/60 p-3.5 dark:border-[#332F2A] dark:bg-[#2A2723]/60">
              <p className="text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                Last successful sync
              </p>
              <p className="mt-1 text-xs font-bold font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                {formatSyncTimestamp(lastSyncedAt)}
              </p>
              <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                {syncEnabled ? 'Real-time listeners active' : 'Sync paused on this device'}
              </p>
            </div>

            <div className="rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/60 p-3.5 dark:border-[#332F2A] dark:bg-[#2A2723]/60">
              <p className="text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                Offline queue & conflicts
              </p>
              <p className="mt-1 text-xs font-bold font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                {pendingCount} queued · {conflicts.length} conflicts
              </p>
              <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E]">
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
                className="we-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-60"
              >
                <Cloud className="h-3.5 w-3.5" strokeWidth={1.5} />
                {migrationLoading ? 'Loading preview…' : 'Preview & Enable Cloud Sync'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={status === 'syncing'}
                  onClick={() => void syncNow()}
                  className="we-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${status === 'syncing' ? 'animate-spin' : ''}`}
                    strokeWidth={1.5}
                  />
                  Sync Now
                </button>
                <button
                  type="button"
                  disabled={migrationLoading}
                  onClick={() => void openMigrationPreview()}
                  className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold"
                >
                  Review Merge Preview
                </button>
                <button
                  type="button"
                  onClick={pauseCloudSync}
                  className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
                >
                  <PauseCircle className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Pause Sync (Local-Only)
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void signOutCloud()}
              className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs text-[#57534E] dark:text-[#A8A29E]"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
              Sign Out (Keep Local Data)
            </button>
          </div>

          {syncEnabled && <AiAssistantConnection uid={user.uid} />}
        </div>
      )}

      {/* Live Conflict Resolution Panel */}
      {conflicts.length > 0 && (
        <div className="rounded-[12px] border border-[#B45309]/30 bg-[#B45309]/8 p-4 space-y-3 dark:border-[#F59E0B]/35 dark:bg-[#F59E0B]/12">
          <div className="flex items-center gap-2 text-xs font-bold text-[#B45309] dark:text-[#F59E0B]">
            <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            Resolve {conflicts.length} Cross-Device{' '}
            {conflicts.length === 1 ? 'Conflict' : 'Conflicts'}
          </div>
          <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E]">
            These records were edited on this device and another device before syncing. Pick which
            version to keep — nothing is discarded automatically.
          </p>
          <div className="space-y-2.5">
            {conflicts.map((conflict) => (
              <div
                key={conflict.key}
                className="rounded-[12px] border border-[#E2DDD5] bg-[#FFFFFF] p-3 space-y-2 dark:border-[#332F2A] dark:bg-[#201E1B]"
              >
                <p className="text-xs font-bold text-[#1C1917] dark:text-[#F5F2EB]">{conflict.label}</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                  <div className="rounded-[10px] bg-[#EFECE6] p-2 dark:bg-[#2A2723]">
                    <span className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">This device:</span>{' '}
                    {conflict.localSummary}
                  </div>
                  <div className="rounded-[10px] bg-[#EFECE6] p-2 dark:bg-[#2A2723]">
                    <span className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">Other device (cloud):</span>{' '}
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
                      className="we-btn-secondary px-2.5 py-1.5 text-[11px] font-semibold hover:border-[#2F5D50] hover:text-[#2F5D50] dark:hover:border-[#52947E] dark:hover:text-[#52947E]"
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
      <div className="grid grid-cols-1 gap-4 border-t border-[#E2DDD5] pt-4 text-xs dark:border-[#332F2A] lg:grid-cols-2">
        <div>
          <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB] mb-1.5">
            Synced at record level when enabled
          </p>
          <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2 text-[11px] text-[#57534E] dark:text-[#A8A29E]">
            {SYNC_SCOPE_ITEMS.map((item) => (
              <li key={item} className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E] shrink-0" strokeWidth={1.5} />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-[12px] border border-[#E2DDD5]/70 bg-[#EFECE6]/60 p-3 text-[11px] text-[#57534E] space-y-1 dark:border-[#332F2A] dark:bg-[#2A2723]/60 dark:text-[#A8A29E]">
          <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB] flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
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
