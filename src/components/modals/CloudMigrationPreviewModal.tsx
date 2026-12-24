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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/65 p-4 backdrop-blur-xs"
    >
      <div className="we-card w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[#E2DDD5] bg-[#FFFFFF]/95 px-6 py-4 backdrop-blur-xs dark:border-[#332F2A] dark:bg-[#201E1B]/95">
          <div>
            <div className="flex items-center gap-2">
              <Cloud className="h-5 w-5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
              <h2
                id="cloud-migration-title"
                className="font-display text-lg font-bold text-[#1C1917] dark:text-[#F5F2EB]"
              >
                Cloud Sync Migration Preview
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
              Review exactly how your local browser data merges with{' '}
              <span className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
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
            className="rounded-[10px] p-1.5 text-[#57534E] hover:bg-[#EFECE6] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:bg-[#2A2723]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {/* Summary Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-[12px] border border-[#2F5D50]/25 bg-[#2F5D50]/10 p-3 dark:border-[#52947E]/30 dark:bg-[#52947E]/15">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#2F5D50] dark:text-[#52947E]">
                <CloudUpload className="h-3.5 w-3.5" strokeWidth={1.5} />
                Upload to cloud
              </div>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                {migrationPreview.totalToUpload}
              </p>
            </div>
            <div className="rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/80 p-3 dark:border-[#332F2A] dark:bg-[#2A2723]">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                <CloudDownload className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
                Pull to device
              </div>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                {migrationPreview.totalToDownload}
              </p>
            </div>
            <div className="rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/80 p-3 dark:border-[#332F2A] dark:bg-[#2A2723]">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
                Already matched
              </div>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                {migrationPreview.identicalCount}
              </p>
            </div>
            <div className="rounded-[12px] border border-[#B45309]/25 bg-[#B45309]/10 p-3 dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/15">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#B45309] dark:text-[#F59E0B]">
                <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} />
                Conflicts
              </div>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                {migrationPreview.conflicts.length}
              </p>
            </div>
          </div>

          {/* Demo Data & Duplicate Prevention Options */}
          <div className="rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/60 p-4 space-y-2.5 dark:border-[#332F2A] dark:bg-[#2A2723]/60">
            <label className="flex items-start gap-2.5 text-xs text-[#1C1917] dark:text-[#F5F2EB] cursor-pointer">
              <input
                type="checkbox"
                checked={excludeDemoOnMigration}
                onChange={(e) => setExcludeDemoOnMigration(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-[#2F5D50] dark:accent-[#52947E]"
              />
              <span>
                <span className="font-semibold">
                  Exclude UK demonstration seed records from initial cloud upload
                </span>{' '}
                {migrationPreview.demoRecordsSkipped > 0 && (
                  <span className="text-[#57534E] dark:text-[#A8A29E]">
                    ({migrationPreview.demoRecordsSkipped} demo records skipped)
                  </span>
                )}
                <span className="block text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                  Prevents sample demo places and trips from cluttering your personal synced account.
                </span>
              </span>
            </label>

            {migrationPreview.duplicates.length > 0 && (
              <label className="flex items-start gap-2.5 text-xs text-[#1C1917] dark:text-[#F5F2EB] cursor-pointer pt-2 border-t border-[#E2DDD5] dark:border-[#332F2A]">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-[#2F5D50] dark:accent-[#52947E]"
                />
                <span>
                  <span className="font-semibold">
                    Merge {migrationPreview.duplicates.length} detected duplicate{' '}
                    {migrationPreview.duplicates.length === 1 ? 'record' : 'records'} instead of
                    uploading copies
                  </span>
                  <span className="block text-[11px] text-[#57534E] dark:text-[#A8A29E]">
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
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#57534E] dark:text-[#A8A29E]">
                Record-Level Breakdown
              </h3>
              <div className="divide-y divide-[#E2DDD5] rounded-[12px] border border-[#E2DDD5] dark:divide-[#332F2A] dark:border-[#332F2A]">
                {activeDomains.map((key) => (
                  <div
                    key={key}
                    className="flex items-center justify-between px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-medium text-[#1C1917] dark:text-[#F5F2EB]">
                      {DOMAIN_LABELS[key]}
                    </span>
                    <div className="flex items-center gap-3 font-mono tabular-nums">
                      {migrationPreview.localOnlyCounts[key] > 0 && (
                        <span className="text-[#2F5D50] dark:text-[#52947E] font-semibold">
                          +{migrationPreview.localOnlyCounts[key]} upload
                        </span>
                      )}
                      {migrationPreview.remoteOnlyCounts[key] > 0 && (
                        <span className="text-[#57534E] dark:text-[#A8A29E] font-semibold">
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
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#57534E] dark:text-[#A8A29E] flex items-center gap-1.5">
                <Copy className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
                Duplicate Prevention Matches
              </h3>
              <div className="space-y-1.5">
                {migrationPreview.duplicates.map((dup) => (
                  <div
                    key={`${dup.entityType}:${dup.localId}`}
                    className="rounded-[10px] border border-[#E2DDD5] bg-[#EFECE6]/60 px-3 py-2 text-xs dark:border-[#332F2A] dark:bg-[#2A2723]/60"
                  >
                    <span className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                      {dup.localLabel}
                    </span>{' '}
                    <span className="text-[#57534E] dark:text-[#A8A29E]">matches cloud record</span>{' '}
                    <span className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                      {dup.cloudLabel}
                    </span>{' '}
                    <span className="text-[11px] text-[#2F5D50] dark:text-[#52947E]">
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
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#B45309] dark:text-[#F59E0B] flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} />
                Choose Resolution for {migrationPreview.conflicts.length} Differing{' '}
                {migrationPreview.conflicts.length === 1 ? 'Record' : 'Records'}
              </h3>
              <div className="space-y-3">
                {migrationPreview.conflicts.map((conflict) => {
                  const chosen = resolutions[conflict.key] || conflict.recommended;
                  return (
                    <div
                      key={conflict.key}
                      className="rounded-[12px] border border-[#B45309]/25 bg-[#B45309]/8 p-3.5 space-y-2.5 dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/12"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                          {conflict.label}
                        </span>
                        <span className="text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                          {DOMAIN_LABELS[conflict.entityType]}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[11px]">
                        <div className="rounded-[10px] border border-[#E2DDD5] bg-[#FFFFFF] p-2.5 dark:border-[#332F2A] dark:bg-[#201E1B]">
                          <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                            This device ({conflict.localUpdatedAt.slice(0, 16).replace('T', ' ')})
                          </p>
                          <p className="mt-0.5 text-[#57534E] dark:text-[#A8A29E]">
                            {conflict.localSummary}
                          </p>
                        </div>
                        <div className="rounded-[10px] border border-[#E2DDD5] bg-[#FFFFFF] p-2.5 dark:border-[#332F2A] dark:bg-[#201E1B]">
                          <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                            Cloud ({conflict.cloudUpdatedAt.slice(0, 16).replace('T', ' ')})
                          </p>
                          <p className="mt-0.5 text-[#57534E] dark:text-[#A8A29E]">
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
                            className={`px-3 py-1.5 text-[11px] font-semibold ${
                              chosen === opt.id ? 'we-chip-sage' : 'we-chip-neutral'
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
          <div className="flex items-start gap-2.5 rounded-[12px] border border-[#2F5D50]/25 bg-[#2F5D50]/10 p-3.5 text-xs text-[#2F5D50] dark:border-[#52947E]/30 dark:bg-[#52947E]/15 dark:text-[#52947E]">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.5} />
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
        <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2.5 border-t border-[#E2DDD5] bg-[#FFFFFF]/95 px-6 py-4 backdrop-blur-xs dark:border-[#332F2A] dark:bg-[#201E1B]/95">
          <button
            type="button"
            disabled={migrationLoading}
            onClick={closeMigrationPreview}
            className="we-btn-secondary px-4 py-2 text-xs font-semibold"
          >
            Cancel (Stay Local-Only)
          </button>
          <button
            type="button"
            disabled={migrationLoading}
            onClick={() => void confirmMigrationAndEnableSync(resolutions, skipDuplicates)}
            className="we-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs disabled:opacity-60"
          >
            <Cloud className="h-3.5 w-3.5" strokeWidth={1.5} />
            {migrationLoading ? 'Synchronising…' : 'Confirm & Enable Cloud Sync'}
          </button>
        </div>
      </div>
    </div>
  );
};
