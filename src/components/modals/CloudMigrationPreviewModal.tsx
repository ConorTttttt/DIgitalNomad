import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { ConflictResolutionStrategy, SyncEntityType } from '../../utils/cloudSyncEngine';

const DOMAIN_LABELS: Record<SyncEntityType, string> = {
  savedPlaces: 'Saved places',
  destinationMeta: 'Saved destinations & notes',
  customDestinations: 'Custom destinations',
  collections: 'Collections',
  lifestylePlans: 'Lifestyle plans',
  trips: 'Trips',
  expenses: 'Trip expenses',
  visaLogs: 'Visa stay logs',
  researchItems: 'Research inbox',
  settings: 'Profile & preferences',
};

export const CloudMigrationPreviewModal: React.FC = () => {
  const { cloudSync } = useNomad();
  const {
    migrationModalOpen,
    migrationPreview,
    migrationLoading,
    excludeDemoOnMigration,
    setExcludeDemoOnMigration,
    closeMigrationPreview,
    confirmMigrationAndEnableSync,
    user,
  } = cloudSync;

  const [resolutions, setResolutions] = useState<Record<string, ConflictResolutionStrategy>>({});
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  useEffect(() => {
    if (!migrationPreview) return;
    const defaults: Record<string, ConflictResolutionStrategy> = {};
    for (const conflict of migrationPreview.conflicts) {
      defaults[conflict.key] = conflict.recommended;
    }
    setResolutions(defaults);
  }, [migrationPreview]);

  useEffect(() => {
    if (!migrationModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !migrationLoading) {
        closeMigrationPreview();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [migrationModalOpen, migrationLoading, closeMigrationPreview]);

  if (!migrationModalOpen || !migrationPreview) return null;

  const domainKeys = Object.keys(DOMAIN_LABELS) as SyncEntityType[];
  const activeDomains = domainKeys.filter(
    (k) => migrationPreview.localOnlyCounts[k] > 0 || migrationPreview.remoteOnlyCounts[k] > 0
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-migration-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-100 bg-white/95 px-6 py-4 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
          <div>
            <div className="flex items-center gap-2">
              <Cloud className="h-5 w-5 text-teal-600" />
              <h2
                id="cloud-migration-title"
                className="font-display text-lg font-bold text-slate-900 dark:text-white"
              >
                Cloud Sync Migration Preview
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Review exactly how your local browser data merges with{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {user?.email || 'your Google account'}
              </span>
              . Nothing is overwritten until you confirm.
            </p>
          </div>
          <button
            type="button"
            disabled={migrationLoading}
            onClick={closeMigrationPreview}
            aria-label="Close migration preview"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {/* Summary Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-teal-200/80 bg-teal-50/70 p-3 dark:border-teal-900 dark:bg-teal-950/30">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-teal-700 dark:text-teal-300">
                <CloudUpload className="h-3.5 w-3.5" />
                Upload to cloud
              </div>
              <p className="mt-1 text-xl font-bold tabular-nums text-teal-900 dark:text-teal-100">
                {migrationPreview.totalToUpload}
              </p>
            </div>
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 p-3 dark:border-sky-900 dark:bg-sky-950/30">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                <CloudDownload className="h-3.5 w-3.5" />
                Pull to device
              </div>
              <p className="mt-1 text-xl font-bold tabular-nums text-sky-900 dark:text-sky-100">
                {migrationPreview.totalToDownload}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Already matched
              </div>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                {migrationPreview.identicalCount}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 dark:border-amber-900 dark:bg-amber-950/30">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                Conflicts
              </div>
              <p className="mt-1 text-xl font-bold tabular-nums text-amber-900 dark:text-amber-100">
                {migrationPreview.conflicts.length}
              </p>
            </div>
          </div>

          {/* Demo Data & Duplicate Prevention Options */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2.5 dark:border-slate-800 dark:bg-slate-800/40">
            <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={excludeDemoOnMigration}
                onChange={(e) => setExcludeDemoOnMigration(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-teal-600"
              />
              <span>
                <span className="font-semibold">
                  Exclude UK demonstration seed records from initial cloud upload
                </span>{' '}
                {migrationPreview.demoRecordsSkipped > 0 && (
                  <span className="text-slate-500 dark:text-slate-400">
                    ({migrationPreview.demoRecordsSkipped} demo records skipped)
                  </span>
                )}
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  Prevents sample demo places and trips from cluttering your personal synced account.
                </span>
              </span>
            </label>

            {migrationPreview.duplicates.length > 0 && (
              <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-teal-600"
                />
                <span>
                  <span className="font-semibold">
                    Merge {migrationPreview.duplicates.length} detected duplicate{' '}
                    {migrationPreview.duplicates.length === 1 ? 'record' : 'records'} instead of
                    uploading copies
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Extra local notes, provider links, and collection memberships are merged
                    non-destructively into the matching cloud record.
                  </span>
                </span>
              </label>
            )}
          </div>

          {/* Domain Breakdown */}
          {activeDomains.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Record-Level Breakdown
              </h3>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {activeDomains.map((key) => (
                  <div
                    key={key}
                    className="flex items-center justify-between px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {DOMAIN_LABELS[key]}
                    </span>
                    <div className="flex items-center gap-3 tabular-nums">
                      {migrationPreview.localOnlyCounts[key] > 0 && (
                        <span className="text-teal-700 dark:text-teal-300 font-semibold">
                          +{migrationPreview.localOnlyCounts[key]} upload
                        </span>
                      )}
                      {migrationPreview.remoteOnlyCounts[key] > 0 && (
                        <span className="text-sky-700 dark:text-sky-300 font-semibold">
                          +{migrationPreview.remoteOnlyCounts[key]} pull
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Duplicate Details */}
          {migrationPreview.duplicates.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Copy className="h-3.5 w-3.5 text-teal-600" />
                Duplicate Prevention Matches
              </h3>
              <div className="space-y-1.5">
                {migrationPreview.duplicates.map((dup) => (
                  <div
                    key={`${dup.entityType}:${dup.localId}`}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {dup.localLabel}
                    </span>{' '}
                    <span className="text-slate-500">matches cloud record</span>{' '}
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {dup.cloudLabel}
                    </span>{' '}
                    <span className="text-[11px] text-teal-700 dark:text-teal-400">
                      ({dup.reason})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Conflict Resolution List */}
          {migrationPreview.conflicts.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" />
                Choose Resolution for {migrationPreview.conflicts.length} Differing{' '}
                {migrationPreview.conflicts.length === 1 ? 'Record' : 'Records'}
              </h3>
              <div className="space-y-3">
                {migrationPreview.conflicts.map((conflict) => {
                  const chosen = resolutions[conflict.key] || conflict.recommended;
                  return (
                    <div
                      key={conflict.key}
                      className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-2.5 dark:border-amber-900/70 dark:bg-amber-950/20"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {conflict.label}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {DOMAIN_LABELS[conflict.entityType]}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[11px]">
                        <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
                          <p className="font-semibold text-slate-700 dark:text-slate-200">
                            This device ({conflict.localUpdatedAt.slice(0, 16).replace('T', ' ')})
                          </p>
                          <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                            {conflict.localSummary}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
                          <p className="font-semibold text-slate-700 dark:text-slate-200">
                            Cloud ({conflict.cloudUpdatedAt.slice(0, 16).replace('T', ' ')})
                          </p>
                          <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                            {conflict.cloudSummary}
                          </p>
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
                            onClick={() =>
                              setResolutions((prev) => ({ ...prev, [conflict.key]: opt.id }))
                            }
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                              chosen === opt.id
                                ? 'border-teal-600 bg-teal-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Third-Party API Compliance Notice */}
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
            <div>
              <p className="font-semibold">Privacy & Third-Party API Compliance Enforced</p>
              <p className="mt-0.5 text-[11px] opacity-90">
                Only your user-owned data and durable Google Place IDs are synced under private
                per-user Firestore security rules. Restricted third-party API coordinates or cached
                content are automatically excluded
                {migrationPreview.restrictedFieldsExcludedCount > 0
                  ? ` (${migrationPreview.restrictedFieldsExcludedCount} restricted coordinate ${
                      migrationPreview.restrictedFieldsExcludedCount === 1 ? 'set' : 'sets'
                    } stripped from upload).`
                  : '.'}
              </p>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 bg-white/95 px-6 py-4 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
          <button
            type="button"
            disabled={migrationLoading}
            onClick={closeMigrationPreview}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cancel (Stay Local-Only)
          </button>
          <button
            type="button"
            disabled={migrationLoading}
            onClick={() => void confirmMigrationAndEnableSync(resolutions, skipDuplicates)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F1E36] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            <Cloud className="h-3.5 w-3.5" />
            {migrationLoading ? 'Synchronising…' : 'Confirm & Enable Cloud Sync'}
          </button>
        </div>
      </div>
    </div>
  );
};
